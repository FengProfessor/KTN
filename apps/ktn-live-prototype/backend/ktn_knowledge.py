"""Level 0 grounded KTN knowledge base (201/214 Bộ thủ, 489 Hanzi, Pinyin, pricing, SLA)."""

from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from typing import Any

from pypinyin import Style, pinyin as to_pinyin
from rapidfuzz import fuzz

from .config import DATA_DIR
from .models import AudienceMode, PinyinCard

HANZI_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")
HANZI_SEQ_RE = re.compile(r"[\u4e00-\u9fff]+")
VI_LATIN_WORD = r"[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF]+"

_VI_TONE_NORMALIZATION = {
    "uỷ": "ủy",
    "uỳ": "ùy",
    "uý": "úy",
    "uỹ": "ũy",
    "uỵ": "ụy",
    "oả": "ỏa",
    "oà": "òa",
    "oá": "óa",
    "oã": "õa",
    "oạ": "ọa",
}

PRE_BO_SINGLE = frozenset(
    {
        "toàn",
        "trọn",
        "tiến",
        "cán",
        "đồng",
        "nội",
        "tổng",
        "một",
        "các",
        "nhiều",
        "mỗi",
        "cả",
        "toan",
        "tron",
        "tien",
        "can",
        "dong",
        "noi",
        "tong",
        "mot",
        "cac",
        "nhieu",
        "moi",
        "ca",
    }
)

NUMERIC_UNIT_SKIP = frozenset(
    {
        "ngày",
        "ngay",
        "kèm",
        "kem",
        "tuổi",
        "tuoi",
        "khóa",
        "khoa",
        "gói",
        "goi",
        "buổi",
        "buoi",
        "tháng",
        "thang",
        "năm",
        "nam",
        "lần",
        "lan",
        "quyển",
        "quyen",
        "cuốn",
        "cuon",
        "tập",
        "tap",
        "tờ",
        "to",
        "thẻ",
        "the",
        "bài",
        "bai",
        "chương",
        "chuong",
        "lớp",
        "lop",
        "tiết",
        "tiet",
        "phút",
        "phut",
        "giờ",
        "gio",
        "tiếng",
        "tieng",
        "đợt",
        "dot",
        "triệu",
        "trieu",
        "nghìn",
        "nghin",
        "k",
    }
)

COMMERCIAL_CUES = (
    "học phí",
    "hoc phi",
    "giá bao nhiêu",
    "gia bao nhieu",
    "giá sao",
    "gia sao",
    "khóa học",
    "khoa hoc",
    "khóa yct",
    "khoa yct",
    "gói học",
    "goi hoc",
    "gói web",
    "goi web",
    "gói 7 ngày",
    "goi 7 ngay",
    "lộ trình",
    "lo trinh",
    "trải nghiệm",
    "trai nghiem",
    "học thử",
    "hoc thu",
    "đăng ký",
    "dang ky",
    "tư vấn",
    "tu van",
    "1 kèm 1",
    "1 kem 1",
    "963k",
    "963.000",
    "1.500k",
    "1.500.000",
    "360.000",
    "1.080.000",
    "2.500.000",
    "2.900.000",
    "2.990.000",
    "tuổi",
    "tuoi",
    "webinar",
    "nhập hàng",
    "nhap hang",
    "từ vựng",
    "tu vung",
)

RADICAL_EXPLICIT_CUES = (
    "chiết tự",
    "chiet tu",
    "cấu tạo",
    "cau tao",
    "hán tự",
    "han tu",
    "chữ hán",
    "chu han",
    "nghĩa là",
    "nghia la",
    "mấy nét",
    "may net",
    "tượng hình",
    "tuong hinh",
    "thuộc bộ",
    "thuoc bo",
    "gồm bộ",
    "gom bo",
    "bộ thủ nào",
    "bo thu nao",
    "bộ nào",
    "bo nao",
)

STRUCTURAL_RADICAL_CUES = (
    "chiết tự",
    "chiet tu",
    "cấu tạo",
    "cau tao",
    "mấy nét",
    "may net",
    "tượng hình",
    "tuong hinh",
    "thuộc bộ",
    "thuoc bo",
    "gồm bộ",
    "gom bo",
    "bộ thủ",
    "bo thu",
    "bộ nào",
    "bo nao",
)

READING_OR_GREETING_CUES = (
    "đọc giúp",
    "doc giup",
    "cách đọc",
    "cach doc",
    "phát âm",
    "phat am",
    "phiên âm",
    "phien am",
    "pinyin",
    "thanh điệu",
    "thanh dieu",
    "chào",
    "chao",
    "xin chào",
    "xin chao",
    "cảm ơn",
    "cam on",
    "tạm biệt",
    "tam biet",
)

ASCII_GRAMMAR_STOPWORDS = frozenset(
    {
        "la",
        "gi",
        "cho",
        "co",
        "cua",
        "hoc",
        "nhu",
        "nao",
        "de",
        "va",
        "ma",
        "thi",
        "vi",
        "be",
        "con",
        "em",
        "can",
        "nhung",
        "tu",
        "nay",
        "do",
        "tieng",
        "trung",
        "a",
        "oi",
        "nhi",
        "nhe",
        "kho",
        "khong",
        "duoc",
        "ngay",
        "thang",
        "khoa",
        "goi",
        "nhanh",
        "gio",
        "kia",
        "voi",
        "ve",
        "tai",
        "sao",
    }
)

