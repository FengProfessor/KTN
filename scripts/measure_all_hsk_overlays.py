import json
import os
import fitz
import cv2
import numpy as np
from PIL import Image, ImageDraw

HSK1_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk1\docs\HSK1_SBT.pdf"
HSK2_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk2\docs\HSK2_SBT.pdf"

SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"
AUDIO_REPORT = os.path.join(SCRATCH_DIR, "audio_audit_all_report.json")
OUT_JSON = os.path.join(SCRATCH_DIR, "measured_overlays_all.json")
PROOF_DIR = os.path.join(SCRATCH_DIR, "overlay_proofs_all")
PACKETS_DIR = os.path.join(SCRATCH_DIR, "lesson_packets")

os.makedirs(PROOF_DIR, exist_ok=True)
os.makedirs(PACKETS_DIR, exist_ok=True)


def h1_pdf(pr: int) -> int:
    return pr + (12 if pr >= 62 else 10)


def h2_pdf(pr: int) -> int:
    return pr + 10


def pct_x(px: float, w: int) -> float:
    return round(float(px) / w * 100.0, 2)


def pct_y(py: float, h: int) -> float:
    return round(float(py) / h * 100.0, 2)


def render_page(doc, pdf_page: int):
    pg = doc[pdf_page - 1]
    pix = pg.get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def detect_hollow_squares(gray, x_min_p=76.0, x_max_p=94.0, y_min_p=8.0, y_max_p=92.0):
    H, W = gray.shape
    ink = (gray < 215).astype(np.uint8) * 255
    contours, _ = cv2.findContours(ink, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp = x / W * 100.0, y / H * 100.0
        if not (x_min_p <= xp <= x_max_p and y_min_p <= yp <= y_max_p):
            continue
        if 22 <= w <= 54 and 22 <= h <= 54 and 0.80 <= w / h <= 1.25:
            inner = gray[y + 5 : y + h - 5, x + 5 : x + w - 5]
            if inner.size > 0 and np.mean(inner > 210) > 0.72:
                boxes.append({
                    "x": pct_x(x, W),
                    "y": pct_y(y, H),
                    "w": pct_x(w, W),
                    "h": pct_y(h, H),
                    "yc": pct_y(y + h * 0.5, H),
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
    # Pass 1: find top & bottom full-width thin horizontal borders across table middle [24%, 76%]
    x0, x1 = int(0.24 * W), int(0.76 * W)
    roi = gray[y0:y1, x0:x1]
    bv = cv2.GaussianBlur(roi, (1, 15), 0)
    thin_h = ((bv.astype(int) - roi.astype(int)) > 14).astype(np.uint8)
    h_dil = cv2.dilate(thin_h, np.ones((7, 1), np.uint8))
    h_rough = np.where(np.mean(h_dil, axis=1) > 0.85)[0] + y0
    hc_rough = []
    for y in h_rough:
        if not hc_rough or y - hc_rough[-1][-1] > 10:
            hc_rough.append([y])
        else:
            hc_rough[-1].append(y)
    if len(hc_rough) < 2:
        raise RuntimeError(f"Table rough bounds not found in y={y_range_p}")
    ty0 = int(np.mean(hc_rough[0]))
    ty1 = int(np.mean(hc_rough[-1]))

    # Pass 2: find exact vertical column dividers v0..v4 across [ty0, ty1]
    blur_h = cv2.GaussianBlur(gray[ty0:ty1, :], (15, 1), 0)
    thin_v = ((blur_h.astype(int) - gray[ty0:ty1, :].astype(int)) > 14).astype(np.uint8)
    v_dil = cv2.dilate(thin_v, np.ones((1, 11), np.uint8))
    v_hits = np.where(np.mean(v_dil, axis=0) > 0.70)[0]
    v_clust = []
    for x in v_hits:
        if not v_clust or x - v_clust[-1][-1] > 14:
            v_clust.append([x])
        else:
            v_clust[-1].append(x)
    v_lines = [round(float(np.mean(c)) / W * 100.0, 2) for c in v_clust if 5.0 < (np.mean(c) / W * 100.0) < 95.0]
    if len(v_lines) < 2:
        raise RuntimeError(f"Table v_lines not found: {v_lines}")

    # Pass 3: scan inside measured col0 [v0+0.6%, v1-0.6%] where only row borders exist (immune to photos)
    c0a = int((v_lines[0] + 0.6) / 100 * W)
    c0b = int((v_lines[1] - 0.6) / 100 * W)
    strip = gray[y0:y1, c0a:c0b] < 226
    hits = np.where(np.mean(strip, axis=1) > 0.80)[0] + y0
    h_clust = []
    for y in hits:
        if not h_clust or y - h_clust[-1][-1] > 10:
            h_clust.append([y])
        else:
            h_clust[-1].append(y)
    h_lines = [round(float(np.mean(c)) / H * 100.0, 2) for c in h_clust]
    return h_lines, v_lines


def detect_parens_blank(gray, xr_p, yr_p):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    roi = (gray[y0:y1, x0:x1] < 200).astype(np.uint8)
    nl, _, stats, _ = cv2.connectedComponentsWithStats(roi)
    parens = []
    for k in range(1, nl):
        cx, cy, cw, ch, _ = stats[k]
        if 3 <= cw <= 14 and 14 <= ch <= 34:
            parens.append((cx + x0, cy + y0, cw, ch))
    parens.sort(key=lambda p: p[0])
    cands = []
    for i in range(len(parens)):
        ax, ay, aw, ah = parens[i]
        for j in range(i + 1, len(parens)):
            bx, by, bw, bh = parens[j]
            gap_px = bx - (ax + aw)
            if 44 <= gap_px <= 102 and abs(ay - by) <= 6:
                mid = roi[(min(ay, by) - y0) + 2 : (max(ay + ah, by + bh) - y0) - 2, (ax + aw - x0) + 2 : (bx - x0) - 2]
                if mid.size > 0 and np.mean(mid == 0) > 0.94:
                    pad_x, pad_y = 2, 2
                    bx_in = ax + aw + pad_x
                    bw_in = max(16, gap_px - 2 * pad_x)
                    by_in = min(ay, by) - pad_y
                    bh_in = max(ah, bh) + 2 * pad_y
                    cands.append((pct_x(bx_in, W), pct_y(by_in, H), pct_x(bw_in, W), pct_y(bh_in, H), pct_y(by_in + bh_in * 0.5, H), gap_px))
    if not cands:
        raise RuntimeError(f"Parens blank not found in x={xr_p} y={yr_p}")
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
        return round(xr_p[0] + 10.0, 2), round((yr_p[0] + yr_p[1]) * 0.5, 2)
    band = dark[rows[0] : rows[-1] + 1]
    cols = np.where(band.sum(axis=0) >= 2)[0]
    yc = pct_y(np.mean(rows) + y0, H)
    xmax = pct_x(cols[-1] + x0, W)
    return round(xmax + 1.2, 2), yc


def detect_left_numbers_in_band(gray, xr_p, yr_p, min_gap_y=2.2):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    roi = (gray[y0:y1, x0:x1] < 195).astype(np.uint8)
    dil = cv2.dilate(roi, np.ones((2, 12), np.uint8))
    nl, _, stats, _ = cv2.connectedComponentsWithStats(dil)
    hits = []
    for k in range(1, nl):
        cx, cy, cw, ch, _ = stats[k]
        if 12 <= ch <= 34 and 10 <= cw <= 65:
            hits.append((pct_x(cx + x0, W), pct_y(cy + ch * 0.5 + y0, H)))
    hits.sort(key=lambda t: t[1])
    dedup = []
    for h in hits:
        if not dedup or abs(h[1] - dedup[-1][1]) >= min_gap_y:
            dedup.append(h)
    return dedup


def detect_left_qnums_cluster(gray, xr_p, yr_p, min_gap_y=2.5, min_count=2):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    roi = (gray[y0:y1, x0:x1] < 212).astype(np.uint8)
    dil = cv2.dilate(roi, np.ones((2, 10), np.uint8))
    nl, _, stats, _ = cv2.connectedComponentsWithStats(dil)
    hits = []
    for k in range(1, nl):
        cx, cy, cw, ch, _ = stats[k]
        if 12 <= ch <= 34 and 10 <= cw <= 62:
            hits.append((pct_x(cx + x0, W), pct_y(cy + ch * 0.5 + y0, H)))
    if not hits:
        return []
    hits.sort(key=lambda t: t[0])
    for anchor_x, _ in hits:
        cl = [h for h in hits if abs(h[0] - anchor_x) <= 2.6]
        cl.sort(key=lambda t: t[1])
        dd = []
        for h in cl:
            if not dd or abs(h[1] - dd[-1][1]) >= min_gap_y:
                dd.append(h)
        if len(dd) >= min_count:
            return dd
    hits.sort(key=lambda t: t[1])
    dd = []
    for h in hits:
        if not dd or abs(h[1] - dd[-1][1]) >= min_gap_y:
            dd.append(h)
    return dd


def detect_all_parens_blanks(gray, xr_p, yr_p):
    found = []
    y_start, y_end = yr_p
    y = y_start
    while y < y_end - 2.0:
        try:
            b = detect_parens_blank(gray, xr_p, (y, min(y_end, y + 7.5)))
            found.append(b)
        except RuntimeError:
            pass
        y += 3.5
    found.sort(key=lambda x: x["y"])
    dedup = []
    for b in found:
        if not dedup or abs(b["y"] - dedup[-1]["y"]) > 2.5:
            dedup.append(b)
    return dedup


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
            raise RuntimeError(f"Empty option {key} in y={y_band_p} x=({x0p},{x1p})")
        bx0 = max(0, int(rx[0]) + x0 - 6)
        bx1 = min(W, int(rx[-1]) + x0 + 7)
        by0 = max(0, int(ry[0]) + y0 - 4)
        by1 = min(H, int(ry[-1]) + y0 + 5)
        raw_boxes.append((key, bx0, by0, bx1, by1))
    row_y0 = min(b[2] for b in raw_boxes)
    row_y1 = max(b[4] for b in raw_boxes)
    return [
        {
            "key": key,
            "rect": {
                "x": pct_x(bx0, W),
                "y": pct_y(row_y0, H),
                "w": pct_x(bx1 - bx0, W),
                "h": pct_y(row_y1 - row_y0, H),
            },
        }
        for key, bx0, _, bx1, _ in raw_boxes
    ]


def find_ink_bands(gray, xr_p, yr_p, min_px=4):
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100 * W), int(xr_p[1] / 100 * W)
    y0, y1 = int(yr_p[0] / 100 * H), int(yr_p[1] / 100 * H)
    prof = (gray[y0:y1, x0:x1] < 190).sum(axis=1)
    bands = []
    ins = False
    st = 0
    for i, c in enumerate(prof):
        if c >= min_px and not ins:
            st = i
            ins = True
        elif c < min_px and ins:
            if i - st >= 4:
                bands.append((round((st + y0) / H * 100.0, 2), round((i + y0) / H * 100.0, 2)))
            ins = False
    if ins and len(prof) - st >= 4:
        bands.append((round((st + y0) / H * 100.0, 2), round(y1 / H * 100.0, 2)))
    # Merge sub-bands closer than 0.65% (pinyin + hanzi of same line!)
    merged = []
    for a, b in bands:
        if merged and a - merged[-1][1] < 0.75:
            merged[-1] = (merged[-1][0], b)
        else:
            merged.append((a, b))
    return merged


def detect_orange_red_badges(rgb, x_min_p=8.0, x_max_p=20.0, y_min_p=8.0, y_max_p=94.0):
    H, W = rgb.shape[:2]
    r, b = rgb[:, :, 0].astype(int), rgb[:, :, 2].astype(int)
    mask = ((r - b > 35) & (r > 130)).astype(np.uint8) * 255
    nl, _, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(mask, np.ones((4, 4), np.uint8)))
    badges = []
    for k in range(1, nl):
        x, y, w, h, _ = st[k]
        xp, yp = x / W * 100.0, y / H * 100.0
        if x_min_p <= xp <= x_max_p and y_min_p <= yp <= y_max_p and 18 <= w <= 56 and 16 <= h <= 52:
            badges.append((pct_x(x, W), pct_y(y + h * 0.5, H), w, h))
    badges.sort(key=lambda t: t[1])
    return badges


def inset_cell(x0p, y0p, x1p, y1p):
    return {
        "x": round(x0p + 0.12, 2),
        "y": round(y0p + 0.08, 2),
        "w": round((x1p - x0p) - 0.24, 2),
        "h": round((y1p - y0p) - 0.16, 2),
    }


def nonwhite_ratio(rgb, x1p, y1p, x2p, y2p):
    H, W = rgb.shape[:2]
    x1 = max(0, int(W * x1p / 100.0))
    x2 = min(W, int(W * x2p / 100.0))
    y1 = max(0, int(H * y1p / 100.0))
    y2 = min(H, int(H * y2p / 100.0))
    if x2 <= x1 or y2 <= y1:
        return 0.0
    crop = rgb[y1:y2, x1:x2]
    mask = np.min(crop, axis=2) < 220
    return float(np.mean(mask)) * 100.0


def nudge_pin_to_whitespace(
    rgb,
    x,
    y,
    rx=2.4,
    ry=1.4,
    max_ink=1.0,
    dx_cands=(0.0, 1.0, 2.0, 3.0, -1.0, -2.0, -3.0, 4.0, -4.0),
    dy_cands=(0.0, 1.5, -1.5, 2.8, -2.8),
):
    """Return nearest (nx, ny) within page margins having <= max_ink nonwhite ink."""
    best = None
    for dy in dy_cands:
        cy = round(y + dy, 2)
        if not (2.5 <= cy <= 97.5):
            continue
        for dx in dx_cands:
            cx = round(x + dx, 2)
            if not (2.5 <= cx <= 96.4):
                continue
            r = nonwhite_ratio(rgb, cx - rx, cy - ry, cx + rx, cy + ry)
            if r <= max_ink:
                return cx, cy
            score = (r, abs(dy) * 2.0 + abs(dx))
            if best is None or score < best[0]:
                best = (score, cx, cy)
    return (best[1], best[2]) if best else (round(x, 2), round(y, 2))


def nudge_pill_to_whitespace(rgb, x, y, w_p=14.0, ry=1.5, max_ink=2.5):
    best = None
    for dy in (0.0, 0.8, -0.8, 1.6, -1.6):
        cy = round(y + dy, 2)
        if not (3.0 <= cy <= 96.5):
            continue
        for dx in (0.0, 1.0, 2.0, -1.0, 3.0, -2.0, 4.0):
            cx = round(x + dx, 2)
            if not (2.5 <= cx <= 97.5 - w_p):
                continue
            r = nonwhite_ratio(rgb, cx, cy - ry, cx + w_p, cy + ry)
            if r <= max_ink:
                return cx, cy
            score = (r, abs(dy) * 2.0 + abs(dx))
            if best is None or score < best[0]:
                best = (score, cx, cy)
    return (best[1], best[2]) if best else (round(x, 2), round(y, 2))


def detect_banner_top_y(rgb, y_min_p=15.0, y_max_p=78.0):
    """Detect the top edge (%) of the wide orange '二、听读练' section banner."""
    H, W = rgb.shape[:2]
    r, b = rgb[:, :, 0].astype(int), rgb[:, :, 2].astype(int)
    orange = ((r - b > 35) & (r > 150)).astype(np.uint8) * 255
    nl, _, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(orange, np.ones((5, 5), np.uint8)))
    cands = []
    for k in range(1, nl):
        x, y, w, h, _ = st[k]
        xp, yp, wp, hp = x / W * 100.0, y / H * 100.0, w / W * 100.0, h / H * 100.0
        # The 二、听读练 banner sits on the left/mid side (x < 25%, w >= 18%, h 2.5..6%)
        if 7.0 <= xp <= 22.0 and y_min_p <= yp <= y_max_p and wp >= 18.0 and 2.5 <= hp <= 6.5:
            cands.append(round(yp, 2))
    if not cands:
        raise RuntimeError(f"Orange banner not found in y={y_min_p}..{y_max_p}")
    return min(cands)


