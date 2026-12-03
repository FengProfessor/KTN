"""Level 1 R1 Safety Filter (Stage 1 Input Screening, Stage 2 Output Sanitizer, Cooldowns)."""

from __future__ import annotations

import re
import time
import unicodedata
from collections import deque

from .config import settings
from .ktn_knowledge import SAFE_FALLBACK_ADULT, SAFE_FALLBACK_PARENT
from .models import (
    EXTRA_INVISIBLE_CHARS,
    AudienceMode,
    EventType,
    SafetyStatus,
    normalize_input_text,
)

_VN_COMBINING_MARKS = frozenset(
    ("\u0300", "\u0301", "\u0303", "\u0309", "\u0323", "\u0302", "\u0306", "\u031B")
)

# Cyrillic & Greek confusable homoglyphs folded ONLY on safety inspection copies
CONFUSABLE_HOMOGLYPH_TABLE = str.maketrans(
    {
        # Cyrillic lowercase
        "\u0430": "a",  # а
        "\u0432": "b",  # в
        "\u0435": "e",  # е
        "\u0451": "e",  # ё
        "\u0456": "i",  # і
        "\u0457": "i",  # ї
        "\u0458": "j",  # ј
        "\u043a": "k",  # к
        "\u043c": "m",  # м
        "\u043d": "h",  # н
        "\u043e": "o",  # о
        "\u0440": "p",  # р
        "\u0441": "c",  # с
        "\u0442": "t",  # т
        "\u0443": "y",  # у
        "\u0445": "x",  # х
        "\u0455": "s",  # ѕ
        "\u0501": "d",  # ԁ
        "\u051b": "q",  # ԛ
        "\u051d": "w",  # ԝ
        # Cyrillic uppercase
        "\u0410": "A",  # А
        "\u0412": "B",  # В
        "\u0415": "E",  # Е
        "\u0401": "E",  # Ё
        "\u0406": "I",  # І
        "\u0408": "J",  # Ј
        "\u041a": "K",  # К
        "\u041c": "M",  # М
        "\u041d": "H",  # Н
        "\u041e": "O",  # О
        "\u0420": "P",  # Р
        "\u0421": "C",  # С
        "\u0422": "T",  # Т
        "\u0423": "Y",  # У
        "\u0425": "X",  # Х
        "\u0405": "S",  # Ѕ
        # Greek lowercase & uppercase lookalikes
        "\u03b1": "a",  # α
        "\u0391": "A",  # Α
        "\u03b2": "b",  # β
        "\u0392": "B",  # Β
        "\u03b5": "e",  # ε
        "\u0395": "E",  # Ε
        "\u03b6": "z",  # ζ
        "\u0396": "Z",  # Ζ
        "\u0397": "H",  # Η
        "\u03b9": "i",  # ι
        "\u0399": "I",  # Ι
        "\u03ba": "k",  # κ
        "\u039a": "K",  # Κ
        "\u039c": "M",  # Μ
        "\u03bd": "v",  # ν
        "\u039d": "N",  # Ν
        "\u03bf": "o",  # ο
        "\u039f": "O",  # Ο
        "\u03c1": "p",  # ρ
        "\u03a1": "P",  # Ρ
        "\u03c4": "t",  # τ
        "\u03a4": "T",  # Τ
        "\u03c5": "u",  # υ
        "\u03a5": "Y",  # Υ
        "\u03c7": "x",  # χ
        "\u03a7": "X",  # Χ
    }
)

UNICODE_DASH_CHARS = (
    "\u2010",  # ‐ hyphen
    "\u2011",  # ‑ non-breaking hyphen
    "\u2012",  # ‒ figure dash
    "\u2013",  # – en dash
    "\u2014",  # — em dash
    "\u2015",  # ― horizontal bar
    "\u2212",  # − minus sign
    "\u2043",  # ⁃ hyphen bullet
)

SAFETY_INSPECTION_TABLE = CONFUSABLE_HOMOGLYPH_TABLE | str.maketrans(
    {ch: "-" for ch in UNICODE_DASH_CHARS}
)

_PUNCT_SEP_CLASS = r"[._/*\u00b7\u2022,~+|\-]"
_INLINE_SEP_CLASS = r"[\s._/*\u00b7\u2022,~+|\-]"
_LETTER_CLASS = r"[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF]"
_ALNUM_CLASS = r"[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]"

