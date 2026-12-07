import json
import os
import re
import cv2
import fitz
import numpy as np

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
BUNDLES_DIR = os.path.join(
    ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons"
)
PDF_PATHS = {
    "hsk1": os.path.join(ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf"),
    "hsk2": os.path.join(ROOT, "assets", "hsk2", "docs", "HSK2_SBT.pdf"),
    "hsk3": os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SBT.pdf"),
}

BAR_H = 1.5
_doc_cache: dict[str, fitz.Document] = {}
_gray_cache: dict[tuple[str, int], np.ndarray] = {}


def get_gray(book: str, pdf_page: int) -> np.ndarray:
    key = (book, pdf_page)
    if key not in _gray_cache:
        if book not in _doc_cache:
            _doc_cache[book] = fitz.open(PDF_PATHS[book])
        pix = _doc_cache[book][pdf_page - 1].get_pixmap(
            matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB
        )
        rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
        _gray_cache[key] = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return _gray_cache[key]


def clamp_rect(x: float, y: float, w: float, h: float, crop_y: dict | None) -> dict:
    ctop = float((crop_y or {}).get("top", 0.5))
    cbot = float((crop_y or {}).get("bottom", 99.5))
    x = max(1.0, min(97.0, round(float(x), 2)))
    w = max(2.0, min(98.5 - x, round(float(w), 2)))
    h = max(1.0, min(3.2, round(float(h), 2)))
    min_y = max(0.5, ctop + 0.35)
    max_top = max(min_y, cbot - 0.35 - h)
    y = max(min_y, min(max_top, round(float(y), 2)))
    return {"x": x, "y": y, "w": w, "h": h}


def ink_density(gray: np.ndarray, x0_p: float, x1_p: float, bar_y_p: float) -> float:
    H, W = gray.shape
    x0 = max(0, min(W - 1, int(x0_p / 100.0 * W)))
    x1 = max(x0 + 2, min(W, int(x1_p / 100.0 * W)))
    yb = max(2, min(H - 3, int(bar_y_p / 100.0 * H)))
    strip = gray[yb - 2 : yb + 3, x0:x1] < 175
    return float(strip.mean()) if strip.size else 0.0


def find_clean_bar_y(
    gray: np.ndarray,
    x0_p: float,
    x1_p: float,
    base_y_p: float,
    max_y_p: float,
    scan_window: float = 1.2,
) -> float:
    """Scan slightly around base_y_p to find a clean horizontal white gutter (<1.0% dark ink)."""
    H, W = gray.shape
    x0 = max(0, min(W - 1, int(x0_p / 100.0 * W)))
    x1 = max(x0 + 4, min(W, int(x1_p / 100.0 * W)))
    low_y = max(base_y_p, 1.0)
    upper_y = min(max_y_p, base_y_p + scan_window)
    y_start = max(2, min(H - 4, int(low_y / 100.0 * H)))
    y_end = max(y_start + 1, min(H - 3, int(upper_y / 100.0 * H)))

    best_y = y_start
    best_dens = 1.0
    for yb in range(y_start, y_end + 1):
        dens = float((gray[yb - 2 : yb + 3, x0:x1] < 175).mean())
        if dens < 0.008:
            return round(yb / float(H) * 100.0, 2)
        if dens < best_dens:
            best_dens = dens
            best_y = yb
    return round(best_y / float(H) * 100.0, 2)


def measure_prompt_ink_box(
    gray: np.ndarray,
    x0_p: float,
    x1_p: float,
    y0_p: float,
    y1_p: float,
) -> tuple[float, float, float] | None:
    """Find ink bounding box [rx0, rx1, bottom_y] inside ROI (percent coords)."""
    H, W = gray.shape
    x0 = max(0, min(W - 2, int(x0_p / 100.0 * W)))
    x1 = max(x0 + 4, min(W, int(x1_p / 100.0 * W)))
    y0 = max(0, min(H - 2, int(y0_p / 100.0 * H)))
    y1 = max(y0 + 4, min(H, int(y1_p / 100.0 * H)))

    roi = gray[y0:y1, x0:x1] < 185
    row_sums = roi.sum(axis=1)
    ink_rows = np.where(row_sums >= 2)[0]
    if len(ink_rows) == 0:
        return None
    col_sums = roi[ink_rows[0] : ink_rows[-1] + 1, :].sum(axis=0)
    ink_cols = np.where(col_sums >= 1)[0]
    if len(ink_cols) == 0:
        return None

    rx0 = float(x0 + int(ink_cols[0])) / W * 100.0
    rx1 = float(x0 + int(ink_cols[-1])) / W * 100.0
    bot_y = float(y0 + int(ink_rows[-1]) + 1) / H * 100.0
    return round(rx0, 2), round(rx1, 2), round(bot_y, 2)


def detect_heading_bottom(
    gray: np.ndarray,
    x0_p: float,
    x1_p: float,
    y_start_p: float,
    y_cap_p: float,
) -> tuple[float, float, float]:
    """Detect only the 1-2 line prompt heading directly beside a section pin, stopping at first big white gap."""
    H, W = gray.shape
    x0 = max(0, min(W - 4, int(x0_p / 100.0 * W)))
    x1 = max(x0 + 10, min(W, int(x1_p / 100.0 * W)))
    y0 = max(0, min(H - 4, int(y_start_p / 100.0 * H)))
    y1 = max(y0 + 8, min(H, int(y_cap_p / 100.0 * H)))

    roi = gray[y0:y1, x0:x1] < 185
    row_sums = roi.sum(axis=1)
    # Build contiguous ink bands (gaps <= 3px merged; stop once we pass min heading height + find >=0.9% white gap)
    bands = []
    in_b = False
    st = 0
    for r, cnt in enumerate(row_sums):
        if cnt >= 3 and not in_b:
            in_b = True
            st = r
        elif cnt < 3 and in_b:
            bands.append([st, r])
            in_b = False
    if in_b:
        bands.append([st, len(row_sums)])

    if not bands:
        return round(x0_p, 2), round(min(x1_p, x0_p + 42.0), 2), round(y_start_p + 2.5, 2)

    # Group contiguous heading bands (gap < 0.95% H); stop if we cross 1.2%+ gap after first heading
    gap_thresh_px = max(10, int(0.0095 * H))
    chosen_end = bands[0][1]
    chosen_start = bands[0][0]
    for b in bands[1:]:
        gap = b[0] - chosen_end
        total_h_p = float(b[1] - chosen_start) / H * 100.0
        if gap > gap_thresh_px or total_h_p > 5.4:
            break
        chosen_end = b[1]

    sub = roi[chosen_start:chosen_end, :]
    cols = np.where(sub.sum(axis=0) >= 1)[0]
    rx0 = float(x0 + int(cols[0])) / W * 100.0 if len(cols) else x0_p
    rx1 = float(x0 + int(cols[-1])) / W * 100.0 if len(cols) else min(x1_p, x0_p + 45.0)
    rx1 = min(rx1 + 0.5, rx0 + 52.0)
    rx1 = max(rx1, rx0 + 24.0)
    bot_y = float(y0 + chosen_end) / H * 100.0
    return round(max(x0_p - 0.3, rx0 - 0.3), 2), round(min(86.0, rx1), 2), round(bot_y, 2)


def get_page_forbidden_rects(pg: dict) -> list[tuple[float, float, float, float]]:
    rects = []
    for ov in pg.get("questionOverlays", []):
        if ov.get("boxRect"):
            r = ov["boxRect"]
            rects.append((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
        if ov.get("inputRect"):
            r = ov["inputRect"]
            rects.append((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
        for z in ov.get("zones") or []:
            r = z["rect"]
            rects.append((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
    return rects


def overlaps_any(rc: dict, forbidden: list[tuple[float, float, float, float]], pad: float = 0.2) -> bool:
    cx1, cy1 = rc["x"], rc["y"]
    cx2, cy2 = rc["x"] + rc["w"], rc["y"] + rc["h"]
    for qx1, qy1, qx2, qy2 in forbidden:
        if cx1 < qx2 + pad and cx2 > qx1 - pad and cy1 < qy2 + pad and cy2 > qy1 - pad:
            return True
    return False


def build_question_cue(pg: dict, ov: dict, q: dict, gray: np.ndarray, forbidden: list) -> dict | None:
    sl = q.get("audioSlice")
    if not sl or not sl.get("trackMatch"):
        return None
    t0 = float(sl.get("startSec", 0.0))
    t1 = float(sl.get("endSec", 0.0))
    if t1 <= t0 + 0.1:
        return None

    crop_y = pg.get("cropY")
    ctop = float((crop_y or {}).get("top", 0.5))
    cbot = float((crop_y or {}).get("bottom", 99.5))
    kind = ov.get("kind")
    ppos = ov.get("playPos")
    play_x = float(ppos["x"]) if ppos else 10.0
    play_y = float(ppos["y"]) if ppos else None

    zs = ov.get("zones") or []
    bx = ov.get("boxRect") or ov.get("inputRect")

    # Determine horizontal search corridor STRICTLY inside the question number/prompt column
    # and STRICTLY clear of any answer zones/boxes AND clear of the play button circle.
    if zs:
        min_zx = min(z["rect"]["x"] for z in zs)
        min_zy = min(z["rect"]["y"] for z in zs)
        max_zy = max(z["rect"]["y"] + z["rect"]["h"] for z in zs)
        row_mid = (min_zy + max_zy) / 2.0
        y_mid = row_mid if kind == "image_zones" else (play_y if play_y is not None else row_mid)
        if kind == "image_zones" and play_y is not None and abs(play_y - row_mid) >= 2.0:
            x_left = max(5.6, min_zx - 6.0)
            x_right = min_zx - 0.45
        else:
            x_left = play_x + 1.5
            x_right = min_zx - 0.45
            if x_right <= x_left + 1.5:
                x_left = max(12.0, min_zx - 6.5)
                x_right = min_zx - 0.35
        if kind == "image_zones":
            y_search0 = max(ctop + 0.5, y_mid - 1.6)
            y_search1 = min(cbot - 0.5, y_mid + 1.6)
        else:
            # Anchor strictly to this row's own option zones height so adjacent rows are never captured
            y_search0 = max(ctop + 0.4, min_zy - 0.15)
            y_search1 = min(cbot - 0.4, max_zy + 0.15)
    elif bx:
        x_left = play_x + 1.5
        x_right = min(bx["x"] - 0.4, play_x + 12.5)
        if x_right <= x_left + 1.5:
            x_left = max(11.0, bx["x"] - 7.5)
            x_right = bx["x"] - 0.35
        y_search0 = max(ctop + 0.4, bx["y"] - 0.15)
        y_search1 = min(cbot - 0.4, bx["y"] + bx["h"] + 0.15)
    else:
        return None

    is_dense_row = (y_search1 - y_search0) <= 2.6 or kind == "blank_pick"

    # Detect ink bounding box of the printed question number / prompt inside [x_left, x_right]
    ink = measure_prompt_ink_box(gray, x_left, x_right, y_search0, y_search1)
    if ink:
        rx0, rx1, bot_y = ink
        if kind == "blank_pick":
            # Printed prompt word or (N) right before box, strictly <= x_right
            bar_x0 = max(x_left - 0.1, rx0 - 0.2)
            bar_x1 = min(x_right - 0.15, max(bar_x0 + 3.2, rx1 + 0.35))
        elif kind == "image_zones":
            # Inside table number column: keep slim & centered on digit, away from vertical table lines
            num_mid = (rx0 + rx1) / 2.0
            bar_x0 = max(x_left + 0.2, num_mid - 1.8)
            bar_x1 = min(x_right - 0.5, num_mid + 1.8)
        else:
            # Question number column (e.g., '1.', '18.', '(1)'): clean compact width strictly left of options
            bar_x0 = max(x_left - 0.1, rx0 - 0.4)
            target_w = min(6.2, max(3.6, (rx1 - rx0) + 1.8))
            bar_x1 = min(x_right - 0.15, bar_x0 + target_w)
            if bar_x1 - bar_x0 < 3.0:
                bar_x0 = max(x_left - 0.2, bar_x1 - 3.4)
        base_bar_y = bot_y + (0.2 if is_dense_row else (0.65 if kind == "image_zones" else 0.55))
    else:
        bar_x0 = x_left
        bar_x1 = min(x_right - 0.15, x_left + 4.8)
        base_bar_y = (play_y if play_y is not None else (y_search0 + y_search1) / 2.0) + 1.05

    # Stay strictly clear below question number while staying inside row spacing
    row_max_y = min(cbot - 0.35, (base_bar_y + 0.4) if is_dense_row else (base_bar_y + 1.4) if kind != "image_zones" else (cbot - 0.35))
    scan_w = 0.4 if is_dense_row else (1.25 if zs or kind == "square_box" else 1.8)
    bar_y = find_clean_bar_y(gray, bar_x0, bar_x1, base_bar_y, row_max_y, scan_window=scan_w)
    rect = clamp_rect(bar_x0, bar_y - BAR_H, bar_x1 - bar_x0, BAR_H, crop_y)

    # Guarantee zero overlap with any clickable answer widget (trim right edge strictly clear of x_right)
    if overlaps_any(rect, forbidden, pad=0.05):
        right_blockers = [
            qx1
            for (qx1, qy1, qx2, qy2) in forbidden
            if qy1 < rect["y"] + rect["h"] + 0.1 and qy2 > rect["y"] - 0.1 and qx1 > play_x + 2.0
        ]
        if right_blockers:
            safe_x1 = min(right_blockers) - 0.35
            new_x0 = min(rect["x"], max(x_left, safe_x1 - 3.4))
            new_w = max(1.5, min(rect["w"], safe_x1 - new_x0))
            rect = clamp_rect(new_x0, rect["y"], new_w, BAR_H, crop_y)

    text_zh = (q.get("transcriptZh") or q.get("promptZh") or f"第{q['num']}题").strip()
    pinyin = (q.get("transcriptPinyin") or q.get("promptPinyin") or "").strip()
    text_vi = (q.get("transcriptVi") or q.get("promptVi") or q.get("explanationVi") or "").strip()
    return {
        "id": f"{q['id']}-line",
        "trackMatch": sl["trackMatch"],
        "startSec": round(t0, 2),
        "endSec": round(t1, 2),
        "rect": rect,
        "speaker": f"Câu {q['num']}",
        "textZh": text_zh,
        **({"pinyin": pinyin} if (pinyin and pinyin.lower() != text_zh.lower()) else {}),
        "textVi": text_vi,
        "style": "underline",
    }


def build_practice_cues(pg: dict, gray: np.ndarray, forbidden: list) -> list[dict]:
    ppins = sorted(
        [p for p in pg.get("practicePins", []) if p.get("playPos")],
        key=lambda p: (p["playPos"]["y"], p["playPos"]["x"]),
    )
    if not ppins:
        return []

    crop_y = pg.get("cropY")
    ctop = float((crop_y or {}).get("top", 0.5))
    cbot = float((crop_y or {}).get("bottom", 99.5))

    # Identify individual dialogue child pins (-q1, -q2, -q3, -q4) vs parent section headings
    def is_child_dialogue(pin_id: str) -> bool:
        return bool(re.search(r"-q\d+$", pin_id))

    child_pins = [p for p in ppins if is_child_dialogue(p["id"])]
    min_child_start_by_track: dict[str, float] = {}
    for cp in child_pins:
        if cp.get("startSec") is not None:
            tm = cp["trackMatch"]
            val = float(cp["startSec"])
            if tm not in min_child_start_by_track or val < min_child_start_by_track[tm]:
                min_child_start_by_track[tm] = val

    out_cues: list[dict] = []
    # Find min y of any answer zone/box on page to prevent heading cues intruding
    min_qov_y_above = {p["id"]: cbot - 0.5 for p in ppins}
    for p in ppins:
        py = float(p["playPos"]["y"])
        below_qs = [qy1 for (_, qy1, _, _) in forbidden if qy1 > py + 1.5]
        if below_qs:
            min_qov_y_above[p["id"]] = min(below_qs) - 0.5

    for idx, pin in enumerate(ppins):
        pid = pin["id"]
        t0 = pin.get("startSec")
        t1 = pin.get("endSec")
        if t0 is None or t1 is None:
            continue
        t0, t1 = float(t0), float(t1)
        tm = pin["trackMatch"]
        px, py = float(pin["playPos"]["x"]), float(pin["playPos"]["y"])
        num_lbl = (pin.get("numLabel") or f"Mục {idx + 1}").strip()
        zh_lbl = (pin.get("titleZh") or num_lbl).strip()
        vi_lbl = (pin.get("guideVi") or pin.get("titleVi") or "").strip()

        if is_child_dialogue(pid):
            # Dialogue pins on L01 p4 (3 columns at bottom), L02 p8 (2x2 grid), L03 p12 (2x2 grid)
            # Determine if 3-column bottom layout (L01 p4: play_y > 93%) or 2-column inline layout
            if py > 92.0:
                # HSK 1 L01 p4: 3 columns centered around playPos.x (24.44, 49.62, 74.79), pure white below 95%
                bar_x0 = max(12.0, px - 8.5)
                bar_x1 = min(89.0, px + 8.5)
                bar_y = find_clean_bar_y(gray, bar_x0, bar_x1, py + 0.9, cbot - 0.35, scan_window=2.2)
            else:
                # HSK 1 L02 p8 & L03 p12 (2-column dialogues): search right of playPos, limited to column width
                col_limit_x = 46.5 if px < 40.0 else 90.0
                bar_x0 = px + 1.6
                # Each dialogue spans 2 or 3 text+pinyin lines starting at py - 1.2
                # Look for bottom of speaker A+B lines below py + 0.5 up to min(next row y, cbot)
                same_col_next = [
                    float(op["playPos"]["y"])
                    for op in child_pins
                    if op["id"] != pid
                    and float(op["playPos"]["y"]) > py + 2.0
                    and abs(float(op["playPos"]["x"]) - px) < 15.0
                ]
                y_cap = min(same_col_next) - 1.5 if same_col_next else min(cbot - 0.4, py + 5.5)
                # Inspect 30% width cleanly right of play button
                ink = measure_prompt_ink_box(gray, bar_x0, min(col_limit_x, bar_x0 + 26.0), max(ctop + 0.5, py - 1.0), min(y_cap, py + 4.8))
                bot_y = ink[2] if ink else (py + 2.2)
                bar_x1 = min(col_limit_x, bar_x0 + 18.0)
                bar_y = find_clean_bar_y(gray, bar_x0, bar_x1, bot_y + 0.25, cbot - 0.35, scan_window=2.2)

            rect = clamp_rect(bar_x0, bar_y - BAR_H, bar_x1 - bar_x0, BAR_H, crop_y)
            out_cues.append({
                "id": f"{pid}-line",
                "trackMatch": tm,
                "startSec": round(t0, 2),
                "endSec": round(t1, 2),
                "rect": rect,
                "speaker": num_lbl,
                "textZh": zh_lbl,
                "textVi": vi_lbl,
                "style": "underline",
            })
        else:
            # Parent section heading pin: trim endSec before child dialogues if it overlaps (-intro sections)
            eff_end = t1
            if "intro" in pid and tm in min_child_start_by_track:
                eff_end = min(t1, round(min_child_start_by_track[tm] - 0.15, 2))
            if eff_end <= t0 + 0.2:
                continue

            next_pin_ys = [float(op["playPos"]["y"]) for op in ppins if float(op["playPos"]["y"]) > py + 2.0]
            y_cap = min(
                [min_qov_y_above[pid], cbot - 0.5, py + 6.8]
                + ([min(next_pin_ys) - 1.5] if next_pin_ys else [])
            )
            rx0, rx1, bot_y = detect_heading_bottom(
                gray,
                x0_p=max(12.5, px + 3.0),
                x1_p=86.0,
                y_start_p=max(ctop + 0.4, py - 1.4),
                y_cap_p=max(py + 2.2, y_cap),
            )
            bar_y = find_clean_bar_y(gray, rx0, rx1, bot_y + 0.25, min(cbot - 0.35, y_cap + 1.2), scan_window=2.0)
            rect = clamp_rect(rx0, bar_y - BAR_H, rx1 - rx0, BAR_H, crop_y)
            if overlaps_any(rect, forbidden, pad=0.1):
                continue
            out_cues.append({
                "id": f"{pid}-line",
                "trackMatch": tm,
                "startSec": round(t0, 2),
                "endSec": round(eff_end, 2),
                "rect": rect,
                "speaker": num_lbl,
                "textZh": zh_lbl,
                "textVi": vi_lbl,
                "style": "underline",
            })

    return out_cues


def fix_hsk3_example_cues(pg: dict, existing_cues: list[dict], gray: np.ndarray, forbidden: list) -> list[dict]:
    """Keep HSK 3 SBT Ví dụ cues clean, compact (h=1.5%), directly below the example heading / 1st line."""
    crop_y = pg.get("cropY")
    ctop = float((crop_y or {}).get("top", 0.5))
    cbot = float((crop_y or {}).get("bottom", 99.5))
    kept = []
    for c in existing_cues:
        if "-ex" not in c["id"]:
            continue
        r = c["rect"]
        # Shrink tall container cues or multi-line boxes cleanly to 1.5% bar at a zero-ink gutter
        bx0 = max(16.0, float(r["x"]))
        bw = min(22.0, max(12.0, float(r["w"])))
        bx1 = min(85.0, bx0 + bw)
        base_y = float(r["y"]) + float(r["h"])
        # If tall (>2.4%), tighten toward the top label line of the example block
        if float(r["h"]) > 2.4:
            ink = measure_prompt_ink_box(gray, bx0, bx1, max(ctop + 0.4, float(r["y"]) - 0.3), min(cbot - 0.5, float(r["y"]) + 2.3))
            base_y = (ink[2] + 0.25) if ink else (float(r["y"]) + 1.9)
        bar_y = find_clean_bar_y(gray, bx0, bx1, base_y, min(cbot - 0.35, base_y + 1.0), scan_window=0.9)
        rect = clamp_rect(bx0, bar_y - BAR_H, bx1 - bx0, BAR_H, crop_y)
        if not overlaps_any(rect, forbidden, pad=0.1):
            nc = dict(c)
            nc["rect"] = rect
            kept.append(nc)
    return kept


def main():
    files = sorted(
        f
        for f in os.listdir(BUNDLES_DIR)
        if f.endswith(".json") and not f.startswith("hsk3-sgk-")
    )
    assert len(files) == 50, f"Expected 50 SBT + Mock files, found {len(files)}"

    total_cues = 0
    time_overlaps = 0
    dup_rects = 0
    tall_cues = 0
    widget_overlaps = 0
    ink_collisions = []

    for fn in files:
        fp = os.path.join(BUNDLES_DIR, fn)
        data = json.load(open(fp, encoding="utf-8"))
        book = fn.split("-")[0]  # hsk1 | hsk2 | hsk3
        qmap = {
            q["id"]: q
            for sec in data.get("worksheet", {}).get("sections", [])
            for q in sec.get("questions", [])
        }

        for pg in data.get("overlay", {}).get("pages", []):
            pdf_page = int(pg["pdfPage"])
            gray = get_gray(book, pdf_page)
            forbidden = get_page_forbidden_rects(pg)

            existing_cues = pg.get("lineCues", [])
            new_cues: list[dict] = []

            # 1. Per-question audio cues cleanly under question number / prompt
            for ov in pg.get("questionOverlays", []):
                q = qmap.get(ov.get("questionId"))
                if not q:
                    continue
                cue = build_question_cue(pg, ov, q, gray, forbidden)
                if cue:
                    new_cues.append(cue)

            # 2. PracticePins heading & dialogue cues (HSK 1 L01-L07)
            if pg.get("practicePins"):
                new_cues.extend(build_practice_cues(pg, gray, forbidden))

            # 3. HSK 3 SBT Ví dụ cues
            if book == "hsk3" and existing_cues:
                new_cues.extend(fix_hsk3_example_cues(pg, existing_cues, gray, forbidden))

            # Sort deterministically
            new_cues.sort(key=lambda c: (c["trackMatch"], c["startSec"], c["rect"]["y"], c["rect"]["x"]))
            if new_cues:
                pg["lineCues"] = new_cues
            elif "lineCues" in pg:
                del pg["lineCues"]

            # Self-audit per page
            seen_r = set()
            for i, c in enumerate(new_cues):
                total_cues += 1
                rc = c["rect"]
                if rc["h"] > 3.5:
                    tall_cues += 1
                rkey = (round(rc["x"], 1), round(rc["y"], 1), round(rc["w"], 1), round(rc["h"], 1))
                if rkey in seen_r:
                    dup_rects += 1
                seen_r.add(rkey)
                if overlaps_any(rc, forbidden, pad=0.05):
                    widget_overlaps += 1
                for j in range(i + 1, len(new_cues)):
                    c2 = new_cues[j]
                    if c["trackMatch"] == c2["trackMatch"] and c["startSec"] < c2["endSec"] - 0.1 and c2["startSec"] < c["endSec"] - 0.1:
                        time_overlaps += 1
                dens = ink_density(gray, rc["x"], rc["x"] + rc["w"], rc["y"] + rc["h"])
                if dens > 0.015:
                    ink_collisions.append((fn, pg["printedPage"], c["id"], round(dens * 100, 1), rc))

        with open(fp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")

    print(
        f"[SBT PROGRESS BARS FIXED] files={len(files)} total_cues={total_cues} | "
        f"TIME_OVERLAPS={time_overlaps} DUP_RECTS={dup_rects} "
        f"TALL_CUES(>3.5%)={tall_cues} WIDGET_OVERLAPS={widget_overlaps} "
        f"INK_COLLISIONS(>1.5%)={len(ink_collisions)}"
    )
    for row in ink_collisions[:20]:
        print("  INK:", row)


if __name__ == "__main__":
    main()
