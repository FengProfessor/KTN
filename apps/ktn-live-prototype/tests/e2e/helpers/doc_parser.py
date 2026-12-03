"""Opaque-box Markdown parser & R1-R3 semantic/compliance scanners."""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urlparse

URL_RE = re.compile(r"https?://[^\s<>\]\"'`]+")
PLACEHOLDER_URL_RE = re.compile(
    r"(?:e2e\.|-test\b|example\.com|example\.org|localhost|127\.0\.0\.1|\bTODO\b|\bTBD\b|placeholder|xxx)",
    re.IGNORECASE,
)
MALFORMED_MD_LINK_RE = re.compile(r"\]\(\s*\)|\]\([^)\n]*\s+[^)\n]*\)")

FORBIDDEN_VIEWER_JARGON_RE = re.compile(
    r"\b(?:SKU|LMS|CRM|API|CTA|KPI|CSV|C\s+S\s+V|WebSocket|webhook|Web\s+Push)\b",
    re.IGNORECASE,
)
FORBIDDEN_LITERAL_TAGS_RE = re.compile(
    r"(?:\[AI\]|\[Kịch bản\]|e2e\.|-test\b)",
    re.IGNORECASE,
)

PROHIBITION_PREFIX_RE = re.compile(
    r"(?:không\s+(?:được|nên|dùng|đọc|nhắc|kéo|gửi|đặt|chèn|kèm|dẫn)|cấm|tránh|tuyệt\s+đối\s+không|nghiêm\s+cấm|loại\s+trừ|vi\s+phạm|bị\s+gậy|redirecting\s+traffic)",
    re.IGNORECASE,
)

ZALO_MESSENGER_CTA_RE = re.compile(
    r"(?:\bZalo\b|\bMessenger\b|quét\s*(?:mã\s*)?QR|\b0[35789][0-9]{8}\b|\+84[35789][0-9]{8}\b)",
    re.IGNORECASE,
)

PAID_SAAS_RE = re.compile(
    r"\b(?:OpenAI\s+API|GPT-4o|Claude\s+API|Anthropic\s+API|ElevenLabs|HeyGen|D-ID|Synthesia|Azure\s+Speech|Groq\s+API|Gemini\s+API)\b",
    re.IGNORECASE,
)


def resolve_doc_file(docs_dir: Path, expected_prefix: str, fallback_keywords: tuple[str, ...] = ()) -> Path:
    """Resolve 01-*.md..04-*.md cleanly without hardcoding brittle non-prefix variations."""
    if not docs_dir.exists():
        raise FileNotFoundError(f"Live docs directory missing: {docs_dir}")
    candidates = sorted(docs_dir.glob(f"{expected_prefix}*.md"))
    if candidates:
        return candidates[0]
    for md in sorted(docs_dir.glob("*.md")):
        name_lower = md.name.lower()
        if any(kw.lower() in name_lower for kw in fallback_keywords):
            return md
    raise FileNotFoundError(
        f"Expected markdown deliverable starting with '{expected_prefix}' in {docs_dir}"
    )


def read_doc_text(doc_path: Path) -> str:
    return doc_path.read_text(encoding="utf-8")


def extract_urls(text: str) -> list[str]:
    urls: list[str] = []
    for raw in URL_RE.findall(text):
        cleaned = raw.rstrip(".,;:)!?\"'")
        urls.append(cleaned)
    return urls


def find_placeholder_urls(urls: list[str]) -> list[str]:
    bad: list[str] = []
    for url in urls:
        parsed = urlparse(url)
        if not parsed.netloc or "." not in parsed.netloc:
            bad.append(url)
            continue
        if PLACEHOLDER_URL_RE.search(url):
            bad.append(url)
    return bad


def find_malformed_markdown_links(text: str) -> list[str]:
    return MALFORMED_MD_LINK_RE.findall(text)


def extract_section(text: str, heading_pattern: str) -> str:
    """Return text from the first heading matching heading_pattern until the next heading of <= level.
    Prefers H2-H6 section headings over an H1 document title if both match.
    """
    lines = text.splitlines()
    pat = re.compile(heading_pattern, re.IGNORECASE)
    matches: list[tuple[int, int]] = []
    for idx, line in enumerate(lines):
        m = re.match(r"^(#{1,6})\s+(.+)$", line.strip())
        if m and pat.search(m.group(2)):
            matches.append((idx, len(m.group(1))))
    if not matches:
        return ""
    sub_matches = [pair for pair in matches if pair[1] >= 2]
    start_idx, start_level = sub_matches[0] if sub_matches else matches[0]
    collected = [lines[start_idx]]
    for line in lines[start_idx + 1 :]:
        m = re.match(r"^(#{1,6})\s+(.+)$", line.strip())
        if m and len(m.group(1)) <= start_level:
            break
        collected.append(line)
    return "\n".join(collected)