ASCII_NON_RADICAL_STUDY_CUES = (
    "dang ky",
    "co ban",
    "tieng trung",
    "thieu nhi",
    "ngu phap",
    "am nhac",
    "thanh dieu",
    "giao trinh",
    "luyen thi",
    "tai lieu",
    "bai tap",
    "de thi",
    "tang be",
    "thu tuc",
)

_RAW_VI_COMPOUND_BIGRAMS = (
    ("cách", "viết"),
    ("cách", "đọc"),
    ("cách", "nhớ"),
    ("cách", "học"),
    ("cách", "dùng"),
    ("cách", "ghép"),
    ("tự", "học"),
    ("tự", "luyện"),
    ("tự", "tin"),
    ("tự", "nhiên"),
    ("môn", "tiếng"),
    ("môn", "học"),
    ("môn", "văn"),
    ("môn", "toán"),
    ("môn", "lý"),
    ("môn", "hóa"),
    ("môn", "sử"),
    ("môn", "địa"),
    ("môn", "anh"),
    ("môn", "nhạc"),
    ("môn", "họa"),
    ("môn", "tin"),
    ("đầu", "tiên"),
    ("đầu", "vào"),
    ("tiểu", "học"),
    ("chủ", "đề"),
    ("chủ", "yếu"),
    ("chủ", "lực"),
    ("công", "cụ"),
    ("công", "sở"),
    ("công", "việc"),
    ("văn", "bản"),
    ("văn", "phòng"),
    ("văn", "hóa"),
    ("ngôn", "ngữ"),
    ("âm", "thanh"),
    ("âm", "tiết"),
    ("âm", "đọc"),
    ("âm", "hán"),
    ("sinh", "học"),
    ("sinh", "viên"),
    ("sinh", "động"),
    ("lý", "thuyết"),
    ("lý", "do"),
    ("tâm", "lý"),
    ("thực", "hành"),
    ("thực", "tế"),
    ("sắc", "nét"),
    ("sắc", "thái"),
    ("nhất", "định"),
    ("nhất", "là"),
    ("cao", "cấp"),
    ("đại", "học"),
    ("trường", "học"),
    ("tân", "binh"),
    ("phương", "pháp"),
    ("phương", "tiện"),
    ("tiêu", "chuẩn"),
    ("thi", "đấu"),
    ("chi", "tiết"),
    ("nữ", "sinh"),
    ("nhi", "đồng"),
    ("mẫu", "giáo"),
    ("mẫu", "câu"),
    ("vô", "cùng"),
    ("y", "tế"),
    ("tây", "phương"),
    ("hán", "tự"),
    ("hán", "việt"),
    ("lộ", "trình"),
    ("từ", "vựng"),
    ("thủ", "tục"),
    ("thanh", "điệu"),
    ("âm", "nhạc"),
    ("ngữ", "pháp"),
    ("sinh", "nhật"),
    ("lao", "động"),
    ("đăng", "ký"),
    ("tài", "liệu"),
    ("cơ", "bản"),
    ("thiếu", "nhi"),
)

# Safe fallback replies guaranteed 0% jargon and compliant with R1 & KTN SLA
SAFE_FALLBACK_PARENT = (
    "Cảm ơn ba mẹ đã quan tâm đến Học Viện Khổng Tử Nhí ạ. "
    "Ba mẹ có thể bấm nút Đăng ký trên màn hình để nhận gói trải nghiệm web 7 ngày "
    "(Pinyin, 214 Bộ thủ, chào hỏi cơ bản kèm 2–3 lần giáo viên chấm chữa trực tiếp) "
    "và lịch buổi chia sẻ đồng hành cùng phụ huynh; cô giáo sẽ hỗ trợ trong 5–15 phút (giờ làm việc) nhé!"
)
SAFE_FALLBACK_ADULT = (
    "Cảm ơn bạn đã đặt câu hỏi cho Khổng Tử Nhí nhé. "
    "Bên mình có lộ trình học 1 kèm 1 buổi tối cho người đi làm (cơ bản 963.000đ/tháng và chuyên sâu nhập hàng 1.500.000đ/tháng, 8 buổi/tháng). "
    "Bạn bấm nút Đăng ký trên màn hình để nhận lịch kiểm tra thử, bên mình phản hồi trong 5–15 phút (giờ làm việc) ạ!"
)


def _strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.replace("đ", "d").replace("Đ", "D"))
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).lower().strip()


def _normalize_vi_orthography(text: str) -> str:
    s = unicodedata.normalize("NFC", text).lower()
    for old, new in _VI_TONE_NORMALIZATION.items():
        if old in s:
            s = s.replace(old, new)
    return s


def _has_vi_diacritics(text: str) -> bool:
    if "đ" in text or "Đ" in text:
        return True
    nfd = unicodedata.normalize("NFD", text)
    return any(unicodedata.combining(ch) for ch in nfd)


VI_COMPOUND_BIGRAMS = frozenset(
    _RAW_VI_COMPOUND_BIGRAMS
    + tuple((_strip_accents(a), _strip_accents(b)) for a, b in _RAW_VI_COMPOUND_BIGRAMS)
)


