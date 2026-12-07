import json
import os
import fitz
import cv2
import numpy as np
from PIL import Image, ImageDraw

HSK1_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk1\docs\HSK1_SBT.pdf"
HSK2_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk2\docs\HSK2_SBT.pdf"

SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"
PROOF_DIR = os.path.join(SCRATCH_DIR, "overlay_proofs")
AUDIT_JSON = os.path.join(SCRATCH_DIR, "audio_audit_report.json")
OUT_JSON = os.path.join(SCRATCH_DIR, "measured_overlays.json")

os.makedirs(PROOF_DIR, exist_ok=True)


def render_page_rgb_gray(doc, pdf_page: int):
    pg = doc[pdf_page - 1]
    pix = pg.get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def pct_x(px: float, w: int) -> float:
    return round(float(px) / w * 100.0, 2)


def pct_y(py: float, h: int) -> float:
    return round(float(py) / h * 100.0, 2)


def detect_hollow_squares(gray, x_min_p=78.0, x_max_p=93.0, y_min_p=18.0, y_max_p=92.0):
    H, W = gray.shape
    ink = (gray < 215).astype(np.uint8) * 255
    contours, _ = cv2.findContours(ink, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp = x / W * 100.0, y / H * 100.0
        if not (x_min_p <= xp <= x_max_p and y_min_p <= yp <= y_max_p):
            continue
        if 24 <= w <= 52 and 24 <= h <= 52 and 0.85 <= w / h <= 1.18:
            inner = gray[y + 5 : y + h - 5, x + 5 : x + w - 5]
            if inner.size > 0 and np.mean(inner > 210) > 0.72:
                boxes.append({
                    "x": pct_x(x, W),
                    "y": pct_y(y, H),
                    "w": pct_x(w, W),
                    "h": pct_y(h, H),
                    "yc": pct_y(y + h * 0.5, H),
                    "px": (x, y, w, h),
                })
    boxes.sort(key=lambda b: b["y"])
    dedup = []
    for b in boxes:
        if not dedup or abs(b["y"] - dedup[-1]["y"]) > 1.5:
            dedup.append(b)
    return dedup


def detect_table_grid(gray, col0_x_range_p, y_range_p):
    H, W = gray.shape
    y0, y1 = int(y_range_p[0] / 100 * H), int(y_range_p[1] / 100 * H)

    # 1. Full-width H-borders via clean col0 strip first
    c0a, c0b = int(col0_x_range_p[0] / 100 * W), int(col0_x_range_p[1] / 100 * W)
    strip = gray[y0:y1, c0a:c0b] < 225
    hits = np.where(np.mean(strip, axis=1) > 0.85)[0] + y0
    h_clust = []
    for y in hits:
        if not h_clust or y - h_clust[-1][-1] > 8:
            h_clust.append([y])
        else:
            h_clust[-1].append(y)
    h_lines = [round(float(np.mean(c)) / H * 100.0, 2) for c in h_clust]

    # 2. Vertical column dividers via thin-stroke filter across exact table height [h_lines[0], h_lines[-1]]
    ty0 = int(h_lines[0] / 100 * H)
    ty1 = int(h_lines[-1] / 100 * H)
    blur_h = cv2.GaussianBlur(gray[ty0:ty1, :], (15, 1), 0)
    thin_v = ((blur_h.astype(int) - gray[ty0:ty1, :].astype(int)) > 16).astype(np.uint8)
    v_dil = cv2.dilate(thin_v, np.ones((1, 9), np.uint8))
    v_hits = np.where(np.mean(v_dil, axis=0) > 0.72)[0]
    v_clust = []
    for x in v_hits:
        if not v_clust or x - v_clust[-1][-1] > 12:
            v_clust.append([x])
        else:
            v_clust[-1].append(x)
    v_lines = [round(float(np.mean(c)) / W * 100.0, 2) for c in v_clust if 5.0 < (np.mean(c) / W * 100.0) < 95.0]
    return h_lines, v_lines


def detect_parens_blank(gray, xr_p, yr_p):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    roi = (gray[y0:y1, x0:x1] < 200).astype(np.uint8)
    nl, _, stats, _ = cv2.connectedComponentsWithStats(roi)
    parens = []
    for k in range(1, nl):
        cx, cy, cw, ch, area = stats[k]
        if 3 <= cw <= 14 and 15 <= ch <= 34:
            parens.append((cx + x0, cy + y0, cw, ch))
    parens.sort(key=lambda p: p[0])
    cands = []
    for i in range(len(parens)):
        ax, ay, aw, ah = parens[i]
        for j in range(i + 1, len(parens)):
            bx, by, bw, bh = parens[j]
            gap_px = bx - (ax + aw)
            if 50 <= gap_px <= 92 and abs(ay - by) <= 5:
                mid = roi[(min(ay, by) - y0) + 2 : (max(ay + ah, by + bh) - y0) - 2, (ax + aw - x0) + 2 : (bx - x0) - 2]
                if mid.size > 0 and np.mean(mid == 0) > 0.95:
                    # 2px inward margin inside parentheses, +/- 2px vertical height matching Hanzi baseline/cap
                    pad_x = 2
                    pad_y = 2
                    bx_in = ax + aw + pad_x
                    bw_in = max(16, gap_px - 2 * pad_x)
                    by_in = min(ay, by) - pad_y
                    bh_in = max(ah, bh) + 2 * pad_y
                    cands.append((
                        pct_x(bx_in, W),
                        pct_y(by_in, H),
                        pct_x(bw_in, W),
                        pct_y(bh_in, H),
                        pct_y(by_in + bh_in * 0.5, H),
                        gap_px,
                    ))
    if not cands:
        raise RuntimeError(f"Parenthesis pair not found in x={xr_p} y={yr_p}")
    # Prefer gap closest to ~68-76px
    cands.sort(key=lambda c: abs(c[5] - 72))
    c = cands[0]
    return {"x": c[0], "y": c[1], "w": c[2], "h": c[3], "yc": c[4]}


def detect_heading_speaker(gray, xr_p, yr_p):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    dark = (gray[y0:y1, x0:x1] < 220).astype(np.uint8)
    rows = np.where(dark.sum(axis=1) > 6)[0]
    if len(rows) == 0:
        raise RuntimeError(f"Heading speaker not found in x={xr_p} y={yr_p}")
    band = dark[rows[0] : rows[-1] + 1]
    cols = np.where(band.sum(axis=0) >= 2)[0]
    yc = pct_y(np.mean(rows) + y0, H)
    xmax = pct_x(cols[-1] + x0, W)
    return round(xmax + 1.1, 2), yc


def detect_left_num_center(gray, xr_p, yr_p):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    roi = (gray[y0:y1, x0:x1] < 200).astype(np.uint8)
    dil = cv2.dilate(roi, np.ones((2, 10), np.uint8))
    nl, _, stats, _ = cv2.connectedComponentsWithStats(dil)
    hits = []
    for k in range(1, nl):
        cx, cy, cw, ch, _ = stats[k]
        if 12 <= ch <= 34 and 8 <= cw <= 55:
            hits.append((pct_x(cx + x0, W), pct_y(cy + ch * 0.5 + y0, H)))
    if not hits:
        raise RuntimeError(f"Number not found in x={xr_p} y={yr_p}")
    hits.sort(key=lambda t: t[0])
    return hits[0]


def detect_text_zone_row(gray, y_band_p, col_ranges_p):
    H, W = gray.shape
    y0, y1 = int(y_band_p[0] / 100 * H), int(y_band_p[1] / 100 * H)
    raw_boxes = []
    for key, (x0p, x1p) in zip(["A", "B", "C"], col_ranges_p):
        x0, x1 = int(x0p / 100 * W), int(x1p / 100 * W)
        dark = gray[y0:y1, x0:x1] < 192
        rx = np.where(dark.sum(axis=0) >= 2)[0]
        ry = np.where(dark.sum(axis=1) >= 2)[0]
        if len(rx) == 0 or len(ry) == 0:
            raise RuntimeError(f"Empty text option {key} in y={y_band_p} x=({x0p},{x1p})")
        bx0 = max(0, int(rx[0]) + x0 - 6)
        bx1 = min(W, int(rx[-1]) + x0 + 7)
        by0 = max(0, int(ry[0]) + y0 - 4)
        by1 = min(H, int(ry[-1]) + y0 + 5)
        raw_boxes.append((key, bx0, by0, bx1, by1))

    # Align top & height uniformly across A/B/C on the same question row
    row_y0 = min(b[2] for b in raw_boxes)
    row_y1 = max(b[4] for b in raw_boxes)
    zones = []
    for key, bx0, _, bx1, _ in raw_boxes:
        zones.append({
            "key": key,
            "rect": {
                "x": pct_x(bx0, W),
                "y": pct_y(row_y0, H),
                "w": pct_x(bx1 - bx0, W),
                "h": pct_y(row_y1 - row_y0, H),
            },
        })
    return zones


def detect_hsk1_p15_badges(rgb):
    H, W, _ = rgb.shape
    r, gg, b = rgb[:, :, 0].astype(int), rgb[:, :, 1].astype(int), rgb[:, :, 2].astype(int)
    red_mask = ((r - gg > 35) & (r - b > 35) & (r > 130)).astype(np.uint8) * 255
    nl, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(red_mask, np.ones((4, 4), np.uint8)))
    badges = []
    speaker_parts = []
    for k in range(1, nl):
        x, y, w, h, _ = stats[k]
        yp = y / H * 100.0
        xp = x / W * 100.0
        if 11.0 <= xp <= 16.0 and 30.0 <= yp <= 80.0 and 20 <= w <= 50 and 18 <= h <= 45:
            badges.append((pct_x(x, W), pct_y(y + h * 0.5, H)))
        if 52.0 <= xp <= 62.0 and 27.0 <= yp <= 31.0:
            speaker_parts.append((x, y, x + w, y + h))
    badges.sort(key=lambda t: t[1])
    if len(badges) != 4:
        raise RuntimeError(f"Expected 4 red item badges on HSK1 p15, found {len(badges)}: {badges}")
    sp_xmax = max(p[2] for p in speaker_parts)
    sp_yc = np.mean([(p[1] + p[3]) * 0.5 for p in speaker_parts])
    return badges, (round(pct_x(sp_xmax, W) + 1.0, 2), pct_y(sp_yc, H))