def detect_picture_corner_boxes(rgb, y_band, expected_count):
    """Detect top-left rounded square answer boxes inside horizontal picture frames."""
    H, W = rgb.shape[:2]
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    y0, y1 = int(y_band[0] / 100.0 * H), int(y_band[1] / 100.0 * H)
    m = (g[y0:y1, :] < 225).astype(np.uint8) * 255
    contours, _ = cv2.findContours(
        cv2.dilate(m, np.ones((3, 3), np.uint8)), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )
    frames = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp, wp, hp = x / W * 100.0, (y + y0) / H * 100.0, w / W * 100.0, h / H * 100.0
        if 14.0 <= wp <= 29.0 and 7.5 <= hp <= 16.0:
            frames.append((xp, yp, wp, hp))
    frames.sort(key=lambda f: f[0])
    assert len(frames) == expected_count, f"Expected {expected_count} photo frames in {y_band}, got {len(frames)}"

    r_ch, b_ch = rgb[:, :, 0].astype(int), rgb[:, :, 2].astype(int)
    coral_mask = ((r_ch - b_ch > 18) & (np.min(rgb, axis=2) < 235)).astype(np.uint8) * 255
    boxes = []
    for fx, fy, fw, fh in frames:
        fx0 = int((fx + 0.25) / 100.0 * W)
        fx1 = int((fx + fw * 0.35) / 100.0 * W)
        fy0 = int(max(0.0, fy - 1.8) / 100.0 * H)
        fy1 = int((fy + fh * 0.45) / 100.0 * H)
        # First try bright pure white square inside photo
        sub_g = g[fy0:fy1, fx0:fx1]
        nl, _, st, _ = cv2.connectedComponentsWithStats((sub_g >= 242).astype(np.uint8))
        cand = None
        for k in range(1, nl):
            bx, by, bw, bh, area = st[k]
            if 20 <= bw <= 56 and 18 <= bh <= 54 and 0.72 <= bw / bh <= 1.38 and area > 280:
                cand = (
                    round((bx + fx0) / W * 100.0, 2),
                    round((by + fy0) / H * 100.0, 2),
                    round(bw / W * 100.0, 2),
                    round(bh / H * 100.0, 2),
                )
                break
        if cand is None:
            # Fallback: detect coral border arc around the corner box (tr.12 white-bg photos)
            sub_c = coral_mask[fy0:fy1, fx0:fx1]
            nlc, _, stc, _ = cv2.connectedComponentsWithStats(cv2.dilate(sub_c, np.ones((3, 3), np.uint8)))
            for k in range(1, nlc):
                bx, by, bw, bh, area = stc[k]
                if 20 <= bw <= 54 and 18 <= bh <= 48 and area > 80:
                    cand = (
                        round((bx + fx0) / W * 100.0, 2),
                        round((by + fy0) / H * 100.0, 2),
                        max(2.85, round(bw / W * 100.0, 2)),
                        max(2.05, round(bh / H * 100.0, 2)),
                    )
                    break
        assert cand is not None, f"Corner box not found in frame {(fx, fy, fw, fh)}"
        boxes.append({
            "box": {"x": cand[0], "y": cand[1], "w": cand[2], "h": cand[3]},
            "frameCenterX": round(fx + fw * 0.5, 2),
            "frameBottomY": round(fy + fh, 2),
        })
    return boxes


def detect_pinyin_underlines(gray, y_band, expected_rows, expected_cols):
    """Detect horizontal blank lines in Pinyin dictation drills and return boxRects flush above each line."""
    H, W = gray.shape
    y0, y1 = int(y_band[0] / 100.0 * H), int(y_band[1] / 100.0 * H)
    roi = (gray[y0:y1, :] < 185).astype(np.uint8) * 255
    horiz = cv2.morphologyEx(roi, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (36, 1)))
    nl, _, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(horiz, np.ones((2, 3), np.uint8)))
    lines = []
    for k in range(1, nl):
        x, y, w, h, _ = st[k]
        xp, yp, wp = x / W * 100.0, (y + y0) / H * 100.0, w / W * 100.0
        if 3.5 <= wp <= 12.0 and 10.0 <= xp <= 88.0:
            lines.append((round(xp, 2), round(yp, 2), round(wp, 2)))
    lines.sort(key=lambda t: t[1])
    rows = []
    for l in lines:
        if not rows or abs(l[1] - rows[-1][0][1]) > 1.8:
            rows.append([l])
        else:
            rows[-1].append(l)
    assert len(rows) == expected_rows, f"Expected {expected_rows} underline rows in {y_band}, got {len(rows)}"
    out = []
    for r in rows:
        r.sort(key=lambda t: t[0])
        assert len(r) == expected_cols, f"Expected {expected_cols} underlines in row {r[0][1]}, got {len(r)}"
        for lx, ly, lw in r:
            out.append({
                "x": round(max(1.0, lx - 0.15), 2),
                "y": round(ly - 2.15, 2),
                "w": round(lw + 0.3, 2),
                "h": 2.25,
            })
    return out


def detect_tone_syllable_boxes(gray, y_band, expected_rows, expected_cols):
    """Detect printed unaccented Pinyin syllables for tone-mark overlay boxes."""
    H, W = gray.shape
    y0, y1 = int(y_band[0] / 100.0 * H), int(y_band[1] / 100.0 * H)
    x0, x1 = int(0.12 * W), int(0.92 * W)
    roi = (gray[y0:y1, x0:x1] < 190).astype(np.uint8)
    dil = cv2.dilate(roi, np.ones((4, 18), np.uint8))
    nl, _, st, _ = cv2.connectedComponentsWithStats(dil)
    items = []
    for k in range(1, nl):
        x, y, w, h, _ = st[k]
        xp, yp, wp, hp = (x + x0) / W * 100.0, (y + y0) / H * 100.0, w / W * 100.0, h / H * 100.0
        if 1.8 <= wp <= 12.0 and 0.8 <= hp <= 3.0:
            items.append((xp, yp, wp, hp))
    items.sort(key=lambda t: t[1])
    rows = []
    for it in items:
        if not rows or abs(it[1] - rows[-1][0][1]) > 1.8:
            rows.append([it])
        else:
            rows[-1].append(it)
    assert len(rows) == expected_rows, f"Expected {expected_rows} tone rows in {y_band}, got {len(rows)}"
    out = []
    for r in rows:
        r.sort(key=lambda t: t[0])
        assert len(r) == expected_cols, f"Expected {expected_cols} syllables in row, got {len(r)}"
        for sx, sy, sw, sh in r:
            # Pad slightly around syllable so tone picker box sits comfortably and never clips
            out.append({
                "x": round(max(1.0, sx - 0.55), 2),
                "y": round(max(1.0, sy - 0.45), 2),
                "w": round(max(4.6, sw + 1.1), 2),
                "h": round(max(2.15, sh + 0.6), 2),
            })
    return out


def detect_syllable_choice_pairs(gray, y_band, col_ranges):
    """Detect 2-row syllable/word pairs (A vs B) for L04-L06 File 1 Mục 1."""
    H, W = gray.shape
    y0, y1 = int(y_band[0] / 100.0 * H), int(y_band[1] / 100.0 * H)
    dark_y = (gray[y0:y1, int(0.13 * W):int(0.92 * W)] < 195).sum(axis=1)
    bands = []
    ins = False
    st = 0
    for i, c in enumerate(dark_y):
        if c >= 8 and not ins:
            st = i
            ins = True
        elif c < 8 and ins:
            if i - st >= 10:
                bands.append((y0 + st, y0 + i))
            ins = False
    if ins and len(dark_y) - st >= 10:
        bands.append((y0 + st, y1))
    assert len(bands) == 2, f"Expected 2 pair rows in {y_band}, got {len(bands)}"

    pairs = []
    for ry0, ry1 in bands:
        row_top = round(ry0 / H * 100.0 - 0.35, 2)
        row_h = round((ry1 - ry0) / H * 100.0 + 0.7, 2)
        for cx0, cx1 in col_ranges:
            x0, x1 = int(cx0 / 100.0 * W), int(cx1 / 100.0 * W)
            col_dark = (gray[max(0, ry0 - 3):min(H, ry1 + 3), x0:x1] < 195).sum(axis=0) > 0
            raw = []
            ir = False
            sx = 0
            for idx, v in enumerate(col_dark):
                if v and not ir:
                    sx = idx
                    ir = True
                elif not v and ir:
                    raw.append((sx, idx))
                    ir = False
            if ir:
                raw.append((sx, len(col_dark)))
            assert raw, f"No ink in pair cell {cx0}..{cx1}"
            prefix_end = raw[0][0] + int(0.041 * W)
            opt_raw = [r for r in raw if r[0] >= prefix_end]
            assert len(opt_raw) >= 2, f"Could not split A/B in cell {cx0}..{cx1}: {raw}"
            max_g = max(range(len(opt_raw) - 1), key=lambda i: opt_raw[i + 1][0] - opt_raw[i][1])
            ax0, ax1 = opt_raw[0][0], opt_raw[max_g][1]
            bx0, bx1 = opt_raw[max_g + 1][0], opt_raw[-1][1]
            gap_p = (bx0 - ax1) / W * 100.0
            pad_a = min(0.55, gap_p * 0.38)
            rect_a = {
                "x": round(cx0 + ax0 / W * 100.0 - 0.5, 2),
                "y": row_top,
                "w": round((ax1 - ax0) / W * 100.0 + 0.5 + pad_a, 2),
                "h": row_h,
            }
            rect_b = {
                "x": round(cx0 + bx0 / W * 100.0 - pad_a, 2),
                "y": row_top,
                "w": round((bx1 - bx0) / W * 100.0 + pad_a + 0.55, 2),
                "h": row_h,
            }
            assert rect_a["x"] + rect_a["w"] < rect_b["x"], f"Overlapping pair zones in {cx0}..{cx1}"
            pairs.append([{"key": "A", "rect": rect_a}, {"key": "B", "rect": rect_b}])
    return pairs