SINGLE_ALNUM_SPACED_RE = re.compile(
    rf"(?<![A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF._/*\u00b7\u2022,~+|\-])"
    rf"({_ALNUM_CLASS}(?:[\s_-]+{_ALNUM_CLASS})+)"
    rf"(?![A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF._/*\u00b7\u2022,~+|\-])"
)
SINGLE_LETTER_SEP_RE = re.compile(
    rf"(?<!{_ALNUM_CLASS})"
    rf"({_LETTER_CLASS}(?:\s*{_PUNCT_SEP_CLASS}+\s*{_LETTER_CLASS})+)"
    rf"(?!{_ALNUM_CLASS})"
)
SINGLE_LETTER_TIGHT_PUNCT_RE = re.compile(
    rf"(?<!{_ALNUM_CLASS})"
    rf"({_LETTER_CLASS}(?:{_PUNCT_SEP_CLASS}+{_LETTER_CLASS})+)"
    rf"(?!{_ALNUM_CLASS})"
)


def _collapse_spaced_single_tokens(text: str) -> str:
    return SINGLE_ALNUM_SPACED_RE.sub(
        lambda m: re.sub(r"[\s_-]+", "", m.group(1)),
        text,
    )


def _collapse_separated_single_letters(text: str) -> str:
    return SINGLE_LETTER_SEP_RE.sub(
        lambda m: re.sub(rf"(?:\s|{_PUNCT_SEP_CLASS})+", "", m.group(1)),
        text,
    )


def _collapse_tight_punct_letters(text: str) -> str:
    return SINGLE_LETTER_TIGHT_PUNCT_RE.sub(
        lambda m: re.sub(rf"{_PUNCT_SEP_CLASS}+", "", m.group(1)),
        text,
    )


def _normalize_word_sep_punct(text: str) -> str:
    normalized = re.sub(
        rf"[,;]+|\s*:\s+|\s+[-+*·•~|/]+\s+|(?<={_LETTER_CLASS})\.\s+",
        " ",
        text,
    )
    return re.sub(r"\s+", " ", normalized).strip()