def inset_cell(x0p, y0p, x1p, y1p):
    # 1px inner margin so active box stays flush inside printed table lines without blurring grid borders
    return {
        "x": round(x0p + 0.12, 2),
        "y": round(y0p + 0.08, 2),
        "w": round((x1p - x0p) - 0.24, 2),
        "h": round((y1p - y0p) - 0.16, 2),
    }


def main():
    with open(AUDIT_JSON, "r", encoding="utf-8") as f:
        audit_data = json.load(f)
    slices = {s["id"]: (s["startSec"], s["endSec"]) for s in audit_data["slices"]}

    d1 = fitz.open(HSK1_PDF)
    d2 = fitz.open(HSK2_PDF)

    # ---- HSK 1 BÀI 4 (7 pages: tr.15..21 -> pdf 25..31) ----
    # p.15
    rgb15, g15 = render_page_rgb_gray(d1, 25)
    badges15, sp15 = detect_hsk1_p15_badges(rgb15)
    p15_cfg = {
        "pdfPage": 25,
        "printedPage": 15,
        "skill": "listening",
        "sectionBadge": "Trang 15 · Nghe & Luyện đọc (听读练)",
        "sectionGuideVi": "Bấm nút ▶ Nghe File 1 ngay trên loa 4-2 (hoặc từng mục 1–4) để nghe phân biệt thanh 3 và thanh nhẹ; bấm 💬 ở lề phải để xem hướng dẫn phát âm tiếng Việt.",
        "sectionAudioPins": [
            {
                "id": "hsk1-l4-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": sp15[0], "y": sp15[1]},
                "trackMatch": "听读练",
                "startSec": slices["hsk1-l4-f1-all"][0],
                "endSec": slices["hsk1-l4-f1-all"][1],
            }
        ],
        "practicePins": [
            {
                "id": "hsk1-l4-p15-m1",
                "numLabel": "Mục 1 · Phân biệt âm tiết",
                "playPos": {"x": round(badges15[0][0] - 4.5, 2), "y": badges15[0][1]},
                "infoPos": {"x": 92.8, "y": badges15[0][1]},
                "trackMatch": "听读练",
                "startSec": slices["hsk1-l4-p15-m1"][0],
                "endSec": slices["hsk1-l4-p15-m1"][1],
                "titleVi": "Mục 1: Nghe chọn âm tiết đúng và đọc to",
                "guideVi": "Chú ý bật hơi ở hàng p/c/q (pā, cì, qū) và đọc tròn môi ở cặp jú / qū.",
                "vietsubNotes": [
                    "(1) pā – bā (bật hơi mạnh khi đọc pā)",
                    "(2) zì – cì (âm c đọc sát răng bật hơi)",
                    "(3) náng – láng (phân biệt mũi n và lưỡi cong nhẹ l)",
                    "(4) jú – qǔ | (5) mén – méng | (6) rù – lù | (7) kè – rè | (8) qīn – qīng",
                ],
            },
            {
                "id": "hsk1-l4-p15-m2",
                "numLabel": "Mục 2 · Biến điệu thanh 3",
                "playPos": {"x": round(badges15[1][0] - 4.5, 2), "y": badges15[1][1]},
                "infoPos": {"x": 92.8, "y": badges15[1][1]},
                "trackMatch": "听读练",
                "startSec": slices["hsk1-l4-p15-m2"][0],
                "endSec": slices["hsk1-l4-p15-m2"][1],
                "titleVi": "Mục 2: Đọc đuổi theo băng — Biến điệu hai thanh 3 liền nhau",
                "guideVi": "Khi 2 âm tiết cùng mang thanh 3 đứng cạnh nhau, âm thứ nhất đọc lên giọng giống thanh 2 (ví dụ: nǐ hǎo → ní hǎo).",
                "vietsubNotes": [
                    "(1) nǐ hǎo (xin chào) · (2) kěyǐ (có thể) · (3) nǎlǐ (ở đâu) · (4) shuǐguǒ (hoa quả)",
                    "(5) shǒubiǎo (đồng hồ) · (6) suǒyǐ (cho nên) · (7) hěn cháng (rất dài) · (8) hǎojiǔ (lâu lắm rồi)",
                    "(9) wǎndiǎn (muộn chút) · (10) liǎojiě (tìm hiểu) · (11) xǐzǎo (tắm) · (12) zhǐyǒu (chỉ có)",
                ],
            },
            {
                "id": "hsk1-l4-p15-m3",
                "numLabel": "Mục 3 · Thanh nhẹ",
                "playPos": {"x": round(badges15[2][0] - 4.5, 2), "y": badges15[2][1]},
                "infoPos": {"x": 92.8, "y": badges15[2][1]},
                "trackMatch": "听读练",
                "startSec": slices["hsk1-l4-p15-m3"][0],
                "endSec": slices["hsk1-l4-p15-m3"][1],
                "titleVi": "Mục 3: Đọc đuổi — Nhận biết âm thanh nhẹ (轻声)",
                "guideVi": "Âm tiết thứ hai không đánh dấu thanh điệu sẽ đọc thật nhẹ, ngắn và dứt khoát (ví dụ: xièxie, piàoliang).",
                "vietsubNotes": [
                    "(1) bāozi (bánh bao) · (2) xièxie (cảm ơn) · (3) piányi (rẻ) · (4) dìdi (em trai)",
                    "(5) piàoliang (xinh đẹp) · (6) méi guānxi (không sao đâu) · (7) duìbuqǐ (xin lỗi) · (8) rènshi (quen biết)",
                ],
            },
            {
                "id": "hsk1-l4-p15-m4",
                "numLabel": "Mục 4 · Phân biệt nghĩa thanh nhẹ",
                "playPos": {"x": round(badges15[3][0] - 4.5, 2), "y": badges15[3][1]},
                "infoPos": {"x": 92.8, "y": badges15[3][1]},
                "trackMatch": "听读练",
                "startSec": slices["hsk1-l4-p15-m4"][0],
                "endSec": slices["hsk1-l4-p15-m4"][1],
                "titleVi": "Mục 4: Phân biệt cặp từ có và không có thanh nhẹ",
                "guideVi": "Cùng một chữ Hán nhưng đọc thanh nhẹ hay đọc đủ thanh sẽ cho hai nghĩa hoàn toàn khác nhau!",
                "vietsubNotes": [
                    "(1) Sūnzǐ (Tôn Tử — danh nhân) ≠ sūnzi (cháu nội)",
                    "(2) dōngxī (hướng Đông Tây) ≠ dōngxi (đồ vật)",
                    "(4) Lǎozǐ (Lão Tử) ≠ lǎozi (bố / ta đây)",
                    "(5) dìfāng (vùng lãnh thổ) ≠ dìfang (địa điểm, chỗ)",
                ],
            },
        ],
        "questionOverlays": [],
    }

    # p.16
    _, g16 = render_page_rgb_gray(d1, 26)
    h16, v16 = detect_table_grid(g16, (11.5, 15.0), (39.0, 93.0))
    # v16 has [outer_L, num_div, A|B, B|C, outer_R] -> [10.48, 17.08, 40.92, 64.32, 87.87]
    # h16 has [ex_top, ex_bot/q1_top, q1_bot/q2_top, q2_bot/q3_top, q3_bot] -> 5 lines
    assert len(h16) == 5, f"HSK1 p16 H lines {h16}"
    v16_cols = [v for v in v16 if 10.0 <= v <= 90.0]
    assert len(v16_cols) == 5, f"HSK1 p16 V lines {v16_cols}"
    sp16 = detect_heading_speaker(g16, (50, 74), (15, 24))
    p16_q1_yc = round((h16[1] + h16[2]) * 0.5, 2)
    p16_q2_yc = round((h16[2] + h16[3]) * 0.5, 2)
    p16_q3_yc = round((h16[3] + h16[4]) * 0.5, 2)
    p16_cfg = {
        "pdfPage": 26,
        "printedPage": 16,
        "skill": "listening",
        "sectionBadge": "Trang 16 · Nghe mô phỏng Phần 1 (Câu 1–3)",
        "sectionGuideVi": "Bấm nút ▶ ngay cạnh loa 4-3 để nghe cả bài, hoặc bấm ▶ riêng bên cạnh Câu 1, 2, 3 rồi chạm trực tiếp vào bức ảnh A/B/C trên sách.",
        "sectionAudioPins": [
            {
                "id": "hsk1-l4-f2-p1",
                "label": "Nghe Phần 1",
                "align": "left",
                "pos": {"x": sp16[0], "y": sp16[1]},
                "trackMatch": "模拟测练",
                "startSec": slices["hsk1-l4-f2-p1"][0],
                "endSec": slices["hsk1-l4-f2-p1"][1],
            }
        ],
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q1",
                "playPos": {"x": round(v16_cols[0] - 3.6, 2), "y": p16_q1_yc},
                "infoPos": {"x": round(v16_cols[4] + 4.2, 2), "y": p16_q1_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v16_cols[1], h16[1], v16_cols[2], h16[2])},
                    {"key": "B", "rect": inset_cell(v16_cols[2], h16[1], v16_cols[3], h16[2])},
                    {"key": "C", "rect": inset_cell(v16_cols[3], h16[1], v16_cols[4], h16[2])},
                ],
            },
            {
                "questionId": "hsk1-l4-q2",
                "playPos": {"x": round(v16_cols[0] - 3.6, 2), "y": p16_q2_yc},
                "infoPos": {"x": round(v16_cols[4] + 4.2, 2), "y": p16_q2_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v16_cols[1], h16[2], v16_cols[2], h16[3])},
                    {"key": "B", "rect": inset_cell(v16_cols[2], h16[2], v16_cols[3], h16[3])},
                    {"key": "C", "rect": inset_cell(v16_cols[3], h16[2], v16_cols[4], h16[3])},
                ],
            },
            {
                "questionId": "hsk1-l4-q3",
                "playPos": {"x": round(v16_cols[0] - 3.6, 2), "y": p16_q3_yc},
                "infoPos": {"x": round(v16_cols[4] + 4.2, 2), "y": p16_q3_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v16_cols[1], h16[3], v16_cols[2], h16[4])},
                    {"key": "B", "rect": inset_cell(v16_cols[2], h16[3], v16_cols[3], h16[4])},
                    {"key": "C", "rect": inset_cell(v16_cols[3], h16[3], v16_cols[4], h16[4])},
                ],
            },
        ],
    }

    # p.17
    _, g17 = render_page_rgb_gray(d1, 27)
    sp17_p2 = detect_heading_speaker(g17, (35, 64), (7.5, 10.8))
    sp17_p3 = detect_heading_speaker(g17, (45, 68), (44, 52))
    q4_num = detect_left_num_center(g17, (11, 17), (35.5, 40.0))
    q5_num = detect_left_num_center(g17, (11, 17), (40.2, 44.5))
    q4_zones = detect_text_zone_row(g17, (35.2, 39.0), [(17.5, 38.0), (41.0, 62.0), (65.0, 88.0)])
    q5_zones = detect_text_zone_row(g17, (39.1, 43.2), [(17.5, 38.0), (41.0, 62.0), (65.0, 88.0)])
    p17_cfg = {
        "pdfPage": 27,
        "printedPage": 17,
        "skill": "listening",
        "sectionBadge": "Trang 17 · Nghe Phần 2 (Câu 4–5) & Ảnh Phần 3",
        "sectionGuideVi": "Bấm ▶ bên trái Câu 4, 5 để nghe câu hỏi rồi chạm chọn đáp án A/B/C ngay trên sách. Bên dưới là bộ 4 ảnh A–D cho Câu 6–8 ở trang 18.",
        "sectionAudioPins": [
            {
                "id": "hsk1-l4-f2-p2",
                "label": "Nghe Phần 2",
                "align": "left",
                "pos": {"x": sp17_p2[0], "y": sp17_p2[1]},
                "trackMatch": "模拟测练",
                "startSec": slices["hsk1-l4-f2-p2"][0],
                "endSec": slices["hsk1-l4-f2-p2"][1],
            },
            {
                "id": "hsk1-l4-f2-p3",
                "label": "Nghe Phần 3",
                "align": "left",
                "pos": {"x": sp17_p3[0], "y": sp17_p3[1]},
                "trackMatch": "模拟测练",
                "startSec": slices["hsk1-l4-f2-p3"][0],
                "endSec": slices["hsk1-l4-f2-p3"][1],
            },
        ],
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q4",
                "playPos": {"x": round(q4_num[0] - 4.2, 2), "y": q4_num[1]},
                "infoPos": {"x": 92.8, "y": q4_num[1]},
                "kind": "text_zones",
                "zones": q4_zones,
            },
            {
                "questionId": "hsk1-l4-q5",
                "playPos": {"x": round(q5_num[0] - 4.2, 2), "y": q5_num[1]},
                "infoPos": {"x": 92.8, "y": q5_num[1]},
                "kind": "text_zones",
                "zones": q5_zones,
            },
        ],
    }

    # p.18
    _, g18 = render_page_rgb_gray(d1, 28)
    sq18 = detect_hollow_squares(g18, 78, 92, 13, 36)
    assert len(sq18) == 4, f"Expected 4 squares (Ex+Q6-8) on HSK1 p18, got {len(sq18)}"
    sp18_p4 = detect_heading_speaker(g18, (45, 66), (34, 42))
    q6_n = detect_left_num_center(g18, (10, 16), (22, 26))
    q7_n = detect_left_num_center(g18, (10, 16), (26, 30))
    q8_n = detect_left_num_center(g18, (10, 16), (30, 34))
    q9_n = detect_left_num_center(g18, (11, 16), (72, 77))
    q10_n = detect_left_num_center(g18, (10, 16), (77, 83))
    q9_zones = detect_text_zone_row(g18, (71.5, 76.4), [(17.5, 40.0), (40.5, 63.0), (63.5, 88.0)])
    q10_zones = detect_text_zone_row(g18, (76.6, 81.2), [(17.5, 40.0), (40.5, 63.0), (63.5, 88.0)])
    p18_cfg = {
        "pdfPage": 28,
        "printedPage": 18,
        "skill": "listening",
        "sectionBadge": "Trang 18 · Nghe Phần 3 (Câu 6–8) & Phần 4 (Câu 9–10)",
        "sectionGuideVi": "Chạm vào ô vuông ☐ của Câu 6–8 để điền chữ cái ảnh (A/B/C/D ở trang 17), và chạm chọn A/B/C cho Câu 9–10.",
        "sectionAudioPins": [
            {
                "id": "hsk1-l4-f2-p4",
                "label": "Nghe Phần 4",
                "align": "left",
                "pos": {"x": sp18_p4[0], "y": sp18_p4[1]},
                "trackMatch": "模拟测练",
                "startSec": slices["hsk1-l4-f2-p4"][0],
                "endSec": slices["hsk1-l4-f2-p4"][1],
            }
        ],
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q6",
                "playPos": {"x": round(q6_n[0] - 4.0, 2), "y": sq18[1]["yc"]},
                "infoPos": {"x": round(sq18[1]["x"] - 4.8, 2), "y": sq18[1]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq18[1][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q7",
                "playPos": {"x": round(q7_n[0] - 4.0, 2), "y": sq18[2]["yc"]},
                "infoPos": {"x": round(sq18[2]["x"] - 4.8, 2), "y": sq18[2]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq18[2][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q8",
                "playPos": {"x": round(q8_n[0] - 4.0, 2), "y": sq18[3]["yc"]},
                "infoPos": {"x": round(sq18[3]["x"] - 4.8, 2), "y": sq18[3]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq18[3][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q9",
                "playPos": {"x": round(q9_n[0] - 4.2, 2), "y": q9_n[1]},
                "infoPos": {"x": 92.8, "y": q9_n[1]},
                "kind": "text_zones",
                "zones": q9_zones,
            },
            {
                "questionId": "hsk1-l4-q10",
                "playPos": {"x": round(q10_n[0] - 4.2, 2), "y": q10_n[1]},
                "infoPos": {"x": 92.8, "y": q10_n[1]},
                "kind": "text_zones",
                "zones": q10_zones,
            },
        ],
    }

    # p.19
    _, g19 = render_page_rgb_gray(d1, 29)
    sq19 = detect_hollow_squares(g19, 80, 94, 46, 75)
    assert len(sq19) == 4, f"Expected 4 squares (Ex+Q11-13) on HSK1 p19, got {len(sq19)}"
    p19_cfg = {
        "pdfPage": 29,
        "printedPage": 19,
        "skill": "reading",
        "sectionBadge": "Trang 19 · Đọc hiểu Phần 1 (Câu 11–13)",
        "sectionGuideVi": "Đọc từng câu 11–13 rồi chạm thẳng vào ô vuông ☐ bên phải để ghép với tranh A, B, C hoặc D. Bấm 💬 để xem Vietsub & gợi ý.",
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q11",
                "infoPos": {"x": round(sq19[1]["x"] - 4.8, 2), "y": sq19[1]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq19[1][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q12",
                "infoPos": {"x": round(sq19[2]["x"] - 4.8, 2), "y": sq19[2]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq19[2][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q13",
                "infoPos": {"x": round(sq19[3]["x"] - 4.8, 2), "y": sq19[3]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq19[3][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
        ],
    }

    # p.20
    _, g20 = render_page_rgb_gray(d1, 30)
    sq20 = detect_hollow_squares(g20, 78, 92, 28, 58)
    assert len(sq20) == 4, f"Expected 4 squares (Ex+Q14-16) on HSK1 p20, got {len(sq20)}"
    q17_b = detect_parens_blank(g20, (24, 52), (82, 88))
    p20_cfg = {
        "pdfPage": 30,
        "printedPage": 20,
        "skill": "reading",
        "sectionBadge": "Trang 20 · Đọc Phần 2 (Câu 14–16) & Phần 3 (Câu 17)",
        "sectionGuideVi": 'Câu 14–16: chạm vào ô ☐ chọn câu trả lời A–D tương ứng. Câu 17: chạm vào dấu ngoặc ( ) để điền từ A, B hoặc C.',
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q14",
                "infoPos": {"x": round(sq20[1]["x"] - 4.8, 2), "y": sq20[1]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq20[1][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q15",
                "infoPos": {"x": round(sq20[2]["x"] - 4.8, 2), "y": sq20[2]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq20[2][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q16",
                "infoPos": {"x": round(sq20[3]["x"] - 4.8, 2), "y": sq20[3]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq20[3][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk1-l4-q17",
                "infoPos": {"x": 91.5, "y": q17_b["yc"]},
                "kind": "blank_pick",
                "boxRect": {k: q17_b[k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C"],
            },
        ],
    }

    # p.21
    _, g21 = render_page_rgb_gray(d1, 31)
    q18_b = detect_parens_blank(g21, (36, 62), (11, 17))
    q19_n = detect_left_num_center(g21, (12, 20), (54, 59))
    q20_n = detect_left_num_center(g21, (12, 20), (68, 74))
    q19_zones = detect_text_zone_row(g21, (61.3, 65.8), [(20.0, 42.0), (43.0, 64.0), (66.0, 88.0)])
    q20_zones = detect_text_zone_row(g21, (76.3, 80.5), [(20.0, 42.0), (43.0, 64.0), (66.0, 88.0)])
    p21_cfg = {
        "pdfPage": 31,
        "printedPage": 21,
        "skill": "reading",
        "sectionBadge": "Trang 21 · Đọc Phần 3 (Câu 18) & Phần 4 (Câu 19–20)",
        "sectionGuideVi": 'Hoàn thành nốt Câu 18 và đọc kỹ Câu 19–20 rồi chọn đáp án A/B/C. Sau đó bấm "Kiểm tra & Nộp bài" ở cuối trang.',
        "questionOverlays": [
            {
                "questionId": "hsk1-l4-q18",
                "infoPos": {"x": 91.5, "y": q18_b["yc"]},
                "kind": "blank_pick",
                "boxRect": {k: q18_b[k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C"],
            },
            {
                "questionId": "hsk1-l4-q19",
                "infoPos": {"x": 92.2, "y": q19_n[1]},
                "kind": "text_zones",
                "zones": q19_zones,
            },
            {
                "questionId": "hsk1-l4-q20",
                "infoPos": {"x": 92.2, "y": q20_n[1]},
                "kind": "text_zones",
                "zones": q20_zones,
            },
        ],
    }

    # ---- HSK 2 BÀI 1 (8 pages: tr.03..10 -> pdf 13..20) ----
    # p.03
    _, g2_03 = render_page_rgb_gray(d2, 13)
    h203, v203 = detect_table_grid(g2_03, (14.5, 19.0), (45.0, 95.0))
    assert len(h203) == 4, f"HSK2 p03 H lines {h203}"
    v203_cols = [v for v in v203 if 12.0 <= v <= 93.0]
    assert len(v203_cols) == 5, f"HSK2 p03 V lines {v203_cols}"
    sp2_03 = detect_heading_speaker(g2_03, (45, 74), (18.5, 22.0))
    p203_q1_yc = round((h203[1] + h203[2]) * 0.5, 2)
    p203_q2_yc = round((h203[2] + h203[3]) * 0.5, 2)
    h2_p03_cfg = {
        "pdfPage": 13,
        "printedPage": 3,
        "skill": "listening",
        "sectionBadge": "Trang 03 · Nghe Phần 1 (Câu 1–2)",
        "sectionGuideVi": "Bấm ▶ ngay trên loa Phần nghe để phát từ đầu hoặc bấm ▶ bên trái từng câu để nghe đúng câu đó rồi chạm vào ảnh A/B/C.",
        "sectionAudioPins": [
            {
                "id": "hsk2-l1-f1-top",
                "label": "Nghe Bài 1",
                "align": "left",
                "pos": {"x": sp2_03[0], "y": sp2_03[1]},
                "trackMatch": "第01课",
                "startSec": slices["hsk2-l1-f1-p1"][0],
                "endSec": slices["hsk2-l1-f1-p1"][1],
            }
        ],
        "questionOverlays": [
            {
                "questionId": "hsk2-l1-q1",
                "playPos": {"x": round(v203_cols[0] - 4.0, 2), "y": p203_q1_yc},
                "infoPos": {"x": round(v203_cols[4] + 3.8, 2), "y": p203_q1_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v203_cols[1], h203[1], v203_cols[2], h203[2])},
                    {"key": "B", "rect": inset_cell(v203_cols[2], h203[1], v203_cols[3], h203[2])},
                    {"key": "C", "rect": inset_cell(v203_cols[3], h203[1], v203_cols[4], h203[2])},
                ],
            },
            {
                "questionId": "hsk2-l1-q2",
                "playPos": {"x": round(v203_cols[0] - 4.0, 2), "y": p203_q2_yc},
                "infoPos": {"x": round(v203_cols[4] + 3.8, 2), "y": p203_q2_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v203_cols[1], h203[2], v203_cols[2], h203[3])},
                    {"key": "B", "rect": inset_cell(v203_cols[2], h203[2], v203_cols[3], h203[3])},
                    {"key": "C", "rect": inset_cell(v203_cols[3], h203[2], v203_cols[4], h203[3])},
                ],
            },
        ],
    }

    # p.04
    _, g2_04 = render_page_rgb_gray(d2, 14)
    h204, v204 = detect_table_grid(g2_04, (8.5, 13.5), (6.0, 26.0))
    assert len(h204) == 2, f"HSK2 p04 H lines {h204}"
    v204_cols = [v for v in v204 if 6.5 <= v <= 89.0]
    assert len(v204_cols) == 5, f"HSK2 p04 V lines {v204_cols}"
    sq204 = detect_hollow_squares(g2_04, 78, 90, 76, 91)
    assert len(sq204) == 3, f"Expected 3 squares (Q4-6) on HSK2 p04, got {len(sq204)}"
    sp2_04 = detect_heading_speaker(g2_04, (42, 66), (25, 34))
    p204_q3_yc = round((h204[0] + h204[1]) * 0.5, 2)
    q4_n = detect_left_num_center(g2_04, (6, 12), (78.5, 82.5))
    q5_n = detect_left_num_center(g2_04, (6, 12), (82.5, 86.5))
    q6_n = detect_left_num_center(g2_04, (6, 12), (86.5, 90.5))
    h2_p04_cfg = {
        "pdfPage": 14,
        "printedPage": 4,
        "skill": "listening",
        "sectionBadge": "Trang 04 · Nghe Câu 3 & Phần 2 (Câu 4–6)",
        "sectionGuideVi": "Nghe Câu 3 chọn ảnh A/B/C ở trên; sau đó bấm ▶ bên trái Câu 4–6, nghe đối thoại và chạm vào ô vuông ☐ để chọn tranh A–D.",
        "sectionAudioPins": [
            {
                "id": "hsk2-l1-p2",
                "label": "Nghe Phần 2",
                "align": "left",
                "pos": {"x": round(sp2_04[0] + 0.8, 2), "y": sp2_04[1]},
                "trackMatch": "第01课",
                "startSec": slices["hsk2-l1-p2"][0],
                "endSec": slices["hsk2-l1-p2"][1],
            }
        ],
        "questionOverlays": [
            {
                "questionId": "hsk2-l1-q3",
                "playPos": {"x": round(v204_cols[0] - 3.6, 2), "y": p204_q3_yc},
                "infoPos": {"x": round(v204_cols[4] + 4.4, 2), "y": p204_q3_yc},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v204_cols[1], h204[0], v204_cols[2], h204[1])},
                    {"key": "B", "rect": inset_cell(v204_cols[2], h204[0], v204_cols[3], h204[1])},
                    {"key": "C", "rect": inset_cell(v204_cols[3], h204[0], v204_cols[4], h204[1])},
                ],
            },
            {
                "questionId": "hsk2-l1-q4",
                "playPos": {"x": round(q4_n[0] - 3.5, 2), "y": sq204[0]["yc"]},
                "infoPos": {"x": round(sq204[0]["x"] - 4.8, 2), "y": sq204[0]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq204[0][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk2-l1-q5",
                "playPos": {"x": round(q5_n[0] - 3.5, 2), "y": sq204[1]["yc"]},
                "infoPos": {"x": round(sq204[1]["x"] - 4.8, 2), "y": sq204[1]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq204[1][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
            {
                "questionId": "hsk2-l1-q6",
                "playPos": {"x": round(q6_n[0] - 3.5, 2), "y": sq204[2]["yc"]},
                "infoPos": {"x": round(sq204[2]["x"] - 4.8, 2), "y": sq204[2]["yc"]},
                "kind": "square_box",
                "boxRect": {k: sq204[2][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            },
        ],
    }

    # p.05
    _, g2_05 = render_page_rgb_gray(d2, 15)
    sp2_05 = detect_heading_speaker(g2_05, (38, 65), (7.5, 11.2))
    q7_n = detect_left_num_center(g2_05, (12, 19), (47, 52))
    q8_n = detect_left_num_center(g2_05, (12, 19), (52, 57))
    q9_n = detect_left_num_center(g2_05, (12, 19), (57, 62))
    q10_n = detect_left_num_center(g2_05, (11, 19), (62, 67))
    q7_zones = detect_text_zone_row(g2_05, (46.5, 51.3), [(22, 43), (45, 67), (68, 90)])
    q8_zones = detect_text_zone_row(g2_05, (51.5, 56.3), [(22, 43), (45, 67), (68, 90)])
    q9_zones = detect_text_zone_row(g2_05, (56.6, 61.5), [(22, 43), (45, 67), (68, 90)])
    q10_zones = detect_text_zone_row(g2_05, (61.7, 66.1), [(22, 43), (45, 67), (68, 90)])
    h2_p05_cfg = {
        "pdfPage": 15,
        "printedPage": 5,
        "skill": "listening",
        "sectionBadge": "Trang 05 · Nghe Phần 3 (Câu 7–10)",
        "sectionGuideVi": "Bấm ▶ cạnh từng câu 7–10 để nghe hội thoại 2 lượt rồi chạm trực tiếp vào đáp án A, B hoặc C in trên trang.",
        "sectionAudioPins": [
            {
                "id": "hsk2-l1-p3",
                "label": "Nghe Phần 3",
                "align": "left",
                "pos": {"x": sp2_05[0], "y": sp2_05[1]},
                "trackMatch": "第01课",
                "startSec": slices["hsk2-l1-p3"][0],
                "endSec": slices["hsk2-l1-p3"][1],
            }
        ],
        "questionOverlays": [
            {"questionId": "hsk2-l1-q7", "playPos": {"x": round(q7_n[0] - 4.2, 2), "y": q7_n[1]}, "infoPos": {"x": 92.8, "y": q7_n[1]}, "kind": "text_zones", "zones": q7_zones},
            {"questionId": "hsk2-l1-q8", "playPos": {"x": round(q8_n[0] - 4.2, 2), "y": q8_n[1]}, "infoPos": {"x": 92.8, "y": q8_n[1]}, "kind": "text_zones", "zones": q8_zones},
            {"questionId": "hsk2-l1-q9", "playPos": {"x": round(q9_n[0] - 4.2, 2), "y": q9_n[1]}, "infoPos": {"x": 92.8, "y": q9_n[1]}, "kind": "text_zones", "zones": q9_zones},
            {"questionId": "hsk2-l1-q10", "playPos": {"x": round(q10_n[0] - 4.2, 2), "y": q10_n[1]}, "infoPos": {"x": 92.8, "y": q10_n[1]}, "kind": "text_zones", "zones": q10_zones},
        ],
    }

    # p.06
    _, g2_06 = render_page_rgb_gray(d2, 16)
    sq206 = detect_hollow_squares(g2_06, 78, 92, 56, 75)
    assert len(sq206) == 3, f"Expected 3 squares (Q11-13) on HSK2 p06, got {len(sq206)}"
    h2_p06_cfg = {
        "pdfPage": 16,
        "printedPage": 6,
        "skill": "reading",
        "sectionBadge": "Trang 06 · Đọc Phần 1 (Câu 11–13)",
        "sectionGuideVi": "Đọc từng câu 11–13 và chạm vào ô vuông ☐ để ghép với ảnh A–D. Bấm 💬 ở cạnh mỗi câu nếu cần xem Vietsub nhanh.",
        "questionOverlays": [
            {"questionId": "hsk2-l1-q11", "infoPos": {"x": round(sq206[0]["x"] - 4.8, 2), "y": sq206[0]["yc"]}, "kind": "square_box", "boxRect": {k: sq206[0][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q12", "infoPos": {"x": round(sq206[1]["x"] - 4.8, 2), "y": sq206[1]["yc"]}, "kind": "square_box", "boxRect": {k: sq206[1][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q13", "infoPos": {"x": round(sq206[2]["x"] - 4.8, 2), "y": sq206[2]["yc"]}, "kind": "square_box", "boxRect": {k: sq206[2][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
        ],
    }

    # p.07
    _, g2_07 = render_page_rgb_gray(d2, 17)
    b14 = detect_parens_blank(g2_07, (25, 50), (34, 39))
    b15 = detect_parens_blank(g2_07, (32, 56), (39, 44.5))
    b16 = detect_parens_blank(g2_07, (46, 68), (44.5, 50))
    b17 = detect_parens_blank(g2_07, (16, 42), (53, 59.5))
    h2_p07_cfg = {
        "pdfPage": 17,
        "printedPage": 7,
        "skill": "reading",
        "sectionBadge": "Trang 07 · Đọc Phần 2 (Câu 14–17)",
        "sectionGuideVi": "Chạm thẳng vào dấu ngoặc ( ) trên từng câu 14–17 để chọn từ A (次), B (懂), C (给) hoặc D (不好意思).",
        "questionOverlays": [
            {"questionId": "hsk2-l1-q14", "infoPos": {"x": 91.5, "y": b14["yc"]}, "kind": "blank_pick", "boxRect": {k: b14[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q15", "infoPos": {"x": 91.5, "y": b15["yc"]}, "kind": "blank_pick", "boxRect": {k: b15[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q16", "infoPos": {"x": 91.5, "y": b16["yc"]}, "kind": "blank_pick", "boxRect": {k: b16[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q17", "infoPos": {"x": 91.5, "y": b17["yc"]}, "kind": "blank_pick", "boxRect": {k: b17[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
        ],
    }

    # p.08
    _, g2_08 = render_page_rgb_gray(d2, 18)
    sq208 = detect_hollow_squares(g2_08, 78, 92, 46, 78)
    assert len(sq208) == 5, f"Expected 5 squares (Ex+Q18-21) on HSK2 p08, got {len(sq208)}"
    h2_p08_cfg = {
        "pdfPage": 18,
        "printedPage": 8,
        "skill": "reading",
        "sectionBadge": "Trang 08 · Đọc Phần 3 (Câu 18–21)",
        "sectionGuideVi": "Đọc các câu đáp A–D bên trên rồi chạm vào ô vuông ☐ bên cạnh câu hỏi 18–21 để ghép cặp hỏi–đáp.",
        "questionOverlays": [
            {"questionId": "hsk2-l1-q18", "infoPos": {"x": round(sq208[1]["x"] - 4.8, 2), "y": sq208[1]["yc"]}, "kind": "square_box", "boxRect": {k: sq208[1][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q19", "infoPos": {"x": round(sq208[2]["x"] - 4.8, 2), "y": sq208[2]["yc"]}, "kind": "square_box", "boxRect": {k: sq208[2][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q20", "infoPos": {"x": round(sq208[3]["x"] - 4.8, 2), "y": sq208[3]["yc"]}, "kind": "square_box", "boxRect": {k: sq208[3][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q21", "infoPos": {"x": round(sq208[4]["x"] - 4.8, 2), "y": sq208[4]["yc"]}, "kind": "square_box", "boxRect": {k: sq208[4][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
        ],
    }

    # p.09
    _, g2_09 = render_page_rgb_gray(d2, 19)
    q22_n = detect_left_num_center(g2_09, (11, 17), (39.5, 43.5))
    q23_n = detect_left_num_center(g2_09, (11, 17), (56.5, 61.0))
    q24_n = detect_left_num_center(g2_09, (11, 17), (74.0, 78.5))
    q22_zones = detect_text_zone_row(g2_09, (50.6, 54.8), [(16, 39), (40.5, 64.0), (64.2, 89.5)])
    q23_zones = detect_text_zone_row(g2_09, (68.0, 72.2), [(16, 39), (40.5, 64.0), (64.2, 89.5)])
    q24_zones = detect_text_zone_row(g2_09, (85.4, 89.6), [(16, 39), (40.5, 64.0), (64.2, 89.5)])
    h2_p09_cfg = {
        "pdfPage": 19,
        "printedPage": 9,
        "skill": "reading",
        "sectionBadge": "Trang 09 · Đọc hiểu đoạn ngắn (Câu 22–24)",
        "sectionGuideVi": "Đọc đoạn văn ngắn và câu hỏi ★ rồi chạm chọn trực tiếp đáp án A, B hoặc C in trên trang.",
        "questionOverlays": [
            {"questionId": "hsk2-l1-q22", "infoPos": {"x": 92.2, "y": round(q22_zones[0]["rect"]["y"] + q22_zones[0]["rect"]["h"] * 0.5, 2)}, "kind": "text_zones", "zones": q22_zones},
            {"questionId": "hsk2-l1-q23", "infoPos": {"x": 92.2, "y": round(q23_zones[0]["rect"]["y"] + q23_zones[0]["rect"]["h"] * 0.5, 2)}, "kind": "text_zones", "zones": q23_zones},
            {"questionId": "hsk2-l1-q24", "infoPos": {"x": 92.2, "y": round(q24_zones[0]["rect"]["y"] + q24_zones[0]["rect"]["h"] * 0.5, 2)}, "kind": "text_zones", "zones": q24_zones},
        ],
    }

    # p.10
    _, g2_10 = render_page_rgb_gray(d2, 20)
    sq210 = detect_hollow_squares(g2_10, 80, 92, 36, 59)
    assert len(sq210) == 3, f"Expected 3 squares (Q25-27) on HSK2 p10, got {len(sq210)}"
    b28 = detect_parens_blank(g2_10, (14, 34), (79.5, 84.5))
    b29 = detect_parens_blank(g2_10, (20, 42), (84.5, 89.5))
    b30 = detect_parens_blank(g2_10, (28, 52), (89.5, 94.0))
    h2_p10_cfg = {
        "pdfPage": 20,
        "printedPage": 10,
        "skill": "writing",
        "sectionBadge": "Trang 10 · Phần Viết (Câu 25–30)",
        "sectionGuideVi": "Câu 25–27: chạm ô vuông ☐ ghép bộ thủ (A 冫 / B 纟 / C 忄). Câu 28–30: bấm trực tiếp vào khoảng trống ( ) trên sách để gõ chữ Hán theo Pinyin.",
        "questionOverlays": [
            {"questionId": "hsk2-l1-q25", "infoPos": {"x": round(sq210[0]["x"] - 4.8, 2), "y": sq210[0]["yc"]}, "kind": "square_box", "boxRect": {k: sq210[0][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q26", "infoPos": {"x": round(sq210[1]["x"] - 4.8, 2), "y": sq210[1]["yc"]}, "kind": "square_box", "boxRect": {k: sq210[1][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q27", "infoPos": {"x": round(sq210[2]["x"] - 4.8, 2), "y": sq210[2]["yc"]}, "kind": "square_box", "boxRect": {k: sq210[2][k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C", "D"]},
            {"questionId": "hsk2-l1-q28", "infoPos": {"x": 91.5, "y": b28["yc"]}, "kind": "blank_input", "boxRect": {k: b28[k] for k in ("x", "y", "w", "h")}},
            {"questionId": "hsk2-l1-q29", "infoPos": {"x": 91.5, "y": b29["yc"]}, "kind": "blank_input", "boxRect": {k: b29[k] for k in ("x", "y", "w", "h")}},
            {"questionId": "hsk2-l1-q30", "infoPos": {"x": 91.5, "y": b30["yc"]}, "kind": "blank_input", "boxRect": {k: b30[k] for k in ("x", "y", "w", "h")}},
        ],
    }

    hsk1_pages = [p15_cfg, p16_cfg, p17_cfg, p18_cfg, p19_cfg, p20_cfg, p21_cfg]
    hsk2_pages = [h2_p03_cfg, h2_p04_cfg, h2_p05_cfg, h2_p06_cfg, h2_p07_cfg, h2_p08_cfg, h2_p09_cfg, h2_p10_cfg]

    payload = {
        "hsk1": {
            "key": "6adadba969897b0002482ca5:4",
            "courseId": "6adadba969897b0002482ca5",
            "lessonNum": 4,
            "titleVi": "Bài 4: 我有两个孩子 — Sách bài tập trang 15–21",
            "pages": hsk1_pages,
        },
        "hsk2": {
            "key": "6af2d9719a8b000002ad4bc0:1",
            "courseId": "6af2d9719a8b000002ad4bc0",
            "lessonNum": 1,
            "titleVi": "Bài 1: 她请我们吃了北京烤鸭 — Sách bài tập trang 03–10",
            "pages": hsk2_pages,
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # Render annotated proofs for ALL 15 pages + zoom crops of all 22 squares & 9 blanks
    proof_imgs = []
    zoom_crops = []

    all_cfgs = [("hsk1", d1, p) for p in hsk1_pages] + [("hsk2", d2, p) for p in hsk2_pages]
    for book, doc, pcfg in all_cfgs:
        rgb, _ = render_page_rgb_gray(doc, pcfg["pdfPage"])
        im = Image.fromarray(rgb)
        H, W = im.height, im.width
        draw = ImageDraw.Draw(im)

        # Draw section audio pins (left aligned pill marker)
        for sp in pcfg.get("sectionAudioPins", []):
            x = sp["pos"]["x"] / 100.0 * W
            y = sp["pos"]["y"] / 100.0 * H
            draw.rectangle([x, y - 14, x + 135, y + 14], outline=(185, 28, 28), width=3)
            draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(185, 28, 28))

        # Practice pins
        for pp in pcfg.get("practicePins", []):
            px, py = pp["playPos"]["x"] / 100.0 * W, pp["playPos"]["y"] / 100.0 * H
            ix, iy = pp["infoPos"]["x"] / 100.0 * W, pp["infoPos"]["y"] / 100.0 * H
            draw.ellipse([px - 14, py - 14, px + 14, py + 14], outline=(185, 28, 28), width=3)
            draw.ellipse([ix - 14, iy - 14, ix + 14, iy + 14], outline=(217, 119, 6), width=3)

        # Question overlays
        for qov in pcfg.get("questionOverlays", []):
            if "playPos" in qov:
                px, py = qov["playPos"]["x"] / 100.0 * W, qov["playPos"]["y"] / 100.0 * H
                draw.ellipse([px - 14, py - 14, px + 14, py + 14], outline=(185, 28, 28), width=3)
            ix, iy = qov["infoPos"]["x"] / 100.0 * W, qov["infoPos"]["y"] / 100.0 * H
            draw.ellipse([ix - 14, iy - 14, ix + 14, iy + 14], outline=(217, 119, 6), width=3)

            for z in qov.get("zones", []):
                r = z["rect"]
                x0, y0 = r["x"] / 100.0 * W, r["y"] / 100.0 * H
                x1, y1 = (r["x"] + r["w"]) / 100.0 * W, (r["y"] + r["h"]) / 100.0 * H
                draw.rectangle([x0, y0, x1, y1], outline=(22, 163, 74), width=3)

            if "boxRect" in qov:
                br = qov["boxRect"]
                x0, y0 = br["x"] / 100.0 * W, br["y"] / 100.0 * H
                x1, y1 = (br["x"] + br["w"]) / 100.0 * W, (br["y"] + br["h"]) / 100.0 * H
                color = (37, 99, 235) if qov["kind"] in ("blank_pick", "blank_input") else (220, 38, 38)
                draw.rectangle([x0, y0, x1, y1], outline=color, width=2)

                # Save zoomed 3x crop
                cx0 = max(0, int(x0 - 45))
                cy0 = max(0, int(y0 - 25))
                cx1 = min(W, int(x1 + 45))
                cy1 = min(H, int(y1 + 25))
                crop = im.crop((cx0, cy0, cx1, cy1)).resize((240, 120), Image.NEAREST)
                cd = ImageDraw.Draw(crop)
                cd.text((4, 3), f"{qov['questionId']}", fill=(0, 0, 0))
                zoom_crops.append(crop)

        out_p = os.path.join(PROOF_DIR, f"{book}_p{pcfg['printedPage']:02d}.png")
        im.save(out_p)
        proof_imgs.append((book, pcfg["printedPage"], im))

    # Build 4 composite 2x2 verification sheets
    sheets = [
        ("sheet_1_hsk1_15_18.png", proof_imgs[0:4]),
        ("sheet_2_hsk1_19_21.png", proof_imgs[4:7]),
        ("sheet_3_hsk2_03_06.png", proof_imgs[7:11]),
        ("sheet_4_hsk2_07_10.png", proof_imgs[11:15]),
    ]
    for sname, grp in sheets:
        cw, ch = 800, 1120
        canvas = Image.new("RGB", (cw * 2, ch * 2), (245, 245, 244))
        for idx, (book, prp, pimg) in enumerate(grp):
            r = pimg.resize((cw, ch), Image.Resampling.LANCZOS)
            ox = (idx % 2) * cw
            oy = (idx // 2) * ch
            canvas.paste(r, (ox, oy))
        canvas.save(os.path.join(PROOF_DIR, sname))

    # Build zoom grid of all squares + blanks (cols=5)
    cols = 5
    rows = (len(zoom_crops) + cols - 1) // cols
    zsheet = Image.new("RGB", (cols * 240, rows * 120), (255, 255, 255))
    for i, cimg in enumerate(zoom_crops):
        zsheet.paste(cimg, ((i % cols) * 240, (i // cols) * 120))
    zsheet.save(os.path.join(PROOF_DIR, "zoom_boxes_blanks.png"))

    print(f"[METROLOGY] Complete: {len(all_cfgs)} pages, {len(zoom_crops)} box/blank crops -> {PROOF_DIR}")


if __name__ == "__main__":
    main()