def apply_smart_crop(rgb, pcfg, explicit_top=None, explicit_bottom=None):
    """Tightly crop pages with leading theory clutter or large trailing whitespace while keeping every overlay inside."""
    H, W = rgb.shape[:2]
    body = rgb[int(H * 0.055):int(H * 0.925), int(W * 0.05):int(W * 0.95)]
    row_ink = np.mean(np.min(body, axis=2) < 225, axis=1)
    ink_rows = np.where(row_ink > 0.005)[0]
    ink_top = (5.5 + ink_rows[0] / H * 100.0) if len(ink_rows) else 8.0
    ink_bot = (5.5 + ink_rows[-1] / H * 100.0) if len(ink_rows) else 90.0

    ov_min_y = 95.0
    ov_max_y = 5.0
    for sp in pcfg.get("sectionAudioPins", []):
        ov_min_y = min(ov_min_y, sp["pos"]["y"] - 1.6)
        ov_max_y = max(ov_max_y, sp["pos"]["y"] + 1.6)
    for pp in pcfg.get("practicePins", []):
        ov_min_y = min(ov_min_y, pp["playPos"]["y"] - 1.5, pp["infoPos"]["y"] - 1.5)
        ov_max_y = max(ov_max_y, pp["playPos"]["y"] + 1.5, pp["infoPos"]["y"] + 1.5)
    for q in pcfg.get("questionOverlays", []):
        if "playPos" in q:
            ov_min_y = min(ov_min_y, q["playPos"]["y"] - 1.5)
            ov_max_y = max(ov_max_y, q["playPos"]["y"] + 1.5)
        if q.get("infoPos"):
            ov_min_y = min(ov_min_y, q["infoPos"]["y"] - 1.5)
            ov_max_y = max(ov_max_y, q["infoPos"]["y"] + 1.5)
        if "boxRect" in q:
            br = q["boxRect"]
            ov_min_y = min(ov_min_y, br["y"])
            ov_max_y = max(ov_max_y, br["y"] + br["h"])
        for z in q.get("zones", []):
            zr = z["rect"]
            ov_min_y = min(ov_min_y, zr["y"])
            ov_max_y = max(ov_max_y, zr["y"] + zr["h"])

    crop_top = None
    crop_bot = None
    if explicit_top is not None:
        crop_top = round(max(1.0, min(explicit_top, ov_min_y - 1.2)), 1)
        crop_bot = explicit_bottom if explicit_bottom is not None else round(min(97.0, max(ink_bot, ov_max_y) + 3.5), 1)
    elif max(ink_bot, ov_max_y) <= 72.0:
        crop_top = 0.0
        crop_bot = round(min(96.0, max(ink_bot, ov_max_y) + 4.5), 1)

    if crop_top is not None and crop_bot is not None:
        crop_top = round(min(crop_top, max(0.5, ov_min_y - 1.0)), 1)
        crop_bot = round(max(crop_bot, min(99.5, ov_max_y + 1.2)), 1)
        pcfg["cropY"] = {"top": crop_top, "bottom": crop_bot}


def detect_abc_col_splits(gray, y_band_p, default_splits):
    # Find clean vertical white gutters dividing A / B / C in option row
    H, W = gray.shape
    y0, y1 = int(y_band_p[0] / 100 * H), int(y_band_p[1] / 100 * H)
    dark = (gray[y0:y1, :] < 195).sum(axis=0)
    # Try default column splits first; check that each split is clean white (dark <= 1) within +-1%
    cols = []
    for i, (a, b) in enumerate(default_splits):
        # nudge split boundary if dark pixels straddle
        if i > 0:
            s_px = int(a / 100 * W)
            best = min(range(max(0, s_px - 22), min(W, s_px + 23)), key=lambda px: (dark[px], abs(px - s_px)))
            a = round(best / W * 100.0, 2)
            cols[-1] = (cols[-1][0], round(a - 0.2, 2))
        cols.append((round(a, 2), b))
    return cols


PINYIN_TONES = {
    "a": "āáǎà",
    "o": "ōóǒò",
    "e": "ēéěè",
    "i": "īíǐì",
    "u": "ūúǔù",
    "ü": "ǖǘǚǜ",
}


def pinyin_tone_choices(base: str):
    """Return [tone1, tone2, tone3, tone4] strings for an unaccented syllable."""
    lower = base.lower()
    if "a" in lower:
        target_idx = lower.index("a")
    elif "o" in lower:
        target_idx = lower.index("o")
    elif "e" in lower:
        target_idx = lower.index("e")
    elif "iu" in lower:
        target_idx = lower.index("iu") + 1
    elif "ui" in lower:
        target_idx = lower.index("ui") + 1
    else:
        target_idx = max((i for i, ch in enumerate(lower) if ch in PINYIN_TONES), default=-1)
    assert target_idx >= 0, f"Cannot place tone in syllable {base!r}"
    ch = lower[target_idx]
    tones = PINYIN_TONES[ch]
    return [base[:target_idx] + tones[t] + base[target_idx + 1 :] for t in range(4)]


def safe_q_info_pos(rgb, x_pref: float, y_pref: float, alt_x: float = None):
    nx, ny = nudge_pin_to_whitespace(rgb, x_pref, y_pref, rx=2.5, ry=1.5, max_ink=0.8)
    r_main = nonwhite_ratio(rgb, nx - 2.5, ny - 1.5, nx + 2.5, ny + 1.5)
    if r_main > 1.2 and alt_x is not None:
        ax, ay = nudge_pin_to_whitespace(rgb, alt_x, y_pref, rx=2.5, ry=1.5, max_ink=0.8)
        r_alt = nonwhite_ratio(rgb, ax - 2.5, ay - 1.5, ax + 2.5, ay + 1.5)
        if r_alt < r_main:
            return {"x": ax, "y": ay}
    return {"x": nx, "y": ny}