def extract_markdown_tables(text: str) -> list[list[list[str]]]:
    """Parse markdown pipe tables into a list of tables -> rows -> cells."""
    tables: list[list[list[str]]] = []
    current: list[list[str]] = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("|") and stripped.endswith("|") and stripped.count("|") >= 2:
            cells = [c.strip() for c in stripped.strip("|").split("|")]
            # Skip separator rows like |---|---|
            if all(re.match(r"^:?-{2,}:?$", c.replace(" ", "")) for c in cells if c):
                continue
            current.append(cells)
        else:
            if len(current) >= 2:
                tables.append(current)
            current = []
    if len(current) >= 2:
        tables.append(current)
    return tables


def extract_viewer_dialogue_lines(text: str) -> list[str]:
    """Extract viewer-facing spoken dialogue lines and on-screen viewer text from live scripts."""
    dialogue: list[str] = []
    speaker_label = (
        r"(?:Lời\s*thoại(?:\s+mẫu)?|MC(?:\s+AI)?|Host|Giáo\s*viên|Cô\s*giáo|Thầy\s*giáo|"
        r"(?:Cô|Thầy)\s+[^\W\d_][\w-]*(?:\s+[^\W\d_][\w-]*){0,3}|"
        r"AI|Co-host|Trợ\s*lý\s*AI|Phản\s*hồi\s*AI|Câu\s*mẫu|Overlay|Chữ\s*hiển\s*thị|Viewer|"
        r"Khi\s+[^:\n]{3,80}?\s*[—–-]\s*(?:Giáo\s*viên|Trợ\s*lý\s*AI|Cô(?:\s+\w+)?|Thầy(?:\s+\w+)?|MC))"
    )
    speaker_re = re.compile(
        rf"^(?:(?:[-*+]|\d+[.)])\s+)?(?:\*\*)?{speaker_label}(?:\*\*\s*:|:\s*\*\*|:\s*)\s*(.+)$",
        re.IGNORECASE,
    )
    quoted_re = re.compile(r'["“]([^"”]{10,})["”]')
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith(">"):
            content = line.lstrip("> ").strip()
            # Ignore doc-level meta callouts like > Áp dụng...
            if not re.match(r"^(?:Áp dụng|Mục đích|Lưu ý nội bộ|Lưu ý biên tập|Ghi chú kỹ thuật)", content, re.IGNORECASE):
                dialogue.append(content)
            continue
        m = speaker_re.match(line)
        if m:
            dialogue.append(m.group(1).strip())
            continue
        if line.startswith("|") and line.endswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            for cell in cells:
                if any(q in cell for q in ('"', "“")) or re.search(r"(?:chào|em|anh|chị|phụ huynh|bé|web|7 ngày|bộ thủ|pinyin)", cell, re.IGNORECASE):
                    if not re.match(r"^(?:Thời lượng|Giai đoạn|Phân đoạn|Mục tiêu|Loại|Kênh)$", cell, re.IGNORECASE):
                        dialogue.append(cell)
            continue
        for qm in quoted_re.findall(line):
            dialogue.append(qm.strip())
    return dialogue


def scan_forbidden_jargon(text: str) -> list[str]:
    hits = FORBIDDEN_VIEWER_JARGON_RE.findall(text)
    hits.extend(FORBIDDEN_LITERAL_TAGS_RE.findall(text))
    return hits


def scan_positive_redirect_ctas(lines: list[str]) -> list[str]:
    """Detect Zalo/Messenger/QR/phone CTAs appearing outside explicit prohibition statements."""
    violations: list[str] = []
    for line in lines:
        if ZALO_MESSENGER_CTA_RE.search(line) and not PROHIBITION_PREFIX_RE.search(line):
            violations.append(line)
    return violations


def find_mandatory_paid_apis(text: str) -> list[str]:
    """Detect paid cloud APIs mentioned outside explicit exclusion/comparison-against lines."""
    exclusion_re = re.compile(
        r"(?:không\s+dùng|loại\s+trừ|tránh|thay\s+thế|cấm|excluded|not\s+used|paid\s+alternative|trả\s+phí\s*\(không|0đ\s+thay\s+vì|khác\s+với)",
        re.IGNORECASE,
    )
    hits: list[str] = []
    for line in text.splitlines():
        m = PAID_SAAS_RE.search(line)
        if m and not exclusion_re.search(line):
            hits.append(f"{m.group(0)} in: {line.strip()[:120]}")
    return hits