def _is_vi_compound(tok_norm: str, next_tok_norm: str) -> bool:
    return bool(next_tok_norm) and (tok_norm, next_tok_norm) in VI_COMPOUND_BIGRAMS


def _is_pre_bo_compound(text: str, start_idx: int) -> bool:
    prefix = _normalize_vi_orthography(text[:start_idx])
    prev_words = re.findall(r"[^\W\d_]+", prefix)
    if not prev_words:
        return False
    if prev_words[-1] in PRE_BO_SINGLE:
        return True
    if len(prev_words) >= 2 and (prev_words[-2], prev_words[-1]) in (("câu", "lạc"), ("cau", "lac")):
        return True
    return False


class KtnKnowledgeBase:
    """Read-only grounded knowledge repository loaded from backend/data/*.json."""

    def __init__(self) -> None:
        with (DATA_DIR / "radicals_201.json").open("r", encoding="utf-8") as fh:
            self.radicals: list[dict[str, Any]] = json.load(fh)
        with (DATA_DIR / "hanzi_radical_map.json").open("r", encoding="utf-8") as fh:
            self.hanzi_map: dict[str, list[str]] = json.load(fh)
        with (DATA_DIR / "ktn_knowledge.json").open("r", encoding="utf-8") as fh:
            self.knowledge: dict[str, Any] = json.load(fh)

        self.radicals_by_id: dict[str, dict[str, Any]] = {
            r["id"]: r for r in self.radicals
        }
        self.radicals_by_char: dict[str, dict[str, Any]] = {}
        self.radicals_by_kangxi: dict[int, dict[str, Any]] = {}
        self.radicals_by_seq: dict[int, dict[str, Any]] = {}
        self.radicals_by_sinovi_exact: dict[str, list[dict[str, Any]]] = {}
        self.radicals_by_sinovi_norm: dict[str, list[dict[str, Any]]] = {}

        for r in self.radicals:
            self.radicals_by_char[r["char"]] = r
            for v in r.get("variants", []):
                self.radicals_by_char.setdefault(v, r)
            if r.get("kangxiNumber"):
                self.radicals_by_kangxi.setdefault(int(r["kangxiNumber"]), r)
            if r.get("seqNum"):
                self.radicals_by_seq[int(r["seqNum"])] = r
            sv_raw = r.get("sinoVi", "")
            sv_keys: list[str] = []
            if sv_raw:
                sv_keys.append(_normalize_vi_orthography(sv_raw))
                if "/" in sv_raw:
                    for part in sv_raw.split("/"):
                        part = part.strip()
                        if part:
                            sv_keys.append(_normalize_vi_orthography(part))
            for key_exact in dict.fromkeys(sv_keys):
                self.radicals_by_sinovi_exact.setdefault(key_exact, []).append(r)
                key_norm = _strip_accents(key_exact)
                if key_norm:
                    self.radicals_by_sinovi_norm.setdefault(key_norm, []).append(r)

        for bucket in self.radicals_by_sinovi_exact.values():
            bucket.sort(key=lambda item: (0 if item.get("isCore60") else 1, int(item.get("seqNum", 999))))
        for bucket in self.radicals_by_sinovi_norm.values():
            bucket.sort(key=lambda item: (0 if item.get("isCore60") else 1, int(item.get("seqNum", 999))))

    def format_pinyin(self, hanzi: str) -> str:
        tones = to_pinyin(hanzi, style=Style.TONE, heteronym=False)
        return " ".join(item[0] for item in tones if item)

    def format_pinyin_tone3(self, hanzi: str) -> str:
        tones = to_pinyin(hanzi, style=Style.TONE3, heteronym=False)
        return " ".join(item[0] for item in tones if item)

    def _has_multi_char_greeting(self, text_nfc: str) -> bool:
        return any(
            g["hanzi"] in text_nfc
            for g in self.knowledge.get("greetings", [])
            if len(g.get("hanzi", "")) >= 2
        )

    def _strip_standalone_greetings(self, text_nfc: str) -> str:
        stripped = text_nfc
        for g in self.knowledge.get("greetings", []):
            gh = g.get("hanzi", "")
            if not gh:
                continue
            candidate = re.sub(
                rf"(?<![\u4e00-\u9fff]){re.escape(gh)}(?![\u4e00-\u9fff])",
                "",
                stripped,
            )
            if candidate != stripped and HANZI_CHAR_RE.search(candidate):
                stripped = candidate
        return stripped

    def _has_structural_radical_cue(
        self, text_orth: str, text_ascii: str, has_diacritics: bool
    ) -> bool:
        return (
            any(c in text_orth for c in STRUCTURAL_RADICAL_CUES)
            or (
                not has_diacritics
                and any(_strip_accents(c) in text_ascii for c in STRUCTURAL_RADICAL_CUES)
            )
            or bool(re.search(r"\bchữ\s+[\u4e00-\u9fff]+\s+(?:gồm|có)\s+bộ", text_orth))
            or bool(
                not has_diacritics
                and re.search(r"\bchu\s+[\u4e00-\u9fff]+\s+(?:gom|co)\s+bo", text_ascii)
            )
        )

    def _extract_targeted_hanzi(
        self, text_nfc: str, has_diacritics: bool
    ) -> str | None:
        patterns = (
            (
                r"(?:chữ|từ)\s+([\u4e00-\u9fff]+)\s*"
                r"(?:gồm|có|thuộc|chiết\s*tự|cấu\s*tạo|nghĩa\s*là|đọc|phiên\s*âm|phát\s*âm|mấy\s*nét|bộ\s*gì|bộ\s*nào|bộ\s*thủ)"
                if has_diacritics
                else r"(?:chu|tu)\s+([\u4e00-\u9fff]+)\s*"
                r"(?:gom|co|thuoc|chiet\s*tu|cau\s*tao|nghia\s*la|doc|phien\s*am|phat\s*am|may\s*net|bo\s*gi|bo\s*nao|bo\s*thu)"
            ),
            (
                r"(?:chiết\s*tự|cấu\s*tạo|bộ\s*thủ(?:\s*(?:của|trong))?|đọc\s*giúp(?:\s+mình)?|cách\s*đọc|phát\s*âm|phiên\s*âm|nghĩa\s*(?:của|từ))\s*"
                r"(?:chữ|từ|cụm)?\s*([\u4e00-\u9fff]+)"
                if has_diacritics
                else r"(?:chiet\s*tu|cau\s*tao|bo\s*thu(?:\s*(?:cua|trong))?|doc\s*giup(?:\s+minh)?|cach\s*doc|phat\s*am|phien\s*am|nghia\s*(?:cua|tu))\s*"
                r"(?:chu|tu|cum)?\s*([\u4e00-\u9fff]+)"
            ),
            (
                r"(?:chữ|từ)\s+([\u4e00-\u9fff]+)"
                if has_diacritics
                else r"(?:chu|tu)\s+([\u4e00-\u9fff]+)"
            ),
        )
        for pat in patterns:
            matches = re.findall(pat, text_nfc, re.IGNORECASE)
            if matches:
                return matches[-1]
        return None

    def lookup_radical_from_text(self, text: str) -> dict[str, Any] | None:
        text_nfc = unicodedata.normalize("NFC", text or "")
        has_diacritics = _has_vi_diacritics(text_nfc)
        text_orth = _normalize_vi_orthography(text_nfc)
        text_ascii = _strip_accents(text_nfc)

        has_commercial_cue = any(c in text_orth for c in COMMERCIAL_CUES) or (
            not has_diacritics and any(_strip_accents(c) in text_ascii for c in COMMERCIAL_CUES)
        )
        has_explicit_radical_cue = any(c in text_orth for c in RADICAL_EXPLICIT_CUES) or (
            not has_diacritics and any(_strip_accents(c) in text_ascii for c in RADICAL_EXPLICIT_CUES)
        )
        asks_reading_or_greeting = any(c in text_orth for c in READING_OR_GREETING_CUES) or (
            not has_diacritics and any(_strip_accents(c) in text_ascii for c in READING_OR_GREETING_CUES)
        )

        # 1A. Explicit numeric lookup: "bộ 85", "bộ thủ 85", "bộ số 85" (Kangxi ONLY, no seqNum fallback)
        num_src = text_orth if has_diacritics else text_ascii
        num_re = (
            r"\bbộ\s*(?:(thủ|số)\s*)?(\d{1,3})\b"
            if has_diacritics
            else r"\bbo\s*(?:(thu|so)\s*)?(\d{1,3})\b"
        )
        for num_match in re.finditer(num_re, num_src):
            if _is_pre_bo_compound(num_src, num_match.start()):
                continue
            after = num_src[num_match.end():].lstrip()
            m_unit = re.match(r"^([^\W\d_]+)", after)
            if m_unit and m_unit.group(1) in NUMERIC_UNIT_SKIP:
                continue
            if not num_match.group(1) and has_commercial_cue and not has_explicit_radical_cue:
                continue
            num = int(num_match.group(2))
            if 1 <= num <= 214 and num in self.radicals_by_kangxi:
                return self.radicals_by_kangxi[num]

        # 1B. Direct radical char or variant in text (skipped for multi-char phrases / reading / greeting unless structural cue)
        has_structural_cue = self._has_structural_radical_cue(
            text_orth, text_ascii, has_diacritics
        )
        target_seq = self._extract_targeted_hanzi(text_nfc, has_diacritics)
        greeting_hanzi = {
            g["hanzi"]
            for g in self.knowledge.get("greetings", [])
            if len(g.get("hanzi", "")) >= 2
        }
        has_bo_thu_phrase = bool(re.search(r"\bbộ\s+thủ\b", text_orth)) or (
            not has_diacritics and bool(re.search(r"\bbo\s+thu\b", text_ascii))
        )
        has_non_compound_bo = False
        bo_prefix_re = r"\bbộ\s+" if has_diacritics else r"\bbo\s+"
        for bm in re.finditer(bo_prefix_re, text_orth if has_diacritics else text_ascii):
            src = text_orth if has_diacritics else text_ascii
            if not _is_pre_bo_compound(src, bm.start()):
                has_non_compound_bo = True
                break
        asks_rad_char = (
            has_structural_cue
            or has_bo_thu_phrase
            or (has_non_compound_bo and not has_commercial_cue)
        )

        if target_seq and target_seq not in greeting_hanzi:
            if (not asks_reading_or_greeting or has_structural_cue) and (
                len(target_seq) == 1 or asks_rad_char
            ):
                for ch in target_seq:
                    if ch in self.radicals_by_char and (
                        asks_rad_char or ch not in self.hanzi_map
                    ):
                        return self.radicals_by_char[ch]
        else:
            analysis_text = self._strip_standalone_greetings(text_nfc)
            all_hanzi = HANZI_CHAR_RE.findall(analysis_text)
            multi_greeting_without_structural = (
                self._has_multi_char_greeting(text_nfc) and not has_structural_cue
            )
            if (
                not asks_reading_or_greeting
                and not multi_greeting_without_structural
                and (len(all_hanzi) == 1 or asks_rad_char)
            ):
                for ch in all_hanzi:
                    if ch in self.radicals_by_char and (
                        asks_rad_char or ch not in self.hanzi_map
                    ):
                        return self.radicals_by_char[ch]

        # 1C. Explicit "bộ thủ <Name>" — hard-return None if no valid radical follows (never fall through to bare "bộ")
        has_bo_thu_phrase = bool(re.search(r"\bbộ\s+thủ\b", text_orth)) or (
            not has_diacritics and bool(re.search(r"\bbo\s+thu\b", text_ascii))
        )
        if has_bo_thu_phrase:
            if (
                not has_diacritics
                and (has_commercial_cue or asks_reading_or_greeting)
                and not has_explicit_radical_cue
            ):
                return None
            bo_thu_re = (
                rf"\bbộ\s+thủ\s+({VI_LATIN_WORD}(?:/{VI_LATIN_WORD})?)\b"
                if has_diacritics
                else rf"\bbo\s+thu\s+({VI_LATIN_WORD}(?:/{VI_LATIN_WORD})?)\b"
            )
            for m_bt in re.finditer(bo_thu_re, text_nfc, re.IGNORECASE):
                raw_tok = m_bt.group(1)
                tok_orth = _normalize_vi_orthography(raw_tok)
                after = text_nfc[m_bt.end():].lstrip()
                m_next = re.match(rf"^({VI_LATIN_WORD})", after)
                next_tok_orth = _normalize_vi_orthography(m_next.group(1)) if m_next else ""
                if raw_tok.islower() and _is_vi_compound(tok_orth, next_tok_orth):
                    continue
                if has_diacritics:
                    if tok_orth in self.radicals_by_sinovi_exact:
                        return self.radicals_by_sinovi_exact[tok_orth][0]
                else:
                    tok_ascii = _strip_accents(raw_tok)
                    next_ascii = _strip_accents(next_tok_orth)
                    if (
                        tok_ascii not in ASCII_GRAMMAR_STOPWORDS
                        and not _is_vi_compound(tok_ascii, next_ascii)
                        and not (
                            not has_explicit_radical_cue
                            and _is_vi_compound("thu", tok_ascii)
                        )
                    ):
                        if tok_ascii in self.radicals_by_sinovi_norm:
                            return self.radicals_by_sinovi_norm[tok_ascii][0]
                        if len(tok_ascii) >= 3:
                            best_score = 0.0
                            best_rad: dict[str, Any] | None = None
                            for sv_norm, items in self.radicals_by_sinovi_norm.items():
                                score = fuzz.ratio(tok_ascii, sv_norm)
                                if score > best_score and score >= 88:
                                    best_score = score
                                    best_rad = items[0]
                            if best_rad is not None:
                                return best_rad
            return None

        # 1D. Bare "bộ <Name>" (suppressed when commercial cues exist without explicit radical cues)
        if (
            has_commercial_cue or (not has_diacritics and asks_reading_or_greeting)
        ) and not has_explicit_radical_cue:
            return None

        if not has_diacritics:
            has_ascii_radical_cue = has_explicit_radical_cue or any(
                cue in text_ascii for cue in ("pinyin", "bo thu")
            )
            if not has_ascii_radical_cue:
                ascii_words = re.findall(r"[a-z0-9]+", text_ascii)
                has_ascii_study_cue = any(
                    cue in text_ascii for cue in ASCII_NON_RADICAL_STUDY_CUES
                )
                if len(ascii_words) > 4 or has_ascii_study_cue:
                    return None

        bo_re = (
            rf"\bbộ\s+({VI_LATIN_WORD}(?:/{VI_LATIN_WORD})?)\b"
            if has_diacritics
            else rf"\bbo\s+({VI_LATIN_WORD}(?:/{VI_LATIN_WORD})?)\b"
        )
        for m_bo in re.finditer(bo_re, text_nfc, re.IGNORECASE):
            if _is_pre_bo_compound(text_nfc, m_bo.start()):
                continue
            raw_tok = m_bo.group(1)
            tok_orth = _normalize_vi_orthography(raw_tok)
            after = text_nfc[m_bo.end():].lstrip()
            m_next = re.match(rf"^({VI_LATIN_WORD})", after)
            next_tok_orth = _normalize_vi_orthography(m_next.group(1)) if m_next else ""
            if raw_tok.islower() and _is_vi_compound(tok_orth, next_tok_orth):
                continue
            if (
                raw_tok.islower()
                and _strip_accents(raw_tok) == "mon"
                and after
                and not has_structural_cue
                and not HANZI_CHAR_RE.search(text_nfc)
            ):
                continue
            if has_diacritics:
                if tok_orth in self.radicals_by_sinovi_exact:
                    return self.radicals_by_sinovi_exact[tok_orth][0]
            else:
                tok_ascii = _strip_accents(raw_tok)
                next_ascii = _strip_accents(next_tok_orth)
                if (
                    tok_ascii not in ASCII_GRAMMAR_STOPWORDS
                    and not _is_vi_compound(tok_ascii, next_ascii)
                    and tok_ascii in self.radicals_by_sinovi_norm
                ):
                    return self.radicals_by_sinovi_norm[tok_ascii][0]
        return None

    def decompose_hanzi_text(self, text: str) -> tuple[str, list[dict[str, Any]]] | None:
        text_nfc = unicodedata.normalize("NFC", text or "")
        target = self._extract_targeted_hanzi(text_nfc, _has_vi_diacritics(text_nfc))
        if target:
            hanzi_chars = HANZI_CHAR_RE.findall(target)
        else:
            hanzi_chars = HANZI_CHAR_RE.findall(self._strip_standalone_greetings(text_nfc))
        for ch in hanzi_chars:
            rad_ids = self.hanzi_map.get(ch)
            if rad_ids:
                rads = [self.radicals_by_id[rid] for rid in rad_ids if rid in self.radicals_by_id]
                if rads:
                    return ch, rads
        return None

    def build_hanzi_decomposition_reply(
        self, text: str, audience_mode: AudienceMode
    ) -> tuple[str, str, str, PinyinCard] | None:
        text_nfc = unicodedata.normalize("NFC", text or "")
        has_diacritics = _has_vi_diacritics(text_nfc)
        text_orth = _normalize_vi_orthography(text_nfc)
        text_ascii = _strip_accents(text_nfc)

        has_structural_cue = self._has_structural_radical_cue(
            text_orth, text_ascii, has_diacritics
        )
        has_decomp_cue = (
            has_structural_cue
            or bool(re.search(r"\bbộ\s+thủ\s+[\u4e00-\u9fff]", text_orth))
            or bool(
                not has_diacritics
                and re.search(r"\bbo\s+thu\s+[\u4e00-\u9fff]", text_ascii)
            )
        )
        asks_reading_or_greeting = any(c in text_orth for c in READING_OR_GREETING_CUES) or (
            not has_diacritics and any(_strip_accents(c) in text_ascii for c in READING_OR_GREETING_CUES)
        )
        has_commercial_cue = any(c in text_orth for c in COMMERCIAL_CUES) or (
            not has_diacritics and any(_strip_accents(c) in text_ascii for c in COMMERCIAL_CUES)
        )

        target_seq = self._extract_targeted_hanzi(text_nfc, has_diacritics)
        greeting_hanzi = {
            g["hanzi"]
            for g in self.knowledge.get("greetings", [])
            if len(g.get("hanzi", "")) >= 2
        }
        if target_seq:
            if target_seq in greeting_hanzi and not has_structural_cue:
                return None
            if len(target_seq) >= 2 and not has_structural_cue:
                return None
            decomp = self.decompose_hanzi_text(target_seq)
            can_decomp = bool(
                decomp
                and (
                    has_decomp_cue
                    or (len(target_seq) == 1 and not asks_reading_or_greeting and not has_commercial_cue)
                )
            )
        else:
            if self._has_multi_char_greeting(text_nfc) and not has_structural_cue:
                return None
            analysis_text = self._strip_standalone_greetings(text_nfc)
            hanzi_chars = HANZI_CHAR_RE.findall(analysis_text)
            if len(hanzi_chars) >= 2 and not has_structural_cue:
                return None
            decomp = self.decompose_hanzi_text(analysis_text)
            can_decomp = bool(
                decomp
                and (
                    has_decomp_cue
                    or (len(hanzi_chars) == 1 and not asks_reading_or_greeting and not has_commercial_cue)
                )
            )

        if decomp and can_decomp:
            ch, rads = decomp
            py = self.format_pinyin(ch)
            rad_parts = [
                f"bộ {r['sinoVi']} ({r['char']}, nghĩa {r['meaningVi'].lower()})"
                for r in rads
            ]
            rad_summary = " + ".join(rad_parts)
            card = PinyinCard(
                type="radical",
                title=f"Chiết tự Bộ thủ · Chữ {ch}",
                hanzi=ch,
                pinyin=py,
                meaning=f"Gồm {len(rads)} bộ: {', '.join(r['sinoVi'] + ' ' + r['char'] for r in rads)}",
                tip=rads[0].get("pictographStoryVi", "Học qua 214 Bộ thủ giúp nhớ chữ Hán tự nhiên."),
            )
            if audience_mode == "parent":
                reply = (
                    f"Chữ {ch} ({py}) được ghép từ {rad_summary}. "
                    "Trong gói trải nghiệm 7 ngày cho bé, Khổng Tử Nhí dạy nhận diện 214 Bộ thủ bằng hình ảnh sinh động kèm 2–3 lần cô giáo chấm chữa trực tiếp ạ."
                )
            else:
                reply = (
                    f"Chữ {ch} ({py}) gồm {rad_summary}. "
                    "Khi nắm vững 214 Bộ thủ, người lớn đi làm nhớ mặt chữ rất nhanh để đọc tài liệu và nhắn tin với đối tác ạ."
                )
            return reply, ch, py, card
        return None

    def build_specific_radical_reply(
        self, text: str, audience_mode: AudienceMode
    ) -> tuple[str, str, str, PinyinCard] | None:
        rad = self.lookup_radical_from_text(text)
        if not rad:
            return None
        variants_note = (
            f" (biến thể {', '.join(rad['variants'])})" if rad.get("variants") else ""
        )
        ex = rad["examples"][0] if rad.get("examples") else None
        ex_text = (
            f" Ví dụ từ ghép: {ex['word']} ({ex['pinyin']} — {ex['meaningVi']})."
            if ex
            else ""
        )
        card = PinyinCard(
            type="radical",
            title=f"Bộ {rad['sinoVi']} (#{rad.get('kangxiNumber', rad.get('seqNum'))})",
            hanzi=rad["char"],
            pinyin=rad["pinyin"],
            meaning=f"{rad['meaningVi']} · {rad['strokes']} nét",
            tip=rad.get("pictographStoryVi", ""),
        )
        reply = (
            f"Bộ {rad['sinoVi']} {rad['char']}{variants_note}, phiên âm {rad['pinyin']}, "
            f"nghĩa là {rad['meaningVi'].lower()} ({rad['strokes']} nét). "
            f"{rad.get('pictographStoryVi', '')}{ex_text}"
        ).strip()
        return reply, rad["char"], rad["pinyin"], card

    def build_radical_reply(
        self, text: str, audience_mode: AudienceMode
    ) -> tuple[str, str, str, PinyinCard] | None:
        return self.build_hanzi_decomposition_reply(text, audience_mode) or self.build_specific_radical_reply(
            text, audience_mode
        )

    def build_greeting_reply(self, text: str, audience_mode: AudienceMode) -> tuple[str, str, str, PinyinCard] | None:
        lowered = text.lower()
        greetings = self.knowledge.get("greetings", [])
        # Match specific greeting phrases first (prioritizing explicit Vietnamese phrase match if multiple)
        matched = [
            g for g in greetings if g["hanzi"] in text or g["vi"].lower() in lowered
        ]
        if matched:
            remaining = text
            for g in matched:
                remaining = remaining.replace(g["hanzi"], "")
            if HANZI_CHAR_RE.search(remaining):
                return None
            matched.sort(key=lambda g: 0 if g["vi"].lower() in lowered else 1)
            suffix = (
                "Ba mẹ có thể cho bé thực hành câu này trong trải nghiệm 7 ngày kèm cô giáo sửa âm nhé!"
                if audience_mode == "parent"
                else "Mỗi buổi tối luyện vài câu chào hỏi chuẩn thanh điệu là mình tự tin giao tiếp công sở ngay ạ!"
            )
            if len(matched) == 1:
                g = matched[0]
                card = PinyinCard(
                    type="greeting",
                    title=f"Giao tiếp cơ bản · {g['vi']}",
                    hanzi=g["hanzi"],
                    pinyin=g["pinyin"],
                    meaning=g["vi"],
                    tip=g["tip"],
                )
                reply = f"Câu \"{g['vi']}\" đọc là {g['hanzi']} ({g['pinyin']}). {g['tip']} {suffix}"
                return reply, g["hanzi"], g["pinyin"], card

            primary, secondary = matched[0], matched[1]
            combined_hanzi = f"{primary['hanzi']} · {secondary['hanzi']}"
            combined_pinyin = f"{primary['pinyin']} · {secondary['pinyin']}"
            card = PinyinCard(
                type="greeting",
                title=f"Giao tiếp cơ bản · {primary['vi']} & {secondary['vi']}",
                hanzi=combined_hanzi,
                pinyin=combined_pinyin,
                meaning=f"{primary['vi']} · {secondary['vi']}",
                tip=f"{primary['tip']} {secondary['tip']}",
            )
            reply = (
                f"Câu \"{primary['vi']}\" đọc là {primary['hanzi']} ({primary['pinyin']}), "
                f"còn \"{secondary['vi']}\" là {secondary['hanzi']} ({secondary['pinyin']}). "
                f"{primary['tip']} {suffix}"
            )
            return reply, combined_hanzi, combined_pinyin, card

        if any(k in lowered for k in ("chào hỏi", "xin chào", "nǐ hǎo", "ni hao")):
            g = greetings[0]
            card = PinyinCard(
                type="greeting",
                title="Chào hỏi cơ bản",
                hanzi=g["hanzi"],
                pinyin=g["pinyin"],
                meaning=g["vi"],
                tip=g["tip"],
            )
            reply = (
                f"Câu chào quen thuộc nhất là {g['hanzi']} ({g['pinyin']} — {g['vi']}). "
                f"{g['tip']}"
            )
            return reply, g["hanzi"], g["pinyin"], card
        return None

    def build_pinyin_reply(self, text: str, audience_mode: AudienceMode) -> tuple[str, str, str, PinyinCard] | None:
        text_nfc = unicodedata.normalize("NFC", text or "")
        lowered = text_nfc.lower()
        target_seq = self._extract_targeted_hanzi(text_nfc, _has_vi_diacritics(text_nfc))
        if target_seq:
            hanzi_seq = target_seq
        else:
            stripped_for_pinyin = self._strip_standalone_greetings(text_nfc)
            hanzi_seq = "".join(HANZI_SEQ_RE.findall(stripped_for_pinyin))
        asks_pinyin = any(
            k in lowered
            for k in ("pinyin", "thanh điệu", "4 thanh", "bốn thanh", "phát âm", "đọc giúp")
        )
        if not asks_pinyin and not hanzi_seq:
            return None

        if hanzi_seq:
            py = self.format_pinyin(hanzi_seq)
            py3 = self.format_pinyin_tone3(hanzi_seq)
            card = PinyinCard(
                type="pinyin",
                title="Phiên âm Pinyin chuẩn",
                hanzi=hanzi_seq,
                pinyin=py,
                meaning=f"Ký hiệu thanh điệu: {py3}",
                tip="Luyện chậm từng âm tiết theo 4 thanh điệu để phát âm tròn vành rõ chữ.",
            )
            reply = (
                f"Cụm {hanzi_seq} đọc phiên âm là {py} ({py3}). "
                "Lưu ý ngắt nhịp rõ từng thanh điệu: thanh 1 ngang cao, thanh 2 lên, thanh 3 hạ rồi nhích lên, thanh 4 dứt khoát đi xuống ạ."
            )
            return reply, hanzi_seq, py, card

        tones = self.knowledge.get("pinyin_tones", [])
        tones_summary = "; ".join(f"{t['name']}: {t['example']}" for t in tones)
        card = PinyinCard(
            type="pinyin",
            title="4 Thanh điệu Pinyin cơ bản",
            hanzi="妈 麻 马 骂",
            pinyin="mā · má · mǎ · mà",
            meaning="4 thanh điệu cơ bản trong tiếng Trung",
            tip="Mỗi thanh điệu thay đổi hoàn toàn nghĩa của từ.",
        )
        tail = (
            "Trong gói trải nghiệm 7 ngày cho bé, cô giáo chấm chữa phát âm trực tiếp 2–3 lần để bé chuẩn ngay từ đầu ạ."
            if audience_mode == "parent"
            else "Lớp 1 kèm 1 cho người đi làm luôn chỉnh kỹ 4 thanh điệu ngay từ buổi đầu để bạn nói tự nhiên ạ."
        )
        reply = f"Tiếng Trung có 4 thanh điệu chính: {tones_summary}. {tail}"
        return reply, "妈 麻 马 骂", "mā · má · mǎ · mà", card

    def match_faq_reply(self, text: str, audience_mode: AudienceMode) -> tuple[str, str, str, PinyinCard] | None:
        text_nfc = unicodedata.normalize("NFC", text or "")
        has_diacritics = _has_vi_diacritics(text_nfc)
        query_norm = _normalize_vi_orthography(text_nfc) if has_diacritics else _strip_accents(text_nfc)
        faqs: list[dict[str, Any]] = self.knowledge.get("faqs", [])

        # Priority 1: Explicit age detection (<5, 5-6, 7-11, 12-18)
        age_re = r"\b(\d{1,2})\s*tuổi\b" if has_diacritics else r"\b(\d{1,2})\s*tuoi\b"
        age_match = re.search(age_re, query_norm)
        if age_match:
            age = int(age_match.group(1))
            target_id = (
                "age_4"
                if age < 5
                else "age_5_6"
                if age <= 6
                else "age_7_11"
                if age <= 11
                else "age_12_18"
                if age <= 18
                else "adult_office"
            )
            for faq in faqs:
                if faq["id"] == target_id:
                    return self._faq_to_tuple(faq, audience_mode)

        # Priority 2: Exact keyword overlap count + RapidFuzz WRatio
        # Unaccented keyword matching runs ONLY when input has no Vietnamese diacritics.
        best_score = 0.0
        best_faq: dict[str, Any] | None = None
        for faq in faqs:
            kw_hits = 0
            fuzzy_max = 0.0
            for kw in faq["keywords"]:
                kw_norm = _normalize_vi_orthography(kw) if has_diacritics else _strip_accents(kw)
                if len(kw_norm) <= 4:
                    if re.search(rf"\b{re.escape(kw_norm)}\b", query_norm):
                        kw_hits += 1
                elif kw_norm in query_norm:
                    kw_hits += 1
                ratio = fuzz.WRatio(query_norm, kw_norm)
                if ratio > fuzzy_max:
                    fuzzy_max = ratio
            audience_bonus = 8.0 if faq.get("audience") in (audience_mode, "both") else 0.0
            score = kw_hits * 35.0 + (fuzzy_max if fuzzy_max >= 65 else 0.0) + audience_bonus
            if score > best_score and (kw_hits > 0 or fuzzy_max >= 72):
                best_score = score
                best_faq = faq

        if best_faq:
            return self._faq_to_tuple(best_faq, audience_mode)
        return None

    def _faq_to_tuple(
        self, faq: dict[str, Any], audience_mode: AudienceMode
    ) -> tuple[str, str, str, PinyinCard]:
        answer = faq["answer_parent"] if audience_mode == "parent" else faq["answer_adult"]
        c = faq["card"]
        card = PinyinCard(
            type=c["type"],
            title=c["title"],
            hanzi=c.get("hanzi", ""),
            pinyin=c.get("pinyin", ""),
            meaning=c.get("meaning", ""),
            tip=c.get("tip", ""),
        )
        return answer, card.hanzi, card.pinyin, card


@lru_cache(maxsize=1)
def get_knowledge_base() -> KtnKnowledgeBase:
    return KtnKnowledgeBase()