def measure_hsk1_f1_pages(d1, lnum, meta_items, slices_by_id):
    pages = []
    if lnum == 1:
        rgb, g = render_page(d1, h1_pdf(4))
        badges = detect_orange_red_badges(rgb, 8, 20, 6, 94)
        sp = detect_heading_speaker(g, (45, 70), (6.5, 11.5))
        spx, spy = nudge_pill_to_whitespace(rgb, sp[0], sp[1])
        b_items = [b for b in badges if b[2] >= 26][:5]
        p04_pins = []
        m_ids = ["p04-m1", "p04-m2", "p04-m3", "p04-m4", "p04-m5-intro"]
        notes_titles = [
            "Mục 1 · Nghe đọc âm tiết (mō, fú, dì, tāo...)",
            "Mục 2 · Nghe viết thanh mẫu (b/p/m/f/d/t/n/l/g/k/h)",
            "Mục 3 · Nghe viết vận mẫu (a/o/e/i/u/ü...)",
            "Mục 4 · Nghe viết thanh điệu",
            "Mục 5 · Nghe đoạn hội thoại ngắn (cả 3 tranh)",
        ]
        for b, sid, title in zip(b_items, m_ids, notes_titles):
            s = slices_by_id[sid]
            px, py = nudge_pin_to_whitespace(rgb, round(b[0] - 4.0, 2), b[1])
            ix, iy = nudge_pin_to_whitespace(rgb, 92.8, b[1])
            p04_pins.append({
                "id": f"hsk1-l01-{sid}",
                "numLabel": title,
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": title,
                "guideVi": "Bấm nút ▶ bên trái để nghe đúng đoạn luyện tập của mục này; bấm 💬 để xem gợi ý đáp án tiếng Việt.",
                "vietsubNotes": [],
            })

        pics = detect_picture_corner_boxes(rgb, (75.0, 88.5), 3)
        # Place bottom dialogue pins in pure-white strip below dialogues (y=95.8%) centered beneath each picture
        for q_i, pic in enumerate(pics, start=1):
            sid = f"q{q_i}"
            s = slices_by_id[sid]
            cx = pic["frameCenterX"]
            px, py = nudge_pin_to_whitespace(rgb, round(cx - 3.2, 2), 95.8, max_ink=1.5)
            ix, iy = nudge_pin_to_whitespace(rgb, round(cx + 3.2, 2), 95.8, max_ink=1.5)
            p04_pins.append({
                "id": f"hsk1-l01-{sid}",
                "numLabel": f"Mục 5 · Hội thoại {q_i}",
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": f"Mục 5 · Hội thoại {q_i}",
                "guideVi": "Bấm ▶ để nghe hội thoại khớp với bức ảnh phía trên, bấm 💬 để xem chữ Hán & nghĩa tiếng Việt.",
                "vietsubNotes": [],
            })

        q_ovs = []
        for idx, br in enumerate(detect_pinyin_underlines(g, (35.0, 45.2), 3, 5), start=1):
            q_ovs.append({"questionId": f"hsk1-l1-f1-m2-{idx}", "kind": "blank_input", "boxRect": br})
        for idx, br in enumerate(detect_pinyin_underlines(g, (48.0, 58.6), 3, 5), start=1):
            q_ovs.append({"questionId": f"hsk1-l1-f1-m3-{idx}", "kind": "blank_input", "boxRect": br})
        l1_tone_bases = ["lao", "neng", "ge", "ba", "fen", "kan", "bai", "li", "gong", "mang", "gou", "hou"]
        for idx, (br, base) in enumerate(zip(detect_tone_syllable_boxes(g, (62.0, 72.0), 3, 4), l1_tone_bases), start=1):
            q_ovs.append({
                "questionId": f"hsk1-l1-f1-m4-{idx}",
                "kind": "blank_pick",
                "boxRect": br,
                "pickChoices": pinyin_tone_choices(base),
                "isOverPrintedText": True,
            })
        for idx, pic in enumerate(pics, start=1):
            q_ovs.append({
                "questionId": f"hsk1-l1-f1-pic{idx}",
                "kind": "square_box",
                "boxRect": pic["box"],
                "pickChoices": ["①", "②", "③"],
            })

        pages.append({
            "pdfPage": h1_pdf(4),
            "printedPage": 4,
            "skill": "listening",
            "sectionBadge": "Trang 04 · Nghe & Luyện âm Bài 1 (听读练)",
            "sectionGuideVi": "Điền Pinyin vào dòng kẻ (Mục 2–3), chạm chọn thanh điệu trên từng âm tiết (Mục 4), và chạm ô góc 3 ảnh chọn hội thoại ①/②/③ (Mục 5).",
            "inlineAction": "voice_reading",
            "cropY": {"top": 6.5, "bottom": 98.5},
            "sectionAudioPins": [{
                "id": "hsk1-l01-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": spx, "y": spy},
                "trackMatch": slices_by_id["f1-all"]["trackMatch"],
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": p04_pins,
            "questionOverlays": q_ovs,
        })
    elif lnum == 2:
        rgb, g = render_page(d1, h1_pdf(8))
        badges = detect_orange_red_badges(rgb, 8, 20, 6, 92)
        sp = detect_heading_speaker(g, (45, 72), (6.5, 12.0))
        spx, spy = nudge_pill_to_whitespace(rgb, sp[0], sp[1])
        b_items = [b for b in badges if b[2] >= 26][:4]
        b_sub = [b for b in badges if b[2] < 26 and b[1] >= 75.0]
        p08_pins = []
        m_ids = ["p08-m1", "p08-m2", "p08-m3", "p08-m4-intro"]
        titles = [
            "Mục 1 · Nghe viết thanh mẫu j/q/x",
            "Mục 2 · Nghe viết vận mẫu i/ü",
            "Mục 3 · Nghe viết thanh điệu",
            "Mục 4 · Nghe 4 hội thoại chào hỏi",
        ]
        for b, sid, title in zip(b_items, m_ids, titles):
            s = slices_by_id[sid]
            px, py = nudge_pin_to_whitespace(rgb, round(b[0] - 4.0, 2), b[1])
            ix, iy = nudge_pin_to_whitespace(rgb, 92.8, b[1])
            p08_pins.append({
                "id": f"hsk1-l02-{sid}",
                "numLabel": title,
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": title,
                "guideVi": "Bấm ▶ để nghe phát âm chuẩn và đọc theo, bấm 💬 để xem gợi ý & đáp án.",
                "vietsubNotes": [],
            })
        y_top_d = b_sub[0][1] if len(b_sub) >= 1 else 78.6
        y_bot_d = b_sub[2][1] if len(b_sub) >= 3 else 86.2
        sub_coords = [(1, 11.5, y_top_d, 43.2), (2, 48.8, y_top_d, 92.5), (3, 11.5, y_bot_d, 44.8), (4, 48.8, y_bot_d, 92.5)]
        for q_i, px, py, ix in sub_coords:
            s = slices_by_id[f"q{q_i}"]
            pxn, pyn = nudge_pin_to_whitespace(rgb, px, py)
            ixn, iyn = nudge_pin_to_whitespace(rgb, ix, py)
            p08_pins.append({
                "id": f"hsk1-l02-q{q_i}",
                "numLabel": f"Mục 4 · Hội thoại {q_i}",
                "playPos": {"x": pxn, "y": pyn},
                "infoPos": {"x": ixn, "y": iyn},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": f"Mục 4 · Hội thoại {q_i}",
                "guideVi": "Bấm ▶ để nghe đoạn đối thoại tương ứng tranh phía trên.",
                "vietsubNotes": [],
            })

        pics = detect_picture_corner_boxes(rgb, (58.0, 76.0), 4)
        q_ovs = []
        for idx, br in enumerate(detect_pinyin_underlines(g, (16.5, 27.0), 3, 3), start=1):
            q_ovs.append({"questionId": f"hsk1-l2-f1-m1-{idx}", "kind": "blank_input", "boxRect": br})
        for idx, br in enumerate(detect_pinyin_underlines(g, (31.0, 41.0), 3, 5), start=1):
            q_ovs.append({"questionId": f"hsk1-l2-f1-m2-{idx}", "kind": "blank_input", "boxRect": br})
        l2_tone_bases = ["xue", "jiao", "qun", "jiu", "xin", "qing", "xia", "jia", "qu", "ji", "xiao", "jie"]
        for idx, (br, base) in enumerate(zip(detect_tone_syllable_boxes(g, (44.5, 55.0), 3, 4), l2_tone_bases), start=1):
            q_ovs.append({
                "questionId": f"hsk1-l2-f1-m3-{idx}",
                "kind": "blank_pick",
                "boxRect": br,
                "pickChoices": pinyin_tone_choices(base),
                "isOverPrintedText": True,
            })
        for idx, pic in enumerate(pics, start=1):
            q_ovs.append({
                "questionId": f"hsk1-l2-f1-pic{idx}",
                "kind": "square_box",
                "boxRect": pic["box"],
                "pickChoices": ["①", "②", "③", "④"],
            })

        p08 = {
            "pdfPage": h1_pdf(8),
            "printedPage": 8,
            "skill": "listening",
            "sectionBadge": "Trang 08 · Nghe & Luyện âm Bài 2 (听读练)",
            "sectionGuideVi": "Điền thanh mẫu/vận mẫu (Mục 1–2), chạm chọn thanh điệu (Mục 3), và chạm ô góc 4 bức ảnh ghép hội thoại ①–④ (Mục 4).",
            "sectionAudioPins": [{
                "id": "hsk1-l02-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": spx, "y": spy},
                "trackMatch": slices_by_id["f1-all"]["trackMatch"],
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": p08_pins,
            "questionOverlays": q_ovs,
        }
        apply_smart_crop(rgb, p08, explicit_top=6.5, explicit_bottom=94.5)
        pages.append(p08)
    elif lnum == 3:
        rgb11, g11 = render_page(d1, h1_pdf(11))
        banner11_y = detect_banner_top_y(rgb11, 52.0, 64.0)
        badges11 = detect_orange_red_badges(rgb11, 8, 20, 60, 92)
        sp11 = detect_heading_speaker(g11, (45, 70), (58, 63))
        sp11x, sp11y = nudge_pill_to_whitespace(rgb11, sp11[0], sp11[1])
        b_11 = [b for b in badges11 if b[2] >= 26][:2]
        assert len(b_11) == 2, f"HSK1 L3 p11 badges: {b_11}"
        p11_pins = []
        for b, sid, title in zip(b_11, ["p11-m1", "p11-m2"], ["Mục 1 · Nghe viết thanh mẫu z/c/s/zh/ch/sh/r", "Mục 2 · Nghe viết vận mẫu"]):
            s = slices_by_id[sid]
            px, py = nudge_pin_to_whitespace(rgb11, round(b[0] - 4.0, 2), b[1])
            ix, iy = nudge_pin_to_whitespace(rgb11, 92.8, b[1])
            p11_pins.append({
                "id": f"hsk1-l03-{sid}",
                "numLabel": title,
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": title,
                "guideVi": "Bấm ▶ để nghe âm đầu lưỡi/uốn lưỡi chuẩn và điền trực tiếp lên dòng kẻ.",
                "vietsubNotes": [],
            })
        q11_ovs = []
        for idx, br in enumerate(detect_pinyin_underlines(g11, (68.0, 79.0), 3, 4), start=1):
            q11_ovs.append({"questionId": f"hsk1-l3-f1-m1-{idx}", "kind": "blank_input", "boxRect": br})
        for idx, br in enumerate(detect_pinyin_underlines(g11, (83.0, 93.8), 3, 5), start=1):
            q11_ovs.append({"questionId": f"hsk1-l3-f1-m2-{idx}", "kind": "blank_input", "boxRect": br})

        p11 = {
            "pdfPage": h1_pdf(11),
            "printedPage": 11,
            "skill": "listening",
            "sectionBadge": "Trang 11 · Nghe & Luyện viết âm tiết (Mục 1–2)",
            "sectionGuideVi": "Bấm ▶ Nghe File 1 cạnh loa 3-2 rồi điền thanh mẫu/vận mẫu trực tiếp lên dòng kẻ của Mục 1–2.",
            "sectionAudioPins": [{
                "id": "hsk1-l03-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": sp11x, "y": sp11y},
                "trackMatch": slices_by_id["f1-all"]["trackMatch"],
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": p11_pins,
            "questionOverlays": q11_ovs,
        }
        apply_smart_crop(rgb11, p11, explicit_top=round(banner11_y - 2.0, 1), explicit_bottom=94.5)
        pages.append(p11)

        rgb12, g12 = render_page(d1, h1_pdf(12))
        badges12 = detect_orange_red_badges(rgb12, 8, 20, 5, 30)
        b_12_main = [b for b in badges12 if b[2] >= 26][:2]
        assert len(b_12_main) == 2 and b_12_main[0][1] < 12.0 and 19.0 < b_12_main[1][1] < 27.0, f"tr.12 main badges: {b_12_main}"
        badges12_sub = detect_orange_red_badges(rgb12, 12, 75, 42, 56)
        b_12_sub = [b for b in badges12_sub if b[2] < 32]
        b_sub_sorted = sorted(b_12_sub, key=lambda t: (round(t[1] / 3.5), t[0]))
        p12_pins = []
        for b, sid, title in zip(b_12_main, ["p12-m3", "p12-m4-intro"], ["Mục 3 · Nghe viết thanh điệu", "Mục 4 · Nghe 4 hội thoại làm quen"]):
            s = slices_by_id[sid]
            px, py = nudge_pin_to_whitespace(rgb12, round(b[0] - 4.0, 2), b[1])
            ix, iy = nudge_pin_to_whitespace(rgb12, 92.8, b[1])
            p12_pins.append({
                "id": f"hsk1-l03-{sid}",
                "numLabel": title,
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": title,
                "guideVi": "Bấm ▶ nghe phát âm từng âm tiết/hội thoại và bấm 💬 kiểm tra đáp án.",
                "vietsubNotes": [],
            })
        y_top = b_sub_sorted[0][1] if len(b_sub_sorted) >= 1 else 44.9
        y_bot = b_sub_sorted[2][1] if len(b_sub_sorted) >= 3 else 52.5
        for q_i, px, py, ix, iy in [
            (1, 11.8, y_top, 45.0, y_top),
            (2, 54.0, y_top, 91.5, y_top),
            (3, 11.8, y_bot, 33.5, round(y_bot + 3.5, 2)),
            (4, 54.2, round(y_bot + 3.5, 2), 91.5, y_bot),
        ]:
            s = slices_by_id[f"q{q_i}"]
            pxn, pyn = nudge_pin_to_whitespace(rgb12, px, py)
            ixn, iyn = nudge_pin_to_whitespace(rgb12, ix, iy)
            p12_pins.append({
                "id": f"hsk1-l03-q{q_i}",
                "numLabel": f"Mục 4 · Hội thoại {q_i}",
                "playPos": {"x": pxn, "y": pyn},
                "infoPos": {"x": ixn, "y": iyn},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": f"Mục 4 · Hội thoại {q_i}",
                "guideVi": "Bấm ▶ nghe hội thoại ngắn theo tranh và bấm 💬 xem Vietsub.",
                "vietsubNotes": [],
            })

        q12_ovs = []
        l3_tone_bases = ["che", "ren", "chang", "zao", "shou", "zhen", "sui", "sheng", "ri", "zhong", "shui", "zuo", "chuang", "shu", "si"]
        for idx, (br, base) in enumerate(zip(detect_tone_syllable_boxes(g12, (11.0, 21.5), 3, 5), l3_tone_bases), start=1):
            q12_ovs.append({
                "questionId": f"hsk1-l3-f1-m3-{idx}",
                "kind": "blank_pick",
                "boxRect": br,
                "pickChoices": pinyin_tone_choices(base),
                "isOverPrintedText": True,
            })
        pics12 = detect_picture_corner_boxes(rgb12, (27.5, 44.0), 4)
        for idx, pic in enumerate(pics12, start=1):
            q12_ovs.append({
                "questionId": f"hsk1-l3-f1-pic{idx}",
                "kind": "square_box",
                "boxRect": pic["box"],
                "pickChoices": ["①", "②", "③", "④"],
            })

        p12 = {
            "pdfPage": h1_pdf(12),
            "printedPage": 12,
            "skill": "listening",
            "sectionBadge": "Trang 12 · Luyện nghe thanh điệu & Hội thoại (Mục 3–4)",
            "sectionGuideVi": "Chạm từng âm tiết chọn thanh điệu (Mục 3) và chạm ô góc 4 bức ảnh ghép hội thoại ①–④ (Mục 4).",
            "practicePins": p12_pins,
            "questionOverlays": q12_ovs,
        }
        apply_smart_crop(rgb12, p12)
        pages.append(p12)
    elif lnum == 4:
        rgb15, g15 = render_page(d1, h1_pdf(15))
        banner15_y = detect_banner_top_y(rgb15, 22.0, 32.0)
        b15 = [b for b in detect_orange_red_badges(rgb15, 8, 22, 28, 92) if b[2] >= 24][:4]
        assert len(b15) == 4, f"HSK1 L4 p15 badges: {b15}"
        sp15 = detect_heading_speaker(g15, (42, 72), (26.5, 31.5))
        sp15x, sp15y = nudge_pill_to_whitespace(rgb15, sp15[0], sp15[1])
        assert 27.0 <= sp15y <= 32.0, f"HSK1 L4 sp15 drifted to y={sp15y}"
        m15_meta = [
            ("p15-m1", "Mục 1 · Phân biệt âm tiết", "Chạm trực tiếp chọn âm tiết nghe được trên từng cặp (1–8)."),
            ("p15-m2", "Mục 2 · Biến điệu thanh 3", "Hai thanh 3 liền nhau: âm thứ nhất đọc lên giọng giống thanh 2."),
            ("p15-m3", "Mục 3 · Thanh nhẹ", "Âm tiết không dấu thanh đọc nhẹ, ngắn và dứt khoát (xièxie, piàoliang)."),
            ("p15-m4", "Mục 4 · Phân biệt nghĩa thanh nhẹ", "Cùng chữ Hán nhưng đọc thanh nhẹ hay đủ thanh sẽ đổi nghĩa."),
        ]
        p15_pins = []
        for (sid, title, guide), b in zip(m15_meta, b15):
            s = slices_by_id[sid]
            px, py = nudge_pin_to_whitespace(rgb15, round(b[0] - 4.2, 2), b[1])
            ix, iy = nudge_pin_to_whitespace(rgb15, 92.8, b[1])
            p15_pins.append({
                "id": f"hsk1-l04-{sid}",
                "numLabel": title,
                "playPos": {"x": px, "y": py},
                "infoPos": {"x": ix, "y": iy},
                "trackMatch": s["trackMatch"],
                "startSec": s["startSec"],
                "endSec": s["endSec"],
                "titleVi": title,
                "guideVi": guide,
                "vietsubNotes": [],
            })

        pairs15 = detect_syllable_choice_pairs(g15, (38.0, 43.2), [(16.5, 35.5), (36.0, 53.0), (53.5, 70.5), (71.0, 89.0)])
        p15 = {
            "pdfPage": h1_pdf(15),
            "printedPage": 15,
            "skill": "listening",
            "sectionBadge": "Trang 15 · Nghe & Luyện đọc (听读练)",
            "sectionGuideVi": "Bấm ▶ Nghe File 1 cạnh loa 4-2: chạm trực tiếp chọn âm tiết đúng ở Mục 1 (1–8), sau đó nghe & đọc to theo băng ở Mục 2–4.",
            "inlineAction": "voice_reading",
            "sectionAudioPins": [{
                "id": "hsk1-l04-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": sp15x, "y": sp15y},
                "trackMatch": slices_by_id["f1-all"]["trackMatch"],
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": p15_pins,
            "questionOverlays": [
                {"questionId": f"hsk1-l4-f1-m1-{idx}", "kind": "text_zones", "zones": zpair}
                for idx, zpair in enumerate(pairs15, start=1)
            ],
        }
        apply_smart_crop(rgb15, p15, explicit_top=round(banner15_y - 2.0, 1))
        pages.append(p15)
    elif lnum == 5:
        rgb23, g23 = render_page(d1, h1_pdf(23))
        banner23_y = detect_banner_top_y(rgb23, 62.0, 72.0)
        b23 = [b for b in detect_orange_red_badges(rgb23, 8, 20, 68, 88) if b[2] >= 26]
        sp23 = detect_heading_speaker(g23, (42, 70), (66.5, 72.0))
        sp23x, sp23y = nudge_pill_to_whitespace(rgb23, sp23[0], sp23[1])
        s_m1 = slices_by_id["p23-m1"]
        pairs23 = detect_syllable_choice_pairs(g23, (78.6, 83.8), [(17.0, 34.0), (34.2, 54.0), (54.5, 74.0), (75.0, 93.0)])
        p23 = {
            "pdfPage": h1_pdf(23),
            "printedPage": 23,
            "skill": "listening",
            "sectionBadge": "Trang 23 · Nghe chọn âm tiết (听读练 · Mục 1)",
            "sectionGuideVi": "Bấm ▶ Nghe File 1 cạnh loa 5-2 rồi chạm trực tiếp chọn âm tiết bạn nghe được ở Mục 1 (1–8).",
            "sectionAudioPins": [{
                "id": "hsk1-l05-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": sp23x, "y": sp23y},
                "trackMatch": "听读练",
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": [{
                "id": "hsk1-l05-p23-m1",
                "numLabel": "Mục 1 · Phân biệt âm tiết",
                "playPos": {"x": round(b23[0][0] - 4.2, 2), "y": b23[0][1]},
                "infoPos": {"x": 92.8, "y": b23[0][1]},
                "trackMatch": "听读练",
                "startSec": s_m1["startSec"],
                "endSec": s_m1["endSec"],
                "titleVi": "Mục 1: Nghe chọn âm tiết đúng",
                "guideVi": "Chạm trực tiếp chọn âm tiết đúng trong 8 cặp (g/k, j/q, c/s, zh/sh).",
                "vietsubNotes": [],
            }],
            "questionOverlays": [
                {"questionId": f"hsk1-l5-f1-m1-{idx}", "kind": "text_zones", "zones": zpair}
                for idx, zpair in enumerate(pairs23, start=1)
            ],
        }
        apply_smart_crop(rgb23, p23, explicit_top=round(banner23_y - 2.0, 1), explicit_bottom=91.0)
        pages.append(p23)

        rgb24, g24 = render_page(d1, h1_pdf(24))
        b24 = [b for b in detect_orange_red_badges(rgb24, 8, 20, 6, 40) if b[2] >= 26]
        m2_y = b24[0][1] if len(b24) >= 1 else 8.71
        m3_y = b24[1][1] if len(b24) >= 2 else 21.09
        bx = b24[0][0] if b24 else 10.4
        p24 = {
            "pdfPage": h1_pdf(24),
            "printedPage": 24,
            "skill": "listening",
            "sectionBadge": "Trang 24 · Biến điệu 不 & 一 (Mục 2–3)",
            "sectionGuideVi": "Bấm ▶ cạnh Mục 2 và Mục 3 để nghe biến điệu thanh 4 thành thanh 2 của 不 và 一.",
            "inlineAction": "voice_reading",
            "practicePins": [
                {
                    "id": "hsk1-l05-p24-m2",
                    "numLabel": "Mục 2 · Biến điệu của 不",
                    "playPos": {"x": round(bx - 4.0, 2), "y": m2_y},
                    "infoPos": {"x": 92.8, "y": m2_y},
                    "trackMatch": "听读练",
                    "startSec": slices_by_id["p24-m2"]["startSec"],
                    "endSec": slices_by_id["p24-m2"]["endSec"],
                    "titleVi": "Mục 2: Biến điệu của 不 (bù → bú trước thanh 4)",
                    "guideVi": "Ví dụ: búyào, bú kèqi, bú qù.",
                    "vietsubNotes": [],
                },
                {
                    "id": "hsk1-l05-p24-m3",
                    "numLabel": "Mục 3 · Biến điệu của 一",
                    "playPos": {"x": round(bx - 4.0, 2), "y": m3_y},
                    "infoPos": {"x": 92.8, "y": m3_y},
                    "trackMatch": "听读练",
                    "startSec": slices_by_id["p24-m3"]["startSec"],
                    "endSec": slices_by_id["p24-m3"]["endSec"],
                    "titleVi": "Mục 3: Biến điệu của 一",
                    "guideVi": "Trước thanh 4 đọc yí; trước thanh 1/2/3 đọc yì.",
                    "vietsubNotes": [],
                },
            ],
            "questionOverlays": [],
        }
        apply_smart_crop(rgb24, p24)
        pages.append(p24)
    elif lnum == 6:
        rgb32, g32 = render_page(d1, h1_pdf(32))
        banner32_y = detect_banner_top_y(rgb32, 58.0, 68.0)
        b32 = [b for b in detect_orange_red_badges(rgb32, 8, 20, 66, 90) if b[2] >= 26]
        sp32 = detect_heading_speaker(g32, (42, 70), (64.0, 68.5))
        sp32x, sp32y = nudge_pill_to_whitespace(rgb32, sp32[0], sp32[1])
        assert 64.0 <= sp32y <= 68.5, f"HSK1 L6 sp32 drifted to y={sp32y}"
        pairs32 = detect_syllable_choice_pairs(g32, (74.2, 79.3), [(13.5, 37.5), (38.0, 62.0), (62.5, 89.0)])
        p32 = {
            "pdfPage": h1_pdf(32),
            "printedPage": 32,
            "skill": "listening",
            "sectionBadge": "Trang 32 · Nghe chọn từ & Âm uốn lưỡi 儿化 (听读练)",
            "sectionGuideVi": "Bấm ▶ Nghe File 1 cạnh loa 6-2 rồi chạm chọn từ đúng ở Mục 1 (1–6), sau đó nghe & đọc to âm uốn lưỡi 儿化 ở Mục 2.",
            "inlineAction": "voice_reading",
            "sectionAudioPins": [{
                "id": "hsk1-l06-f1-top",
                "label": "Nghe File 1",
                "align": "left",
                "pos": {"x": sp32x, "y": sp32y},
                "trackMatch": "听读练",
                "startSec": slices_by_id["f1-all"]["startSec"],
                "endSec": slices_by_id["f1-all"]["endSec"],
            }],
            "practicePins": [
                {
                    "id": "hsk1-l06-p32-m1",
                    "numLabel": "Mục 1 · Phân biệt từ song âm tiết",
                    "playPos": {"x": round(b32[0][0] - 3.8, 2), "y": b32[0][1]},
                    "infoPos": {"x": 92.8, "y": b32[0][1]},
                    "trackMatch": "听读练",
                    "startSec": slices_by_id["p32-m1"]["startSec"],
                    "endSec": slices_by_id["p32-m1"]["endSec"],
                    "titleVi": "Mục 1: Phân biệt thanh điệu từ song âm tiết",
                    "guideVi": "Chạm trực tiếp vào từ nghe được trong 6 cặp (1–6).",
                    "vietsubNotes": [],
                },
                {
                    "id": "hsk1-l06-p32-m2",
                    "numLabel": "Mục 2 · Âm uốn lưỡi 儿化",
                    "playPos": {"x": round(b32[1][0] - 3.8, 2), "y": b32[1][1]},
                    "infoPos": {"x": 92.8, "y": b32[1][1]},
                    "trackMatch": "听读练",
                    "startSec": slices_by_id["p32-m2"]["startSec"],
                    "endSec": slices_by_id["p32-m2"]["endSec"],
                    "titleVi": "Mục 2: Phân biệt âm uốn lưỡi (nàr, zhèr, wánr...)",
                    "guideVi": "Cuốn nhẹ đầu lưỡi khi đọc âm kết hợp 儿 (r).",
                    "vietsubNotes": [],
                },
            ],
            "questionOverlays": [
                {"questionId": f"hsk1-l6-f1-m1-{idx}", "kind": "text_zones", "zones": zpair}
                for idx, zpair in enumerate(pairs32, start=1)
            ],
        }
        apply_smart_crop(rgb32, p32, explicit_top=round(banner32_y - 2.0, 1), explicit_bottom=94.2)
        pages.append(p32)
    return pages


def measure_hsk1_exam_lesson(d1, lnum: int, p0: int, writing_pages: list, slices_by_id: dict):
    pages = []
    # Writing pages before listening
    for w_idx, wp in enumerate(writing_pages):
        rgb_w, _ = render_page(d1, h1_pdf(wp))
        w_pcfg = {
            "pdfPage": h1_pdf(wp),
            "printedPage": wp,
            "skill": "writing",
            "sectionBadge": f"Trang {wp} · Luyện viết chữ Hán Bài {lnum}",
            "sectionGuideVi": "Tô theo nét mẫu trong sách bài tập, chú ý thứ tự ngang trước sổ sau, trên trước dưới sau; chụp ảnh vở đính kèm ngay bên dưới để nộp chung 1 lần.",
            "questionOverlays": [],
        }
        if w_idx == len(writing_pages) - 1:
            w_pcfg["inlineAction"] = "photo_writing"
        apply_smart_crop(rgb_w, w_pcfg)
        pages.append(w_pcfg)

    # If L04, L05 or L06, include File 1 practice pages
    if lnum in (4, 5, 6):
        pages.extend(measure_hsk1_f1_pages(d1, lnum, None, slices_by_id))

    # Exam page +0 (Q1-3 photo grid)
    rgb0, g0 = render_page(d1, h1_pdf(p0))
    h0, v0 = detect_table_grid(g0, (11.5, 15.0), (38.0, 94.0))
    assert len(h0) == 5 and len(v0) == 5, f"HSK1 L{lnum} p{p0} table h={h0} v={v0}"
    sp_p1 = detect_heading_speaker(g0, (48, 76), (14, 24))
    p0_cfg = {
        "pdfPage": h1_pdf(p0),
        "printedPage": p0,
        "skill": "listening",
        "sectionBadge": f"Trang {p0} · Nghe mô phỏng Phần 1 (Câu 1–3)",
        "sectionGuideVi": "Bấm ▶ cạnh loa Phần nghe để phát cả bài, hoặc bấm ▶ riêng bên cạnh Câu 1–3 rồi chạm thẳng vào ảnh A/B/C trên sách.",
        "sectionAudioPins": [{
            "id": f"hsk1-l{lnum:02d}-f2-p1",
            "label": "Nghe Phần 1",
            "align": "left",
            "pos": {"x": sp_p1[0], "y": sp_p1[1]},
            "trackMatch": "模拟测练",
            "startSec": slices_by_id["f2-p1"]["startSec"],
            "endSec": slices_by_id["f2-p1"]["endSec"],
        }],
        "questionOverlays": [
            {
                "questionId": f"hsk1-l{lnum}-q{qi}",
                "playPos": {"x": round(v0[0] - 3.6, 2), "y": round((h0[qi] + h0[qi + 1]) * 0.5, 2)},
                "infoPos": {"x": round(v0[4] + 4.2, 2), "y": round((h0[qi] + h0[qi + 1]) * 0.5, 2)},
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v0[1], h0[qi], v0[2], h0[qi + 1])},
                    {"key": "B", "rect": inset_cell(v0[2], h0[qi], v0[3], h0[qi + 1])},
                    {"key": "C", "rect": inset_cell(v0[3], h0[qi], v0[4], h0[qi + 1])},
                ],
            }
            for qi in (1, 2, 3)
        ],
    }
    apply_smart_crop(rgb0, p0_cfg)
    pages.append(p0_cfg)

    # Exam page +1 (Q4-5 text MCQ + Phần 2 & Phần 3 speaker headings)
    rgb1, g1 = render_page(d1, h1_pdf(p0 + 1))
    sp_p2 = detect_heading_speaker(g1, (35, 72), (7.5, 11.5))
    sp_p3 = detect_heading_speaker(g1, (38, 74), (43.0, 52.0))
    n45 = detect_left_qnums_cluster(g1, (7.0, 22.0), (32.0, 46.0), 2.5, 2)
    assert len(n45) >= 2, f"HSK1 L{lnum} p{p0+1} Q4-5 nums: {n45}"
    n4, n5 = n45[-2], n45[-1]
    mid45 = round((n4[1] + n5[1]) * 0.5 - 0.5, 2)
    a40 = round(n4[0] + 4.4, 2)
    a50 = round(n5[0] + 4.4, 2)
    c4 = detect_abc_col_splits(g1, (n4[1] - 2.6, mid45), [(a40, a40 + 23.0), (a40 + 23.5, a40 + 46.5), (a40 + 47.0, min(92.0, a40 + 73.0))])
    c5 = detect_abc_col_splits(g1, (mid45 + 0.2, n5[1] + 2.0), [(a50, a50 + 23.0), (a50 + 23.5, a50 + 46.5), (a50 + 47.0, min(92.0, a50 + 73.0))])
    z4 = detect_text_zone_row(g1, (n4[1] - 2.6, mid45), c4)
    z5 = detect_text_zone_row(g1, (mid45 + 0.2, n5[1] + 2.0), c5)
    p1_cfg = {
        "pdfPage": h1_pdf(p0 + 1),
        "printedPage": p0 + 1,
        "skill": "listening",
        "sectionBadge": f"Trang {p0+1} · Nghe Phần 2 (Câu 4–5) & Ảnh Phần 3",
        "sectionGuideVi": "Bấm ▶ bên trái Câu 4, 5 để nghe câu hỏi rồi chạm chọn đáp án A/B/C ngay trên sách. Bên dưới là bộ 4 ảnh A–D cho Câu 6–8.",
        "sectionAudioPins": [
            {
                "id": f"hsk1-l{lnum:02d}-f2-p2",
                "label": "Nghe Phần 2",
                "align": "left",
                "pos": {"x": sp_p2[0], "y": sp_p2[1]},
                "trackMatch": "模拟测练",
                "startSec": slices_by_id["f2-p2"]["startSec"],
                "endSec": slices_by_id["f2-p2"]["endSec"],
            },
            {
                "id": f"hsk1-l{lnum:02d}-f2-p3",
                "label": "Nghe Phần 3",
                "align": "left",
                "pos": {"x": sp_p3[0], "y": sp_p3[1]},
                "trackMatch": "模拟测练",
                "startSec": slices_by_id["f2-p3"]["startSec"],
                "endSec": slices_by_id["f2-p3"]["endSec"],
            },
        ],
        "questionOverlays": [
            {
                "questionId": f"hsk1-l{lnum}-q4",
                "playPos": {"x": round(n4[0] - 4.2, 2), "y": n4[1]},
                "infoPos": safe_q_info_pos(rgb1, max(92.8, z4[-1]["rect"]["x"] + z4[-1]["rect"]["w"] + 2.5), n4[1]),
                "kind": "text_zones",
                "zones": z4,
            },
            {
                "questionId": f"hsk1-l{lnum}-q5",
                "playPos": {"x": round(n5[0] - 4.2, 2), "y": n5[1]},
                "infoPos": safe_q_info_pos(rgb1, max(92.8, z5[-1]["rect"]["x"] + z5[-1]["rect"]["w"] + 2.5), n5[1]),
                "kind": "text_zones",
                "zones": z5,
            },
        ],
    }
    apply_smart_crop(rgb1, p1_cfg)
    pages.append(p1_cfg)

    # Exam page +2 (Q6-8 squares + Phần 4 heading + Q9-10 text MCQ)
    rgb2, g2 = render_page(d1, h1_pdf(p0 + 2))
    sq2 = detect_hollow_squares(g2, 74, 95, 12, 42)
    assert len(sq2) >= 3, f"HSK1 L{lnum} p{p0+2} squares: {sq2}"
    sq_6_8 = sq2[-3:]
    n6_8 = detect_left_qnums_cluster(g2, (7.0, 22.0), (19, 36), 2.5, 3)[-3:]
    sp_p4 = detect_heading_speaker(g2, (38, 74), (34, 43))
    n9_10 = detect_left_qnums_cluster(g2, (7.0, 22.0), (66, 86), 2.5, 2)[-2:]
    assert len(n9_10) == 2, f"HSK1 L{lnum} p{p0+2} Q9-10 nums: {n9_10}"
    n9, n10 = n9_10[0], n9_10[1]
    mid910 = round((n9[1] + n10[1]) * 0.5 - 0.3, 2)
    a90 = round(n9[0] + 4.8, 2)
    a100 = round(n10[0] + 5.8, 2)
    c9 = detect_abc_col_splits(g2, (n9[1] - 2.8, mid910), [(a90, a90 + 23.0), (a90 + 23.5, a90 + 46.5), (a90 + 47.0, min(92.0, a90 + 73.0))])
    c10 = detect_abc_col_splits(g2, (mid910 + 0.2, n10[1] + 2.2), [(a100, a100 + 23.0), (a100 + 23.5, a100 + 46.5), (a100 + 47.0, min(92.0, a100 + 73.0))])
    z9 = detect_text_zone_row(g2, (n9[1] - 2.8, mid910), c9)
    z10 = detect_text_zone_row(g2, (mid910 + 0.2, n10[1] + 2.2), c10)
    q68_overlays = []
    for idx, qi in enumerate((6, 7, 8)):
        sq = sq_6_8[idx]
        px = n6_8[idx][0] - 4.0 if idx < len(n6_8) else 7.9
        q68_overlays.append({
            "questionId": f"hsk1-l{lnum}-q{qi}",
            "playPos": {"x": round(px, 2), "y": sq["yc"]},
            "infoPos": safe_q_info_pos(rgb2, round(sq["x"] - 4.8, 2), sq["yc"], round(sq["x"] + sq["w"] + 2.8, 2)),
            "kind": "square_box",
            "boxRect": {k: sq[k] for k in ("x", "y", "w", "h")},
            "pickChoices": ["A", "B", "C", "D"],
        })
    q68_overlays.extend([
        {
            "questionId": f"hsk1-l{lnum}-q9",
            "playPos": {"x": round(n9[0] - 4.2, 2), "y": n9[1]},
            "infoPos": safe_q_info_pos(rgb2, max(92.8, z9[-1]["rect"]["x"] + z9[-1]["rect"]["w"] + 2.5), n9[1]),
            "kind": "text_zones",
            "zones": z9,
        },
        {
            "questionId": f"hsk1-l{lnum}-q10",
            "playPos": {"x": round(n10[0] - 4.2, 2), "y": n10[1]},
            "infoPos": safe_q_info_pos(rgb2, max(92.8, z10[-1]["rect"]["x"] + z10[-1]["rect"]["w"] + 2.5), n10[1]),
            "kind": "text_zones",
            "zones": z10,
        },
    ])
    p2_cfg = {
        "pdfPage": h1_pdf(p0 + 2),
        "printedPage": p0 + 2,
        "skill": "listening",
        "sectionBadge": f"Trang {p0+2} · Nghe Phần 3 (Câu 6–8) & Phần 4 (Câu 9–10)",
        "sectionGuideVi": "Chạm vào ô vuông ☐ của Câu 6–8 để ghép với ảnh A–D ở trang trước, và chạm chọn A/B/C cho Câu 9–10.",
        "sectionAudioPins": [{
            "id": f"hsk1-l{lnum:02d}-f2-p4",
            "label": "Nghe Phần 4",
            "align": "left",
            "pos": {"x": sp_p4[0], "y": sp_p4[1]},
            "trackMatch": "模拟测练",
            "startSec": slices_by_id["f2-p4"]["startSec"],
            "endSec": slices_by_id["f2-p4"]["endSec"],
        }],
        "questionOverlays": q68_overlays,
    }
    apply_smart_crop(rgb2, p2_cfg)
    pages.append(p2_cfg)

    # Exam page +3 (Q11-13 squares)
    rgb3, g3 = render_page(d1, h1_pdf(p0 + 3))
    sq3 = detect_hollow_squares(g3, 76, 94, 42, 82)
    assert len(sq3) >= 3, f"HSK1 L{lnum} p{p0+3} squares: {sq3}"
    sq_11_13 = sq3[-3:]
    p3_cfg = {
        "pdfPage": h1_pdf(p0 + 3),
        "printedPage": p0 + 3,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+3} · Đọc hiểu Phần 1 (Câu 11–13)",
        "sectionGuideVi": "Đọc từng câu 11–13 rồi chạm vào ô vuông ☐ bên phải để ghép với tranh A, B, C hoặc D. Bấm 💬 xem Vietsub & gợi ý.",
        "questionOverlays": [
            {
                "questionId": f"hsk1-l{lnum}-q{qi}",
                "infoPos": safe_q_info_pos(rgb3, round(sq_11_13[idx]["x"] - 4.8, 2), sq_11_13[idx]["yc"], round(sq_11_13[idx]["x"] + sq_11_13[idx]["w"] + 2.8, 2)),
                "kind": "square_box",
                "boxRect": {k: sq_11_13[idx][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            }
            for idx, qi in enumerate((11, 12, 13))
        ],
    }
    apply_smart_crop(rgb3, p3_cfg)
    pages.append(p3_cfg)

    # Exam page +4 (Q14-16 squares + Q17 blank + conditional Q18 blank)
    rgb4, g4 = render_page(d1, h1_pdf(p0 + 4))
    sq4 = detect_hollow_squares(g4, 74, 95, 8, 65)
    assert len(sq4) >= 3, f"HSK1 L{lnum} p{p0+4} squares: {sq4}"
    sq_14_16 = sq4[-3:]
    p4_overlays = [
        {
            "questionId": f"hsk1-l{lnum}-q{qi}",
            "infoPos": safe_q_info_pos(rgb4, round(sq_14_16[idx]["x"] - 4.8, 2), sq_14_16[idx]["yc"], round(sq_14_16[idx]["x"] + sq_14_16[idx]["w"] + 2.8, 2)),
            "kind": "square_box",
            "boxRect": {k: sq_14_16[idx][k] for k in ("x", "y", "w", "h")},
            "pickChoices": ["A", "B", "C", "D"],
        }
        for idx, qi in enumerate((14, 15, 16))
    ]

    q18_on_p4 = sq_14_16[-1]["y"] < 35.0
    if q18_on_p4:
        bl4 = detect_all_parens_blanks(g4, (12, 92), (50.0, 82.0))
        assert len(bl4) >= 2, f"HSK1 L{lnum} p{p0+4} expected 2+ blanks, got {bl4}"
        b17, b18 = bl4[-2], bl4[-1]
        p4_overlays.append({"questionId": f"hsk1-l{lnum}-q17", "infoPos": safe_q_info_pos(rgb4, 92.0, b17["yc"]), "kind": "blank_pick", "boxRect": {k: b17[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C"]})
        p4_overlays.append({"questionId": f"hsk1-l{lnum}-q18", "infoPos": safe_q_info_pos(rgb4, 92.0, b18["yc"]), "kind": "blank_pick", "boxRect": {k: b18[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C"]})
        p4_badge = f"Trang {p0+4} · Đọc Phần 2 (Câu 14–16) & Phần 3 (Câu 17–18)"
    else:
        bl4 = detect_all_parens_blanks(g4, (12, 92), (72.0, 94.0))
        assert len(bl4) >= 1, f"HSK1 L{lnum} p{p0+4} expected Q17 blank, got {bl4}"
        b17 = bl4[-1]
        p4_overlays.append({"questionId": f"hsk1-l{lnum}-q17", "infoPos": safe_q_info_pos(rgb4, 92.0, b17["yc"]), "kind": "blank_pick", "boxRect": {k: b17[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C"]})
        p4_badge = f"Trang {p0+4} · Đọc Phần 2 (Câu 14–16) & Phần 3 (Câu 17)"

    p4_cfg = {
        "pdfPage": h1_pdf(p0 + 4),
        "printedPage": p0 + 4,
        "skill": "reading",
        "sectionBadge": p4_badge,
        "sectionGuideVi": "Chạm vào ô ☐ chọn câu nối A–D (Câu 14–16) và chạm dấu ngoặc ( ) để chọn từ A/B/C điền vào chỗ trống.",
        "questionOverlays": p4_overlays,
    }
    apply_smart_crop(rgb4, p4_cfg)
    pages.append(p4_cfg)

    # Exam page +5 (optional Q18 blank + Q19-20 text MCQ)
    rgb5, g5 = render_page(d1, h1_pdf(p0 + 5))
    p5_overlays = []
    if not q18_on_p4:
        b18 = detect_parens_blank(g5, (12, 92), (8.0, 22.0))
        p5_overlays.append({"questionId": f"hsk1-l{lnum}-q18", "infoPos": safe_q_info_pos(rgb5, 92.0, b18["yc"]), "kind": "blank_pick", "boxRect": {k: b18[k] for k in ("x", "y", "w", "h")}, "pickChoices": ["A", "B", "C"]})

    y_q1920_min = 32.0 if q18_on_p4 else 48.0
    n19_20 = detect_left_qnums_cluster(g5, (7.0, 22.0), (y_q1920_min, 86.0), 6.0, 2)
    assert len(n19_20) >= 2, f"HSK1 L{lnum} p{p0+5} Q19-20 nums: {n19_20}"
    n19, n20 = n19_20[-2], n19_20[-1]
    a190 = round(n19[0] + 4.6, 2)
    a200 = round(n20[0] + 4.6, 2)
    b19_all = find_ink_bands(g5, (64, 90), (n19[1] + 4.0, n20[1] - 3.0), min_px=3)
    b20_all = find_ink_bands(g5, (64, 90), (n20[1] + 4.0, min(90.0, n20[1] + 11.5)), min_px=3)
    assert b19_all and b20_all, f"HSK1 L{lnum} p{p0+5} missing Q19/Q20 bands"
    band19 = (b19_all[0][0] - 0.5, b19_all[-1][1] + 0.4)
    band20 = (b20_all[0][0] - 0.5, b20_all[-1][1] + 0.4)
    c19 = detect_abc_col_splits(g5, band19, [(a190, a190 + 23.0), (a190 + 23.5, a190 + 46.5), (a190 + 47.0, min(92.0, a190 + 72.0))])
    c20 = detect_abc_col_splits(g5, band20, [(a200, a200 + 23.0), (a200 + 23.5, a200 + 46.5), (a200 + 47.0, min(92.0, a200 + 72.0))])
    z19 = detect_text_zone_row(g5, band19, c19)
    z20 = detect_text_zone_row(g5, band20, c20)
    p5_overlays.extend([
        {"questionId": f"hsk1-l{lnum}-q19", "infoPos": safe_q_info_pos(rgb5, max(92.2, z19[-1]["rect"]["x"] + z19[-1]["rect"]["w"] + 2.4), round(z19[0]["rect"]["y"] + z19[0]["rect"]["h"] * 0.5, 2)), "kind": "text_zones", "zones": z19},
        {"questionId": f"hsk1-l{lnum}-q20", "infoPos": safe_q_info_pos(rgb5, max(92.2, z20[-1]["rect"]["x"] + z20[-1]["rect"]["w"] + 2.4), round(z20[0]["rect"]["y"] + z20[0]["rect"]["h"] * 0.5, 2)), "kind": "text_zones", "zones": z20},
    ])
    p5_cfg = {
        "pdfPage": h1_pdf(p0 + 5),
        "printedPage": p0 + 5,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+5} · Đọc Phần 4 (Câu 19–20)" if q18_on_p4 else f"Trang {p0+5} · Đọc Phần 3 (Câu 18) & Phần 4 (Câu 19–20)",
        "sectionGuideVi": 'Chọn đáp án A/B/C đúng nhất cho câu đọc hiểu, sau đó bấm "Kiểm tra & Nộp bài" ở cuối trang.',
        "questionOverlays": p5_overlays,
    }
    apply_smart_crop(rgb5, p5_cfg)
    pages.append(p5_cfg)
    return pages


def measure_hsk2_lesson(d2, lnum: int, slices_by_id: dict):
    p0 = 3 + 10 * (lnum - 1)
    pages = []

    # p+0 (Q1-2 photo table + Nghe Bài X)
    rgb0, g0 = render_page(d2, h2_pdf(p0))
    h0, v0 = detect_table_grid(g0, (14.0, 19.5), (44.0, 95.0))
    assert len(h0) == 4 and len(v0) == 5, f"HSK2 L{lnum} p{p0} table h={h0} v={v0}"
    sp0 = detect_heading_speaker(g0, (44, 76), (17.5, 22.5))
    p0_cfg = {
        "pdfPage": h2_pdf(p0),
        "printedPage": p0,
        "skill": "listening",
        "sectionBadge": f"Trang {p0:02d} · Nghe Phần 1 (Câu 1–2)",
        "sectionGuideVi": "Bấm ▶ ngay trên loa Phần nghe để phát từ đầu hoặc bấm ▶ bên trái từng câu để nghe đúng câu đó rồi chạm vào ảnh A/B/C.",
        "sectionAudioPins": [{
            "id": f"hsk2-l{lnum:02d}-f1-top",
            "label": f"Nghe Bài {lnum}",
            "align": "left",
            "pos": {"x": sp0[0], "y": sp0[1]},
            "trackMatch": f"第{lnum:02d}课",
            "startSec": slices_by_id["f1-p1"]["startSec"],
            "endSec": slices_by_id["f1-p1"]["endSec"],
        }],
        "questionOverlays": [
            {
                "questionId": f"hsk2-l{lnum}-q{qi}",
                "playPos": {"x": round(v0[0] - 4.0, 2), "y": round((h0[qi] + h0[qi + 1]) * 0.5, 2)},
                "infoPos": safe_q_info_pos(rgb0, round(v0[4] + 3.8, 2), round((h0[qi] + h0[qi + 1]) * 0.5, 2)),
                "kind": "image_zones",
                "zones": [
                    {"key": "A", "rect": inset_cell(v0[1], h0[qi], v0[2], h0[qi + 1])},
                    {"key": "B", "rect": inset_cell(v0[2], h0[qi], v0[3], h0[qi + 1])},
                    {"key": "C", "rect": inset_cell(v0[3], h0[qi], v0[4], h0[qi + 1])},
                ],
            }
            for qi in (1, 2)
        ],
    }
    apply_smart_crop(rgb0, p0_cfg)
    pages.append(p0_cfg)

    # p+1 (Q3 photo table + Nghe Phần 2 + Q4-6 squares)
    rgb1, g1 = render_page(d2, h2_pdf(p0 + 1))
    h1, v1 = detect_table_grid(g1, (8.0, 14.0), (5.5, 26.5))
    assert len(h1) == 2 and len(v1) == 5, f"HSK2 L{lnum} p{p0+1} table h={h1} v={v1}"
    sq1 = detect_hollow_squares(g1, 76, 94, 74, 92)[-3:]
    assert len(sq1) == 3, f"HSK2 L{lnum} p{p0+1} Q4-6 squares: {sq1}"
    sp1 = detect_heading_speaker(g1, (38, 66), (25.0, 33.5))
    sp1x, sp1y = nudge_pill_to_whitespace(rgb1, round(sp1[0] + 0.8, 2), sp1[1])
    n46 = detect_left_numbers_in_band(g1, (6, 13), (76, 91), 2.5)[-3:]
    q46_overlays = [
        {
            "questionId": f"hsk2-l{lnum}-q3",
            "playPos": {"x": round(v1[0] - 3.6, 2), "y": round((h1[0] + h1[1]) * 0.5, 2)},
            "infoPos": safe_q_info_pos(rgb1, round(v1[4] + 4.4, 2), round((h1[0] + h1[1]) * 0.5, 2)),
            "kind": "image_zones",
            "zones": [
                {"key": "A", "rect": inset_cell(v1[1], h1[0], v1[2], h1[1])},
                {"key": "B", "rect": inset_cell(v1[2], h1[0], v1[3], h1[1])},
                {"key": "C", "rect": inset_cell(v1[3], h1[0], v1[4], h1[1])},
            ],
        }
    ]
    for idx, qi in enumerate((4, 5, 6)):
        sq = sq1[idx]
        px = n46[idx][0] - 3.5 if idx < len(n46) else 4.6
        q46_overlays.append({
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "playPos": {"x": round(px, 2), "y": sq["yc"]},
            "infoPos": safe_q_info_pos(rgb1, round(sq["x"] - 4.8, 2), sq["yc"], round(sq["x"] + sq["w"] + 2.8, 2)),
            "kind": "square_box",
            "boxRect": {k: sq[k] for k in ("x", "y", "w", "h")},
            "pickChoices": ["A", "B", "C", "D"],
        })
    p1_cfg = {
        "pdfPage": h2_pdf(p0 + 1),
        "printedPage": p0 + 1,
        "skill": "listening",
        "sectionBadge": f"Trang {p0+1:02d} · Nghe Câu 3 & Phần 2 (Câu 4–6)",
        "sectionGuideVi": "Nghe Câu 3 chọn ảnh A/B/C ở trên; sau đó bấm ▶ bên trái Câu 4–6, nghe đối thoại và chạm vào ô vuông ☐ để chọn tranh A–D.",
        "sectionAudioPins": [{
            "id": f"hsk2-l{lnum:02d}-p2",
            "label": "Nghe Phần 2",
            "align": "left",
            "pos": {"x": sp1x, "y": sp1y},
            "trackMatch": f"第{lnum:02d}课",
            "startSec": slices_by_id["p2"]["startSec"],
            "endSec": slices_by_id["p2"]["endSec"],
        }],
        "questionOverlays": q46_overlays,
    }
    apply_smart_crop(rgb1, p1_cfg)
    pages.append(p1_cfg)

    # p+2 (Nghe Phần 3 + Q7-10 text MCQ)
    rgb2, g2 = render_page(d2, h2_pdf(p0 + 2))
    sp2 = detect_heading_speaker(g2, (38, 72), (7.5, 11.5))
    n7_10 = detect_left_qnums_cluster(g2, (7.0, 22.0), (40.0, 82.0), 3.0, 4)[-4:]
    assert len(n7_10) == 4, f"HSK2 L{lnum} p{p0+2} Q7-10 nums: {n7_10}"
    q7_10_ovs = []
    for idx, qi in enumerate((7, 8, 9, 10)):
        ny = n7_10[idx][1]
        a70 = round(n7_10[idx][0] + 4.8, 2)
        prev_mid = (ny - 2.6) if idx == 0 else ((n7_10[idx - 1][1] + ny) * 0.5 - 0.2)
        next_mid = (ny + 2.3) if idx == 3 else ((ny + n7_10[idx + 1][1]) * 0.5 - 0.3)
        band = (round(prev_mid, 2), round(next_mid, 2))
        cols = detect_abc_col_splits(g2, band, [(a70, a70 + 23.0), (a70 + 23.5, a70 + 47.0), (a70 + 47.5, min(92.0, a70 + 72.0))])
        zs = detect_text_zone_row(g2, band, cols)
        c_right = zs[-1]["rect"]["x"] + zs[-1]["rect"]["w"]
        q7_10_ovs.append({
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "playPos": {"x": round(n7_10[idx][0] - 4.2, 2), "y": ny},
            "infoPos": safe_q_info_pos(rgb2, max(92.8, round(c_right + 2.4, 2)), ny, round(c_right + 2.2, 2)),
            "kind": "text_zones",
            "zones": zs,
        })
    p2_cfg = {
        "pdfPage": h2_pdf(p0 + 2),
        "printedPage": p0 + 2,
        "skill": "listening",
        "sectionBadge": f"Trang {p0+2:02d} · Nghe Phần 3 (Câu 7–10)",
        "sectionGuideVi": "Bấm ▶ cạnh từng câu 7–10 để nghe hội thoại 2 lượt rồi chạm trực tiếp vào đáp án A, B hoặc C in trên trang.",
        "sectionAudioPins": [{
            "id": f"hsk2-l{lnum:02d}-p3",
            "label": "Nghe Phần 3",
            "align": "left",
            "pos": {"x": sp2[0], "y": sp2[1]},
            "trackMatch": f"第{lnum:02d}课",
            "startSec": slices_by_id["p3"]["startSec"],
            "endSec": slices_by_id["p3"]["endSec"],
        }],
        "questionOverlays": q7_10_ovs,
    }
    apply_smart_crop(rgb2, p2_cfg)
    pages.append(p2_cfg)

    # p+3 (Q11-13 squares)
    rgb3, g3 = render_page(d2, h2_pdf(p0 + 3))
    sq3 = detect_hollow_squares(g3, 76, 94, 52, 82)[-3:]
    assert len(sq3) == 3, f"HSK2 L{lnum} p{p0+3} Q11-13 squares: {sq3}"
    p3_cfg = {
        "pdfPage": h2_pdf(p0 + 3),
        "printedPage": p0 + 3,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+3:02d} · Đọc Phần 1 (Câu 11–13)",
        "sectionGuideVi": "Đọc từng câu 11–13 và chạm vào ô vuông ☐ để ghép với ảnh A–D. Bấm 💬 ở cạnh mỗi câu nếu cần xem Vietsub nhanh.",
        "questionOverlays": [
            {
                "questionId": f"hsk2-l{lnum}-q{qi}",
                "infoPos": safe_q_info_pos(rgb3, round(sq3[idx]["x"] - 4.8, 2), sq3[idx]["yc"], round(sq3[idx]["x"] + sq3[idx]["w"] + 3.8, 2)),
                "kind": "square_box",
                "boxRect": {k: sq3[idx][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            }
            for idx, qi in enumerate((11, 12, 13))
        ],
    }
    apply_smart_crop(rgb3, p3_cfg)
    pages.append(p3_cfg)

    # p+4 (Q14-17 blanks)
    rgb4, g4 = render_page(d2, h2_pdf(p0 + 4))
    n14_17 = detect_left_qnums_cluster(g4, (7.0, 20.0), (30.0, 78.0), 3.0, 4)[-4:]
    assert len(n14_17) == 4, f"HSK2 L{lnum} p{p0+4} Q14-17 nums: {n14_17}"
    q14_17_ovs = []
    for idx, qi in enumerate((14, 15, 16, 17)):
        ny = n14_17[idx][1]
        y_hi = (n14_17[idx + 1][1] - 2.2) if idx < 3 else min(88.0, ny + 9.0)
        b = detect_parens_blank(g4, (12, 92), (ny - 2.4, y_hi))
        q14_17_ovs.append({
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "infoPos": safe_q_info_pos(rgb4, 93.2, b["yc"], 95.5),
            "kind": "blank_pick",
            "boxRect": {k: b[k] for k in ("x", "y", "w", "h")},
            "pickChoices": ["A", "B", "C", "D"],
        })
    p4_cfg = {
        "pdfPage": h2_pdf(p0 + 4),
        "printedPage": p0 + 4,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+4:02d} · Đọc Phần 2 (Câu 14–17)",
        "sectionGuideVi": "Chạm thẳng vào dấu ngoặc ( ) trên từng câu 14–17 để chọn từ A/B/C/D phù hợp.",
        "questionOverlays": q14_17_ovs,
    }
    apply_smart_crop(rgb4, p4_cfg)
    pages.append(p4_cfg)

    # p+5 (Q18-21 squares)
    rgb5, g5 = render_page(d2, h2_pdf(p0 + 5))
    sq5 = detect_hollow_squares(g5, 76, 94, 42, 86)[-4:]
    assert len(sq5) == 4, f"HSK2 L{lnum} p{p0+5} Q18-21 squares: {sq5}"
    p5_cfg = {
        "pdfPage": h2_pdf(p0 + 5),
        "printedPage": p0 + 5,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+5:02d} · Đọc Phần 3 (Câu 18–21)",
        "sectionGuideVi": "Đọc các câu đáp A–D bên trên rồi chạm vào ô vuông ☐ bên cạnh câu hỏi 18–21 để ghép cặp hỏi–đáp.",
        "questionOverlays": [
            {
                "questionId": f"hsk2-l{lnum}-q{qi}",
                "infoPos": safe_q_info_pos(rgb5, round(sq5[idx]["x"] - 4.8, 2), sq5[idx]["yc"], round(sq5[idx]["x"] + sq5[idx]["w"] + 2.6, 2)),
                "kind": "square_box",
                "boxRect": {k: sq5[idx][k] for k in ("x", "y", "w", "h")},
                "pickChoices": ["A", "B", "C", "D"],
            }
            for idx, qi in enumerate((18, 19, 20, 21))
        ],
    }
    apply_smart_crop(rgb5, p5_cfg)
    pages.append(p5_cfg)

    # p+6 (Q22-24 passage MCQ)
    rgb6, g6 = render_page(d2, h2_pdf(p0 + 6))
    n22_24 = detect_left_qnums_cluster(g6, (7.0, 20.0), (32.0, 88.0), 6.0, 3)[-3:]
    assert len(n22_24) == 3, f"HSK2 L{lnum} p{p0+6} Q22-24 nums: {n22_24}"
    q22_24_ovs = []
    for idx, qi in enumerate((22, 23, 24)):
        ny = n22_24[idx][1]
        a220 = round(n22_24[idx][0] + 3.8, 2)
        y_end = (n22_24[idx + 1][1] - 3.0) if idx < 2 else 93.5
        bands = find_ink_bands(g6, (58, 90), (ny + 3.5, y_end), min_px=3)
        real_bands = [b for b in bands if (b[1] - b[0]) >= 0.85] or bands
        assert real_bands, f"HSK2 L{lnum} p{p0+6} Q{qi} no bands"
        opt_band = (real_bands[-1][0] - 0.45, real_bands[-1][1] + 0.4)
        cols = detect_abc_col_splits(g6, opt_band, [(a220, a220 + 23.5), (a220 + 24.0, a220 + 48.0), (a220 + 48.5, min(91.0, a220 + 73.5))])
        zs = detect_text_zone_row(g6, opt_band, cols)
        c_right = zs[-1]["rect"]["x"] + zs[-1]["rect"]["w"]
        q22_24_ovs.append({
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "infoPos": safe_q_info_pos(rgb6, max(92.2, round(c_right + 2.4, 2)), round(zs[0]["rect"]["y"] + zs[0]["rect"]["h"] * 0.5, 2)),
            "kind": "text_zones",
            "zones": zs,
        })
    p6_cfg = {
        "pdfPage": h2_pdf(p0 + 6),
        "printedPage": p0 + 6,
        "skill": "reading",
        "sectionBadge": f"Trang {p0+6:02d} · Đọc hiểu đoạn ngắn (Câu 22–24)",
        "sectionGuideVi": "Đọc đoạn văn ngắn và câu hỏi ★ rồi chạm chọn trực tiếp đáp án A, B hoặc C in trên trang.",
        "questionOverlays": q22_24_ovs,
    }
    apply_smart_crop(rgb6, p6_cfg)
    pages.append(p6_cfg)

    # p+7 (Q25-27 squares + Q28-30 Hanzi blanks)
    rgb7, g7 = render_page(d2, h2_pdf(p0 + 7))
    sq7 = detect_hollow_squares(g7, 74, 95, 34, 65)[-3:]
    assert len(sq7) == 3, f"HSK2 L{lnum} p{p0+7} Q25-27 squares: {sq7}"
    n28_30 = detect_left_qnums_cluster(g7, (6.5, 20.0), (78.0, 93.8), 2.5, 3)[-3:]
    assert len(n28_30) == 3, f"HSK2 L{lnum} p{p0+7} Q28-30 nums: {n28_30}"
    p7_ovs = [
        {
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "infoPos": safe_q_info_pos(rgb7, round(sq7[idx]["x"] - 4.8, 2), sq7[idx]["yc"], round(sq7[idx]["x"] + sq7[idx]["w"] + 2.6, 2)),
            "kind": "square_box",
            "boxRect": {k: sq7[idx][k] for k in ("x", "y", "w", "h")},
            "pickChoices": ["A", "B", "C", "D"],
        }
        for idx, qi in enumerate((25, 26, 27))
    ]
    for idx, qi in enumerate((28, 29, 30)):
        ny = n28_30[idx][1]
        y_hi = min(95.5, ny + 1.4) if idx == 2 else min(n28_30[idx + 1][1] - 2.8, ny + 1.4)
        b = detect_parens_blank(g7, (12, 90), (ny - 3.0, y_hi))
        p7_ovs.append({
            "questionId": f"hsk2-l{lnum}-q{qi}",
            "infoPos": safe_q_info_pos(rgb7, 92.0, b["yc"]),
            "kind": "blank_input",
            "boxRect": {k: b[k] for k in ("x", "y", "w", "h")},
        })
    p7_cfg = {
        "pdfPage": h2_pdf(p0 + 7),
        "printedPage": p0 + 7,
        "skill": "writing",
        "sectionBadge": f"Trang {p0+7:02d} · Phần Viết (Câu 25–30)",
        "sectionGuideVi": "Câu 25–27: chạm ô vuông ☐ ghép bộ thủ (A–D). Câu 28–30: bấm trực tiếp vào khoảng trống ( ) trên sách để gõ chữ Hán theo Pinyin.",
        "questionOverlays": p7_ovs,
    }
    apply_smart_crop(rgb7, p7_cfg)
    pages.append(p7_cfg)

    return pages


def render_proof_and_packet(lkey: str, doc, pages: list, audio_slices: list):
    # Render annotated 2x thumbnails for visual verification + high-res author packet
    pdir = os.path.join(PACKETS_DIR, lkey)
    os.makedirs(pdir, exist_ok=True)
    proof_imgs = []
    packet_imgs = []
    for pcfg in pages:
        rgb, _ = render_page(doc, pcfg["pdfPage"])
        # Save clean high-res unannotated scan for authoring agent (resized crisp ~850x1200)
        im_clean = Image.fromarray(rgb)
        packet_imgs.append((pcfg["printedPage"], im_clean))

        im = im_clean.copy()
        H, W = im.height, im.width
        dr = ImageDraw.Draw(im)
        for sp in pcfg.get("sectionAudioPins", []):
            x, y = sp["pos"]["x"] / 100.0 * W, sp["pos"]["y"] / 100.0 * H
            dr.rectangle([x, y - 14, x + 130, y + 14], outline=(185, 28, 28), width=3)
        for pp in pcfg.get("practicePins", []):
            px, py = pp["playPos"]["x"] / 100.0 * W, pp["playPos"]["y"] / 100.0 * H
            ix, iy = pp["infoPos"]["x"] / 100.0 * W, pp["infoPos"]["y"] / 100.0 * H
            dr.ellipse([px - 14, py - 14, px + 14, py + 14], outline=(185, 28, 28), width=3)
            dr.ellipse([ix - 14, iy - 14, ix + 14, iy + 14], outline=(217, 119, 6), width=3)
        for qov in pcfg.get("questionOverlays", []):
            if "playPos" in qov:
                px, py = qov["playPos"]["x"] / 100.0 * W, qov["playPos"]["y"] / 100.0 * H
                dr.ellipse([px - 14, py - 14, px + 14, py + 14], outline=(185, 28, 28), width=3)
            if qov.get("infoPos"):
                ix, iy = qov["infoPos"]["x"] / 100.0 * W, qov["infoPos"]["y"] / 100.0 * H
                dr.ellipse([ix - 14, iy - 14, ix + 14, iy + 14], outline=(217, 119, 6), width=3)
            for z in qov.get("zones", []):
                r = z["rect"]
                dr.rectangle([r["x"] / 100.0 * W, r["y"] / 100.0 * H, (r["x"] + r["w"]) / 100.0 * W, (r["y"] + r["h"]) / 100.0 * H], outline=(22, 163, 74), width=3)
            if "boxRect" in qov:
                br = qov["boxRect"]
                col = (37, 99, 235) if qov["kind"] in ("blank_pick", "blank_input") else (220, 38, 38)
                dr.rectangle([br["x"] / 100.0 * W, br["y"] / 100.0 * H, (br["x"] + br["w"]) / 100.0 * W, (br["y"] + br["h"]) / 100.0 * H], outline=col, width=2)
        if pcfg.get("cropY"):
            cy_t = int(pcfg["cropY"]["top"] / 100.0 * H)
            cy_b = int(pcfg["cropY"]["bottom"] / 100.0 * H)
            for x0 in range(0, W, 24):
                dr.line([(x0, cy_t), (min(W, x0 + 12), cy_t)], fill=(2, 132, 199), width=4)
                dr.line([(x0, cy_b), (min(W, x0 + 12), cy_b)], fill=(2, 132, 199), width=4)
        proof_imgs.append(im)

    # Save proof grid
    cols = min(4, len(proof_imgs))
    rows = (len(proof_imgs) + cols - 1) // cols
    pw, ph = 560, 790
    pgrid = Image.new("RGB", (cols * pw, rows * ph), (245, 245, 244))
    for i, pim in enumerate(proof_imgs):
        pgrid.paste(pim.resize((pw, ph), Image.Resampling.LANCZOS), ((i % cols) * pw, (i // cols) * ph))
    pgrid.save(os.path.join(PROOF_DIR, f"{lkey}.png"))

    # Save authoring packet sheets (max 4 pages per PNG at readable 820x1150 each)
    for chunk_idx in range(0, len(packet_imgs), 4):
        chunk = packet_imgs[chunk_idx : chunk_idx + 4]
        cw, ch = 820, 1150
        c_cols = min(2, len(chunk))
        c_rows = (len(chunk) + c_cols - 1) // c_cols
        csheet = Image.new("RGB", (c_cols * cw, c_rows * ch), (255, 255, 255))
        for j, (prp, cim) in enumerate(chunk):
            r = cim.resize((cw, ch), Image.Resampling.LANCZOS)
            dr = ImageDraw.Draw(r)
            dr.rectangle([0, 0, 140, 28], fill=(185, 28, 28))
            dr.text((8, 6), f"Page {prp:03d}", fill=(255, 255, 255))
            csheet.paste(r, ((j % c_cols) * cw, (j // c_cols) * ch))
        csheet.save(os.path.join(pdir, f"pages_{chunk_idx // 4 + 1}.png"))

    with open(os.path.join(pdir, "context.json"), "w", encoding="utf-8") as f:
        json.dump({"lessonKey": lkey, "audioSlices": audio_slices}, f, ensure_ascii=False, indent=2)


def main():
    with open(AUDIO_REPORT, "r", encoding="utf-8") as f:
        audio_data = json.load(f)

    d1 = fitz.open(HSK1_PDF)
    d2 = fitz.open(HSK2_PDF)

    HSK1_LESSONS_META = [
        (1, "AI小语，你好！", "Xin chào AI Tiểu Ngữ!", [], 0),
        (2, "我叫李文", "Mình tên là Lý Văn", [], 0),
        (3, "我是中国人", "Tôi là người Trung Quốc", [], 0),
        (4, "我有两个孩子", "Tôi có hai người con", [], 16),
        (5, "今天我休息", "Hôm nay tôi được nghỉ", [], 25),
        (6, "你的手机号是多少？", "Số điện thoại của bạn là bao nhiêu?", [], 33),
        (7, "我晚上六点半下班", "Tôi tan làm lúc sáu rưỡi tối", [], 42),
        (8, "我爸爸也在医院工作", "Bố tôi cũng làm việc ở bệnh viện", [50], 51),
        (9, "我明天上午在学校学习", "Sáng mai tôi học ở trường", [58, 59], 60),
        (10, "这儿的苹果真便宜", "Táo ở đây rẻ thật đấy!", [67, 68], 69),
        (11, "我读大学呢", "Tôi đang học đại học", [76, 77], 78),
        (12, "昨天下雪了", "Hôm qua tuyết rơi rồi", [85, 86], 87),
        (13, "请给我一杯茶", "Xin cho tôi một cốc trà", [95], 96),
        (14, "我看了一个电影", "Tôi đã xem một bộ phim", [103, 104], 105),
        (15, "大兴机场见", "Hẹn gặp ở sân bay Đại Hưng!", [113], 114),
    ]

    all_overlays = {}
    total_pages = 0

    for lnum, tzh, tvi, wpages, p0 in HSK1_LESSONS_META:
        lkey = f"hsk1-l{lnum:02d}"
        slices_list = audio_data["lessons"][lkey]
        slices_by_id = {s["id"]: s for s in slices_list}
        if lnum <= 3:
            pages = measure_hsk1_f1_pages(d1, lnum, None, slices_by_id)
        else:
            pages = measure_hsk1_exam_lesson(d1, lnum, p0, wpages, slices_by_id)
        pr_min, pr_max = pages[0]["printedPage"], pages[-1]["printedPage"]
        cfg = {
            "key": f"6adadba969897b0002482ca5:{lnum}",
            "courseId": "6adadba969897b0002482ca5",
            "lessonNum": lnum,
            "titleVi": f"Bài {lnum}: {tzh} — Sách bài tập trang {pr_min:02d}–{pr_max:02d}",
            "pages": pages,
        }
        all_overlays[lkey] = cfg
        render_proof_and_packet(lkey, d1, pages, slices_list)
        total_pages += len(pages)
        print(f"[METROLOGY 30] PASS {lkey} ({len(pages)} pages)")

    HSK2_TITLES = {
        1: "她请我们吃了北京烤鸭", 2: "还是打车去北大吧", 3: "我想西安旅游",
        4: "你穿红色的很好看", 5: "第一次去中国朋友家", 6: "小雪生日快乐",
        7: "他篮球打得很好", 8: "虽然你忘了，但是我记得", 9: "我去买杯奶茶",
        10: "就要考试了", 11: "我最喜欢吃中国菜", 12: "这里比北京冷多了",
        13: "我们爱上中文课", 14: "一个人过年多没意思啊", 15: "我想再去一次中国",
    }

    for lnum in range(1, 16):
        lkey = f"hsk2-l{lnum:02d}"
        slices_list = audio_data["lessons"][lkey]
        slices_by_id = {s["id"]: s for s in slices_list}
        pages = measure_hsk2_lesson(d2, lnum, slices_by_id)
        pr_min, pr_max = pages[0]["printedPage"], pages[-1]["printedPage"]
        cfg = {
            "key": f"6af2d9719a8b000002ad4bc0:{lnum}",
            "courseId": "6af2d9719a8b000002ad4bc0",
            "lessonNum": lnum,
            "titleVi": f"Bài {lnum}: {HSK2_TITLES[lnum]} — Sách bài tập trang {pr_min:02d}–{pr_max:02d}",
            "pages": pages,
        }
        all_overlays[lkey] = cfg
        render_proof_and_packet(lkey, d2, pages, slices_list)
        total_pages += len(pages)
        print(f"[METROLOGY 30] PASS {lkey} ({len(pages)} pages)")

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(all_overlays, f, ensure_ascii=False, indent=2)

    print(f"[METROLOGY 30] COMPLETE: 30 lessons, {total_pages} pages -> {OUT_JSON}")


if __name__ == "__main__":
    main()