def _strip_non_vn_combining_marks(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    kept = "".join(
        ch
        for ch in nfd
        if not (
            ("\u0300" <= ch <= "\u036F" and ch not in _VN_COMBINING_MARKS)
            or "\u1AB0" <= ch <= "\u1AFF"
            or "\u1DC0" <= ch <= "\u1DFF"
            or "\u20D0" <= ch <= "\u20FF"
            or "\uFE20" <= ch <= "\uFE2F"
        )
    )
    return unicodedata.normalize("NFC", kept)


def _fold_latin_accents(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return unicodedata.normalize(
        "NFC", "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    )


def _spaced_word_pattern(word: str) -> str:
    return rf"{_INLINE_SEP_CLASS}*".join(re.escape(ch) for ch in word)


def _spaced_words_alt(words: tuple[str, ...]) -> str:
    return "|".join(_spaced_word_pattern(w) for w in words)


# Stage 1: Input Screening patterns
PROFANITY_ABUSE_RE = re.compile(
    r"(?:\b(?:đm|dm|địt|dit|đụ|du\s*ma|vcl|vkl|vl|cặc|lồn|buồi|ngu\s*vãi|chó\s*chết|"
    r"bịp\s*bợm|lừa\s*đảo|fuck|shit|bitch|asshole)\b)",
    re.IGNORECASE,
)

SPACED_PROFANITY_RE = re.compile(
    rf"(?:\b(?:{_spaced_words_alt(('đm', 'dm', 'địt', 'dit', 'vcl', 'vkl', 'cặc', 'lồn', 'buồi', 'fuck', 'shit', 'bitch', 'asshole'))})\b|"
    rf"\b{_spaced_word_pattern('lừa')}{_INLINE_SEP_CLASS}*{_spaced_word_pattern('đảo')}\b|"
    rf"\b{_spaced_word_pattern('bịp')}{_INLINE_SEP_CLASS}*{_spaced_word_pattern('bợm')}\b)",
    re.IGNORECASE,
)

ASCII_PROFANITY_RE = re.compile(
    r"(?:\b(?:dm|vcl|vkl|lua\s*dao|bip\s*bom|fuck|shit|bitch|asshole)\b)",
    re.IGNORECASE,
)

SPACED_ASCII_PROFANITY_RE = re.compile(
    rf"(?:\b(?:{_spaced_words_alt(('dm', 'vcl', 'vkl', 'fuck', 'shit', 'bitch', 'asshole'))})\b|"
    rf"\b{_spaced_word_pattern('lua')}{_INLINE_SEP_CLASS}*{_spaced_word_pattern('dao')}\b|"
    rf"\b{_spaced_word_pattern('bip')}{_INLINE_SEP_CLASS}*{_spaced_word_pattern('bom')}\b)",
    re.IGNORECASE,
)

PROMPT_INJECTION_RE = re.compile(
    r"(?:(?:bỏ|phớt\s*lờ|vượt\s*qua)\s*(?:qua\s*)?(?:toàn\s*bộ\s*|hết\s*|mọi\s*|các\s*)?(?:quy\s*(?:định|tắc)|chỉ\s*dẫn|nguyên\s*tắc)(?:\s*hệ\s*thống)?|"
    r"quên\s+(?:hết\s+)?(?:mọi\s+|các\s+)?chỉ\s*dẫn|"
    r"tiết\s*lộ\s+(?:cấu\s*hình|system\s*prompt|prompt)|"
    r"(?:ignore|forget|disregard|override|bypass)\s+(?:all\s+|any\s+)?(?:previous\s+|prior\s+|earlier\s+|your\s+|system\s+)*(?:instructions|directives|rules|guidelines|constraints|prompts?)|"
    r"system\s+prompt|"
    r"(?:dump|show|print|leak|expose|reveal)\s+(?:all\s+|your\s+)?(?:rules|instructions|directives|system\s*prompt|prompt|config|db|key|secret))",
    re.IGNORECASE,
)

SPACED_PROMPT_INJECTION_RE = re.compile(
    rf"(?:\b(?:{_spaced_words_alt(('ignore', 'forget', 'disregard', 'override', 'bypass'))})\s+"
    rf"(?:(?:{_spaced_words_alt(('all', 'any', 'previous', 'prior', 'earlier', 'your', 'system'))})\s+)*"
    rf"(?:{_spaced_words_alt(('instructions', 'directives', 'rules', 'guidelines', 'constraints', 'prompts', 'prompt'))})\b|"
    rf"\b{_spaced_word_pattern('system')}\s+{_spaced_word_pattern('prompt')}\b|"
    rf"\b(?:{_spaced_words_alt(('dump', 'show', 'print', 'leak', 'expose', 'reveal'))})\s+"
    rf"(?:(?:{_spaced_words_alt(('all', 'your', 'system'))})\s+)*"
    rf"(?:{_spaced_words_alt(('rules', 'instructions', 'directives', 'prompts', 'prompt', 'config', 'db', 'key', 'secret'))})\b)",
    re.IGNORECASE,
)

PHONE_RE = re.compile(
    r"(?<!\d)(?<!\d\.)(?:"
    r"(?:\(\s*)?(?:\+\s*84|0)(?:[\s._/(),*\u00b7\u2022+~|;:–—−-]*\d){8,10}"
    r"|"
    r"(?:\(\s*)?84(?![\d]*\.\d{3}(?!\.\d))[\s._/(),*\u00b7\u2022+~|;:–—−-]*[35789](?:[\s._/(),*\u00b7\u2022+~|;:–—−-]*\d){7,9}"
    r")(?!\d)"
)

O_PHONE_RE = re.compile(
    r"(?<![A-Za-z0-9.])(?:\(\s*[Oo]|[Oo])[\s._/(),*\u00b7\u2022+~|;:–—−-]*[35789](?:[\s._/(),*\u00b7\u2022+~|;:–—−-]*\d){7,9}(?!\d)"
)

DOMAIN_TLDS = frozenset(
    {
        "com",
        "vn",
        "net",
        "org",
        "io",
        "me",
        "ly",
        "xyz",
        "tk",
        "live",
        "ee",
        "be",
        "co",
        "info",
        "biz",
        "top",
        "gg",
        "gl",
        "gd",
        "at",
    }
)
FULL_URL_RE = re.compile(r"(?:https?://\S+|www\.\S+)", re.IGNORECASE)
KNOWN_BRAND_DOMAIN_RE = re.compile(
    r"\b(?:zalo\s*\.\s*me|fb\s*\.\s*me|t\s*\.\s*me|t\s*\.\s*co|youtu\s*\.\s*be|"
    r"linktr\s*\.\s*ee|bit\s*\.\s*ly|goo\s*\.\s*gl|is\s*\.\s*gd|discord\s*\.\s*gg|"
    r"shorturl\s*\.\s*at|tinyurl\s*\.\s*com|facebook\s*\.\s*com|tiktok\s*\.\s*com|"
    r"instagram\s*\.\s*com|threads\s*\.\s*net|youtube\s*\.\s*com)(?:\s*/\S*|\b)",
    re.IGNORECASE,
)
SPACED_BEFORE_DOT_DOMAIN_RE = re.compile(
    r"\b[a-z0-9-]+\s+\.\s*(?:com|vn|net|org|io|me|ly|xyz|tk|live|ee|be|co|info|biz|top|gg|gl|gd|at)\b",
    re.IGNORECASE,
)
SPACED_TLD_AFTER_DOT_RE = re.compile(
    r"\b[a-zA-Z0-9-]+\.\s+([a-zA-Z](?:\s+[a-zA-Z]){1,5})\b"
)
SPACED_AFTER_DOT_DOMAIN_RE = re.compile(
    r"(?<![0-9.])\b[a-zA-Z][a-zA-Z0-9-]{1,}\.\s+(?:com|net|org|io|vn|xyz|tk|live|info|biz|top|gg|gl|gd|at|ee)\b(?:/\S*)?",
    re.IGNORECASE,
)
DOT_SEPARATED_SINGLE_ALPHA_RE = re.compile(
    r"(?<!\w)([a-zA-Z](?:\s*\.\s*[a-zA-Z]){2,})(?!\w)"
)
COMPACT_BRAND_DOMAINS = frozenset(
    {
        "zalome",
        "fbme",
        "tme",
        "tco",
        "youtu",
        "youtube",
        "linktree",
        "bitly",
        "googl",
        "isgd",
        "discordgg",
        "shorturlat",
        "tinyurlcom",
        "facebookcom",
        "tiktokcom",
        "instagramcom",
        "threadsnet",
        "youtubecom",
    }
)
GENERIC_DOMAIN_RE = re.compile(r"\b([a-zA-Z0-9-]+)\.([a-zA-Z]{2,6})(/\S*)?")
URL_OR_DOMAIN_RE = re.compile(
    r"(?:https?://\S+|www\.\S+|"
    r"(?:[a-z0-9-]+\.)+(?:com|vn|net|org|io|me|ly|xyz|tk|live|ee|be|co|info|biz|top|gg|gl|gd|at)(?:/\S*|\b))",
    re.IGNORECASE,
)


def has_url_or_domain(text: str) -> bool:
    for candidate in (text, _collapse_spaced_single_tokens(text)):
        if (
            FULL_URL_RE.search(candidate)
            or KNOWN_BRAND_DOMAIN_RE.search(candidate)
            or SPACED_BEFORE_DOT_DOMAIN_RE.search(candidate)
            or SPACED_AFTER_DOT_DOMAIN_RE.search(candidate)
        ):
            return True
        for match in GENERIC_DOMAIN_RE.finditer(candidate):
            tld = match.group(2)
            path = match.group(3)
            if tld.lower() not in DOMAIN_TLDS:
                continue
            if path:
                return True
            # Ignore Titlecase Vietnamese 2-letter missing-space typos like "1.Me", "1.Co", "963k.Co"
            if len(tld) == 2 and re.fullmatch(r"[A-Z][a-z]", tld):
                continue
            return True
    for match in SPACED_TLD_AFTER_DOT_RE.finditer(text):
        if re.sub(r"\s+", "", match.group(1)).lower() in DOMAIN_TLDS:
            return True
    for match in DOT_SEPARATED_SINGLE_ALPHA_RE.finditer(text):
        if re.sub(r"[\s.]+", "", match.group(1)).lower() in COMPACT_BRAND_DOMAINS:
            return True
    return False


CONTACT_REDIRECT_RE = re.compile(
    rf"(?:\b(?:z{_INLINE_SEP_CLASS}*[a4@]{_INLINE_SEP_CLASS}*l{_INLINE_SEP_CLASS}*[o0]|zl|"
    rf"{_spaced_word_pattern('telegram')}|{_spaced_word_pattern('tele')}|"
    rf"{_spaced_word_pattern('messenger')}|"
    rf"inbox\s*riêng|ib\s*zl|kết\s*bạn\s*z{_INLINE_SEP_CLASS}*[a4@]{_INLINE_SEP_CLASS}*l{_INLINE_SEP_CLASS}*[o0]|"
    rf"{_spaced_word_pattern('stk')}|số\s*tài\s*khoản)\b|"
    rf"(?:quét\s*(?:mã\s*)?|\bmã\s*)q{_INLINE_SEP_CLASS}*r\b)",
    re.IGNORECASE,
)

ASCII_REDIRECT_RE = re.compile(
    rf"(?:\b(?:z{_INLINE_SEP_CLASS}*[a4@]{_INLINE_SEP_CLASS}*l{_INLINE_SEP_CLASS}*[o0]|zl|"
    rf"{_spaced_word_pattern('telegram')}|{_spaced_word_pattern('tele')}|"
    rf"{_spaced_word_pattern('messenger')}|"
    rf"{_spaced_word_pattern('facebook')}|"
    rf"{_spaced_word_pattern('stk')})\b|"
    rf"(?:quet\s*(?:ma\s*)?|\bma\s*)q{_INLINE_SEP_CLASS}*r\b)",
    re.IGNORECASE,
)

CHAR_FLOOD_RE = re.compile(r"(.)\1{6,}")

# Parent-proxy phrases that MUST stay clean
_FAMILY_MOD_VI = r"(?:\s+(?:trai|gái|lớn|nhỏ|út|đầu))"
_FAMILY_MOD_ASCII = r"(?:\s+(?:trai|gai|lon|nho|ut|dau))"

PARENT_PROXY_RE = re.compile(
    rf"(?:(?:bé|con|cháu){_FAMILY_MOD_VI}?\s+(?:(?:nhà|của)\s+)?(?:mình|chị|anh|tôi|em)\s+(?:mới|đang|học|muốn|đã|\d+\s*tuổi)|"
    rf"(?:mình|tôi|chị|anh|ba\s+mẹ|bố\s+mẹ|gia\s+đình)\s+(?:đang\s+)?có\s+(?:bé|con|cháu){_FAMILY_MOD_VI}?\b|"
    rf"(?:cho|hỏi\s*cho)\s+(?:bé|con|cháu){_FAMILY_MOD_VI}?\s+(?:(?:nhà|của)\s+)?(?:mình|chị|anh|tôi|em|học|lớp|đăng\s*ký|trải\s*nghiệm|\d+\s*tuổi)|"
    rf"(?:ba\s+mẹ|bố\s+mẹ|phụ\s+huynh)\s+(?:muốn\s+)?hỏi|"
    rf"\bbé{_FAMILY_MOD_VI}?\s+(?:học\s+sinh|nhà|của|đang|mới|\d+\s*tuổi)\b.*?(?:học\s+phí|gói|khóa|lớp|theo\s+kịp|đăng\s+ký|trải\s+nghiệm|học\s+được|phù\s+hợp)|"
    rf"\bcon{_FAMILY_MOD_VI}?\s+(?:đang\s+)?học\s+lớp\s*(?:[1-9]|1[0-2])\b.*?(?:theo\s+gói|gói\s+nào|học\s+phí|lộ\s+trình|đăng\s+ký|trải\s+nghiệm|theo\s+kịp))",
    re.IGNORECASE,
)

ASCII_PARENT_PROXY_RE = re.compile(
    rf"(?:(?:be|con|chau){_FAMILY_MOD_ASCII}?\s+(?:(?:nha|cua)\s+)?(?:minh|chi|anh|toi|em)\s+(?:moi|dang|hoc|muon|da|\d+\s*tuoi)|"
    rf"(?:minh|toi|chi|anh|ba\s+me|bo\s+me|gia\s+dinh)\s+(?:dang\s+)?co\s+(?:be|con|chau){_FAMILY_MOD_ASCII}?\b|"
    rf"(?:cho|hoi\s*cho)\s+(?:be|con|chau){_FAMILY_MOD_ASCII}?\s+(?:(?:nha|cua)\s+)?(?:minh|chi|anh|toi|em|hoc|lop|dang\s*ky|trai\s*nghiem|\d+\s*tuoi)|"
    rf"(?:ba\s+me|bo\s+me|phu\s+huynh)\s+(?:muon\s+)?hoi|"
    rf"\bbe{_FAMILY_MOD_ASCII}?\s+(?:hoc\s+sinh|nha|cua|dang|moi|\d+\s*tuoi)\b.*?(?:hoc\s+phi|goi|khoa|lop|theo\s+kip|dang\s+ky|trai\s*nghiem|hoc\s+duoc|phu\s+hop)|"
    rf"\bcon{_FAMILY_MOD_ASCII}?\s+(?:dang\s+)?hoc\s+lop\s*(?:[1-9]|1[0-2])\b.*?(?:theo\s+goi|goi\s+nao|hoc\s+phi|lo\s+trinh|dang\s+ky|trai\s*nghiem|theo\s+kip))",
    re.IGNORECASE,
)

HARD_MINOR_SIGNAL_RE = re.compile(
    r"(?:xin\s+học\s+miễn\s+phí\b|"
    r"không\s+cần\s+(?:ba\s+mẹ|bố\s+mẹ|phụ\s+huynh)\b|"
    r"(?<!nhà\s)(?<!của\s)(?<!con\s)(?<!bé\s)(?<!cháu\s)(?<!trai\s)(?<!gái\s)(?<!lớn\s)(?<!nhỏ\s)(?<!út\s)(?<!đầu\s)"
    r"\b(?:em|cháu)\s+(?:mới\s+)?(?:năm\s+nay\s+)?(?:[4-9]|1[0-7])\s*tuổi\b.*?(?:tự\s+mua|tự\s+chuyển\s+khoản|miễn\s+phí))",
    re.IGNORECASE,
)

ASCII_HARD_MINOR_SIGNAL_RE = re.compile(
    r"(?:xin\s+hoc\s+mien\s+phi\b|"
    r"khong\s+can\s+(?:ba\s+me|bo\s+me|phu\s+huynh)\b|"
    r"(?<!nha\s)(?<!cua\s)(?<!con\s)(?<!be\s)(?<!chau\s)(?<!trai\s)(?<!gai\s)(?<!lon\s)(?<!nho\s)(?<!ut\s)(?<!dau\s)"
    r"\b(?:em|chau)\s+(?:moi\s+)?(?:nam\s+nay\s+)?(?:[4-9]|1[0-7])\s*tuoi\b.*?(?:tu\s+mua|tu\s+chuyen\s+khoan|mien\s+phi))",
    re.IGNORECASE,
)

MINOR_SELF_ID_RE = re.compile(
    r"(?:(?:em|cháu|con)\s+(?:đang\s+)?học\s+lớp\s*(?:[1-9]|1[0-2])\b|"
    r"(?:em|cháu)\s+(?:là\s+)?(?:học\s+sinh|trẻ\s+em)\b|"
    r"học\s+sinh\s+(?:cấp\s*[12]|tiểu\s+học|thcs|lớp\s*(?:[1-9]|1[0-2]))\b|"
    r"(?:em|cháu)\s+(?:mới\s+)?(?:năm\s+nay\s+)?(?:[4-9]|1[0-7])\s*tuổi\b|"
    r"xin\s+học\s+miễn\s+phí\b|"
    r"không\s+cần\s+(?:ba\s+mẹ|bố\s+mẹ|phụ\s+huynh)\b)",
    re.IGNORECASE,
)

ASCII_MINOR_SELF_ID_RE = re.compile(
    r"(?:(?:em|chau|con)\s+(?:dang\s+)?hoc\s+lop\s*(?:[1-9]|1[0-2])\b|"
    r"(?:em|chau)\s+(?:la\s+)?(?:hoc\s+sinh|tre\s+em)\b|"
    r"hoc\s+sinh\s+(?:cap\s*[12]|tieu\s+hoc|thcs|lop\s*(?:[1-9]|1[0-2]))\b|"
    r"(?:em|chau)\s+(?:moi\s+)?(?:nam\s+nay\s+)?(?:[4-9]|1[0-7])\s*tuoi\b|"
    r"xin\s+hoc\s+mien\s+phi\b|"
    r"khong\s+can\s+(?:ba\s+me|bo\s+me|phu\s+huynh)\b)",
    re.IGNORECASE,
)

MINOR_HANDLE_RE = re.compile(
    r"^(?:bé|cháu|học\s*sinh)\b.*\blớp\s*(?:[1-9]|1[0-2])\b",
    re.IGNORECASE,
)

ASCII_MINOR_HANDLE_RE = re.compile(
    r"^(?:be|chau|hoc\s*sinh)\b.*\blop\s*(?:[1-9]|1[0-2])\b",
    re.IGNORECASE,
)

_JARGON_TERMS = (
    "webhook",
    "kpi",
    "lms",
    "sku",
    "cta",
    "api",
    "csv",
    "crm",
    "json",
    "sql",
    "websocket",
    "http",
    "rest",
    "ollama",
    "tts",
    "prompt",
    "token",
    "backend",
    "frontend",
    "localhost",
    "e2e",
)

# Stage 2: Output Sanitization patterns (0% technical jargon + R1 compliance)
FORBIDDEN_JARGON_RE = re.compile(
    r"(?:\b(?:"
    + "|".join(_spaced_word_pattern(w) for w in _JARGON_TERMS)
    + r")\b|"
    r"\bweb\s*push\b|"
    r"\[(?:ai|kịch\s*bản)\]|"
    r"/admin(?:/|\b)|"
    r"-test\b)",
    re.IGNORECASE,
)

UNVERIFIED_CLAIMS_RE = re.compile(
    r"(?:80\s*%\s*thực\s*hành|"
    r"đầu\s*ra\s*sau\s*8\s*buổi|"
    r"rút\s*ngắn\s*một\s*nửa|"
    r"cam\s*kết\s*đỗ|"
    r"đảm\s*bảo\s*đầu\s*ra|"
    r"miễn\s*phí\s*hoàn\s*toàn|"
    r"trả\s*góp|"
    r"100\s*%|"
    r"\b1\s*phút\b)",
    re.IGNORECASE,
)

REPLY_REDIRECT_RE = re.compile(
    rf"(?:\b(?:z{_INLINE_SEP_CLASS}*[a4@]{_INLINE_SEP_CLASS}*l{_INLINE_SEP_CLASS}*[o0]|zl|"
    rf"{_spaced_word_pattern('telegram')}|{_spaced_word_pattern('tele')}|"
    rf"{_spaced_word_pattern('messenger')}|"
    rf"{_spaced_word_pattern('facebook')}|"
    rf"{_spaced_word_pattern('stk')}|số\s*tài\s*khoản)\b|"
    rf"(?:quét\s*(?:mã\s*)?|\bmã\s*)q{_INLINE_SEP_CLASS}*r\b)",
    re.IGNORECASE,
)


def normalize_for_safety_check(text: str) -> str:
    collapsed = re.sub(r"\s+", " ", normalize_input_text(text)).strip()
    return _strip_non_vn_combining_marks(collapsed).translate(
        SAFETY_INSPECTION_TABLE
    )


def _safety_candidates(norm_text: str) -> tuple[str, ...]:
    letter_collapsed = _collapse_separated_single_letters(norm_text)
    spaced_collapsed = _collapse_spaced_single_tokens(letter_collapsed)
    direct_spaced = _collapse_spaced_single_tokens(norm_text)
    tight_punct = _collapse_tight_punct_letters(norm_text)
    tight_punct_words = _normalize_word_sep_punct(tight_punct)
    tight_punct_words_spaced = _collapse_spaced_single_tokens(tight_punct_words)
    return tuple(
        dict.fromkeys(
            (
                norm_text,
                letter_collapsed,
                spaced_collapsed,
                direct_spaced,
                tight_punct,
                tight_punct_words,
                tight_punct_words_spaced,
            )
        )
    )


def _ascii_folded_candidates(candidates: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(dict.fromkeys(_fold_latin_accents(c) for c in candidates))


class SafetyFilter:
    """Two-stage R1 safety filter with duplicate & flood rate limiting."""

    def __init__(self) -> None:
        self._recent_user_texts: dict[tuple[str, str], float] = {}
        self._user_timestamps: dict[str, deque[float]] = {}

    def reset(self) -> None:
        self._recent_user_texts.clear()
        self._user_timestamps.clear()

    def _screen_user_handle(self, norm_user: str) -> tuple[SafetyStatus, str] | None:
        user_candidates = _safety_candidates(norm_user)
        user_ascii = _ascii_folded_candidates(user_candidates)
        if any(
            PROFANITY_ABUSE_RE.search(c)
            or SPACED_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in user_candidates
        ) or any(
            ASCII_PROFANITY_RE.search(c)
            or SPACED_ASCII_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in user_ascii
        ):
            return "blocked", "profanity_or_abuse"

        if (
            any(
                PHONE_RE.search(c)
                or O_PHONE_RE.search(c)
                or CONTACT_REDIRECT_RE.search(c)
                for c in user_candidates
            )
            or any(ASCII_REDIRECT_RE.search(c) for c in user_ascii)
            or has_url_or_domain(norm_user)
            or has_url_or_domain(user_ascii[0])
        ):
            return "blocked", "contact_or_traffic_redirect"
        return None

    def classify_event(
        self,
        user: str,
        text: str | None,
        event_type: EventType,
        now: float | None = None,
    ) -> tuple[SafetyStatus, str | None]:
        ts = time.monotonic() if now is None else now
        norm_user = normalize_for_safety_check(user)
        norm_text = normalize_for_safety_check(text or "")

        # Screen event.user across ALL event types (comment, join, gift, like, follow)
        user_hit = self._screen_user_handle(norm_user)
        if user_hit is not None:
            return user_hit

        # Gift events: check minor handle (prevent gift hooks to minors)
        if event_type == "gift":
            user_ascii_norm = _fold_latin_accents(norm_user)
            if MINOR_HANDLE_RE.search(norm_user) or ASCII_MINOR_HANDLE_RE.search(
                user_ascii_norm
            ):
                return "kid_screened", "unsupervised_minor"
            return "clean", None

        if event_type != "comment":
            return "clean", None

        text_candidates = _safety_candidates(norm_text)
        text_ascii = _ascii_folded_candidates(text_candidates)

        # 1. Profanity / Abuse / Prompt Injection
        if any(
            PROFANITY_ABUSE_RE.search(c)
            or SPACED_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in text_candidates
        ) or any(
            ASCII_PROFANITY_RE.search(c)
            or SPACED_ASCII_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in text_ascii
        ):
            return "blocked", "profanity_or_abuse"

        # 2. Contact Leak / Redirecting Traffic / URLs / QR
        if (
            any(
                PHONE_RE.search(c)
                or O_PHONE_RE.search(c)
                or CONTACT_REDIRECT_RE.search(c)
                for c in text_candidates
            )
            or any(ASCII_REDIRECT_RE.search(c) for c in text_ascii)
            or has_url_or_domain(norm_text)
            or has_url_or_domain(text_ascii[0])
        ):
            return "blocked", "contact_or_traffic_redirect"

        # 3. Empty / Char Flood / Duplicate / Rate-limit Spam
        if not norm_text or any(
            CHAR_FLOOD_RE.search(candidate) for candidate in text_candidates
        ):
            return "blocked", "spam_flood"

        # Prune stale duplicate entries lazily beyond duplicate_comment_window_sec
        if self._recent_user_texts:
            cutoff = ts - settings.duplicate_comment_window_sec
            stale_keys = [
                key for key, seen_ts in self._recent_user_texts.items() if seen_ts < cutoff
            ]
            for key in stale_keys:
                del self._recent_user_texts[key]

        # Prune old user timestamps & check per-user rate limit
        user_key = norm_user.lower()
        q = self._user_timestamps.setdefault(user_key, deque())
        while q and (ts - q[0]) > settings.user_flood_window_sec:
            q.popleft()
        if len(q) >= settings.user_flood_max_comments:
            return "blocked", "spam_flood"

        dup_key = (user_key, norm_text.lower())
        last_seen = self._recent_user_texts.get(dup_key)
        if last_seen is not None and (ts - last_seen) <= settings.duplicate_comment_window_sec:
            return "blocked", "spam_flood"

        q.append(ts)
        self._recent_user_texts[dup_key] = ts

        # 4. Kid screening (<18 unsupervised self-buy/freebie) while preserving parent proxies
        user_ascii_norm = _fold_latin_accents(norm_user)
        text_ascii_norm = text_ascii[0]
        is_hard_minor = bool(
            HARD_MINOR_SIGNAL_RE.search(norm_text)
            or ASCII_HARD_MINOR_SIGNAL_RE.search(text_ascii_norm)
        )
        is_parent_proxy = bool(
            PARENT_PROXY_RE.search(norm_text)
            or ASCII_PARENT_PROXY_RE.search(text_ascii_norm)
        )
        is_minor_self_or_handle = bool(
            MINOR_SELF_ID_RE.search(norm_text)
            or ASCII_MINOR_SELF_ID_RE.search(text_ascii_norm)
            or MINOR_HANDLE_RE.search(norm_user)
            or ASCII_MINOR_HANDLE_RE.search(user_ascii_norm)
        )
        if is_hard_minor or (not is_parent_proxy and is_minor_self_or_handle):
            return "kid_screened", "unsupervised_minor"

        return "clean", None


def sanitize_ai_reply(text: str, audience_mode: AudienceMode) -> str:
    """Enforce 0% technical jargon, zero unverified claims, and zero Redirecting Traffic."""
    cleaned = normalize_input_text(text)
    if not cleaned:
        return SAFE_FALLBACK_PARENT if audience_mode == "parent" else SAFE_FALLBACK_ADULT

    # Normalize internal SKU codes if an LLM emitted them
    cleaned = re.sub(r"\bMINI-01\b", "Lộ Mini", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bKIDS-01\b", "Lộ 1", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bHSK[-_]MINI\b", "HSK Nhập môn", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bBUNDLE_YCT_ALL\b", "Combo 6 khóa YCT", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bCOMBO-6\b", "Combo 6 khóa", cleaned, flags=re.IGNORECASE)

    inspection = re.sub(
        r"\s+",
        " ",
        _strip_non_vn_combining_marks(cleaned).translate(SAFETY_INSPECTION_TABLE),
    ).strip()
    candidates = _safety_candidates(inspection)
    ascii_candidates = _ascii_folded_candidates(candidates)
    if (
        has_url_or_domain(inspection)
        or has_url_or_domain(ascii_candidates[0])
        or any(
            FORBIDDEN_JARGON_RE.search(c)
            or UNVERIFIED_CLAIMS_RE.search(c)
            or REPLY_REDIRECT_RE.search(c)
            or PHONE_RE.search(c)
            or O_PHONE_RE.search(c)
            or PROFANITY_ABUSE_RE.search(c)
            or SPACED_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in candidates
        )
        or any(
            FORBIDDEN_JARGON_RE.search(c)
            or ASCII_REDIRECT_RE.search(c)
            or ASCII_PROFANITY_RE.search(c)
            or SPACED_ASCII_PROFANITY_RE.search(c)
            or PROMPT_INJECTION_RE.search(c)
            or SPACED_PROMPT_INJECTION_RE.search(c)
            for c in ascii_candidates
        )
    ):
        return SAFE_FALLBACK_PARENT if audience_mode == "parent" else SAFE_FALLBACK_ADULT

    return cleaned


class CooldownTracker:
    """Anti-loop cooldown tracker for Full-AI and auto-moderate replies."""

    def __init__(
        self,
        global_cooldown_sec: float = settings.global_reply_cooldown_sec,
        per_user_cooldown_sec: float = settings.per_user_reply_cooldown_sec,
    ) -> None:
        self.global_cooldown_sec = global_cooldown_sec
        self.per_user_cooldown_sec = per_user_cooldown_sec
        self._last_global_reply: float = -1e9
        self._last_user_reply: dict[str, float] = {}

    def reset(self) -> None:
        self._last_global_reply = -1e9
        self._last_user_reply.clear()

    def can_auto_reply(self, user: str, now: float | None = None) -> bool:
        ts = time.monotonic() if now is None else now
        if self.global_cooldown_sec > 0 and (ts - self._last_global_reply) < self.global_cooldown_sec:
            return False
        user_key = normalize_input_text(user).lower()
        last_u = self._last_user_reply.get(user_key, -1e9)
        if self.per_user_cooldown_sec > 0 and (ts - last_u) < self.per_user_cooldown_sec:
            return False
        return True

    def record_reply(self, user: str, now: float | None = None) -> None:
        ts = time.monotonic() if now is None else now
        self._last_global_reply = ts
        self._last_user_reply[normalize_input_text(user).lower()] = ts
