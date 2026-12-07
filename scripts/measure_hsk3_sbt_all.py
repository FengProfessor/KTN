import json
import os
import re
import sys
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_all_hsk_overlays import nonwhite_ratio, nudge_pill_to_whitespace, nudge_pin_to_whitespace
from measure_hsk3_sbt import detect_wide_parens_blanks, pct

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
SBT_PDF = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SBT.pdf")
KEYS_JSON = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_official_keys.json"
AUDIO_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sbt_audio_cache.json"
OUT_DIR = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons")
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sbt_all_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)

HSK3_CID = "6b0300000000000000000003"

LESSONS_META = [
    (2, 11, 13, 19, "你们想吃什么就点什么", "Các em muốn ăn món gì thì gọi món đó"),
    (3, 20, 22, 28, "这个小区挺好的", "Khu dân cư này khá tốt"),
    (4, 29, 31, 37, "这家宾馆跟别的都不一样", "Khách sạn này không giống như những khách sạn khác"),
    (5, 38, 40, 46, "这样的照片才好看", "Những bức ảnh như thế này mới đẹp"),
    (6, 47, 50, 56, "高铁上还可以点外卖", "Trên tàu cao tốc vẫn có thể đặt đồ ăn giao tận nơi"),
    (7, 57, 59, 65, "那条裙子比短裤更好看", "Chiếc váy đó đẹp hơn quần soóc"),
    (8, 66, 68, 74, "今天我出院了", "Hôm nay tôi xuất viện rồi"),
    (9, 75, 78, 84, "打不好没关系", "Chơi không tốt cũng không sao"),
    (10, 85, 87, 93, "你明天再把书还给我", "Ngày mai em trả lại sách cho cô nhé"),
    (11, 94, 96, 102, "看来我没办法解决这个问题", "Xem ra em không thể giải quyết vấn đề này"),
    (12, 103, 105, 111, "这个季节天气变化很快", "Thời tiết thay đổi rất nhanh vào mùa này"),
    (13, 112, 114, 120, "我的新邻居来自英国", "Hàng xóm mới của tôi đến từ Vương quốc Anh"),
    (14, 121, 123, 129, "这本书被别人借走了", "Quyển sách này đã bị người khác mượn rồi"),
    (15, 130, 132, 138, "我是半个南京人", "Em cũng là một nửa người Nam Kinh"),
    (16, 139, 141, 147, "我听说有的熊猫出国了", "Con nghe nói có một số con gấu trúc đã ra nước ngoài"),
    (17, 148, 150, 156, "我要多向认真的人学习", "Mình sẽ học hỏi từ những người cẩn thận"),
    (18, 157, 159, 165, "我学会了包饺子", "Cháu đã học được cách gói sủi cảo"),
]


def parse_official_keys(keys_pages: list[str], lesson_num: int):
    raw = keys_pages[lesson_num - 1]
    parts = re.split(r"模拟测练答案", raw, maxsplit=1)
    assert len(parts) == 2, f"L{lesson_num:02d}: missing 模拟测练答案 split"
    voc_part, sim_part = parts[0], parts[1]

    voc_ans = {}
    for m in re.finditer(r"(?m)^\s*([1-5])\s*[\.．]\s*(.+?)\s*$", voc_part):
        ans_raw = m.group(2).strip()
        alts = [x.strip() for x in re.split(r"[/／、,，]", ans_raw) if x.strip()]
        voc_ans[int(m.group(1))] = alts

    # Handle wrapped single-letter lines like "10.\nA" & L07 typo 36->26, 37->27
    sim_clean = re.sub(r"(\d+)\s*[\.．]\s*\n\s*([A-F])\b", r"\1. \2", sim_part)
    sim_ans = {}
    for m in re.finditer(r"(?m)^\s*(\d+)\s*[\.．]\s*([^\r\n]+?)\s*$", sim_clean):
        qn = int(m.group(1))
        val = m.group(2).strip()
        if lesson_num == 7 and qn in (36, 37):
            qn -= 10
        if 1 <= qn <= 27:
            # Strip stray spaces
            sim_ans[qn] = val.replace(" ", "")

    assert len(voc_ans) == 5, f"L{lesson_num:02d} voc_ans={voc_ans}"
    for k in range(1, 28):
        assert k in sim_ans and sim_ans[k], f"L{lesson_num:02d} missing Q{k}: {sim_ans}"
    return voc_ans, sim_ans


def render_rgb(doc, pdf_page: int):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def split_line_into_3_options(gray, by0, by1, x0_limit_px, x1_limit_px):
    H, W = gray.shape
    sub = (gray[by0:by1, x0_limit_px:x1_limit_px] < 192).any(axis=0)
    xs = np.where(sub)[0]
    if len(xs) < 10:
        return None
    s_idx, e_idx = int(xs[0]), int(xs[-1]) + 1
    runs = []
    in_w, ws = False, 0
    for k in range(s_idx, e_idx):
        if not sub[k] and not in_w:
            in_w, ws = True, k
        elif sub[k] and in_w:
            in_w = False
            runs.append((ws, k, k - ws))
    for min_g in (18, 12):
        wide_gaps = [r for r in runs if r[2] >= min_g]
        if len(wide_gaps) >= 2:
            top2 = sorted(sorted(wide_gaps, key=lambda r: -r[2])[:2], key=lambda r: r[0])
            spans = [(s_idx, top2[0][0]), (top2[0][1], top2[1][0]), (top2[1][1], e_idx)]
            zones = []
            ok = True
            for key, (a, b) in zip(["A", "B", "C"], spans):
                if b - a < 8:
                    ok = False
                    break
                ax0, ax1 = x0_limit_px + a, x0_limit_px + b
                s_ink = gray[by0:by1, ax0:ax1] < 192
                rx = np.where(s_ink.sum(axis=0) >= 1)[0]
                ry = np.where(s_ink.sum(axis=1) >= 1)[0]
                if not len(rx) or not len(ry):
                    ok = False
                    break
                zones.append({
                    "key": key,
                    "rect": {
                        "x": pct(max(0, ax0 + int(rx[0]) - 5), W),
                        "y": pct(max(0, by0 + int(ry[0]) - 4), H),
                        "w": pct(int(rx[-1] - rx[0]) + 11, W),
                        "h": pct(int(ry[-1] - ry[0]) + 9, H),
                    },
                })
            if ok and len(zones) == 3:
                return zones
    return None


def detect_sq_flex(gray):
    H, W = gray.shape
    for thresh in (225, 238):
        for closed in (False, True):
            ink = (gray < thresh).astype(np.uint8) * 255
            if closed:
                ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
            contours, _ = cv2.findContours(ink, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
            boxes = []
            for c in contours:
                x, y, w, h = cv2.boundingRect(c)
                xp, yp = x / W * 100.0, y / H * 100.0
                if 72.0 <= xp <= 92.0 and 54.0 <= yp <= 86.0 and 18 <= w <= 58 and 18 <= h <= 58 and 0.78 <= w / h <= 1.28:
                    inner = gray[y + 5 : y + h - 5, x + 5 : x + w - 5]
                    if inner.size > 0 and np.mean(inner > 205) > 0.70:
                        boxes.append({"x": pct(x, W), "y": pct(y, H), "w": pct(w, W), "h": pct(h, H), "yc": pct(y + h * 0.5, H)})
            boxes.sort(key=lambda b: b["y"])
            dedup = []
            for b in boxes:
                if not dedup or abs(b["y"] - dedup[-1]["y"]) > 1.5:
                    dedup.append(b)
            if len(dedup) >= 3:
                return dedup[-3:]
    raise RuntimeError("Could not detect 3 square boxes")


def detect_listenp23(gray):
    H, W = gray.shape
    body_ink = (gray[int(H * 0.25) : int(H * 0.84), int(W * 0.12) : int(W * 0.28)] < 185).any(axis=0)
    xs = np.where(body_ink)[0]
    xm = (int(W * 0.12) + int(xs[0])) / W * 100.0 if len(xs) else 16.0
    prof = (gray[:, int(W * 0.12) : int(W * 0.94)] < 192).sum(axis=1)
    found = []
    ins, st = False, 0
    for r, c in enumerate(prof):
        if c >= 4 and not ins:
            ins, st = True, r
        elif c < 4 and ins:
            if r - st >= 6 and int(H * 0.28) <= st <= int(H * 0.85):
                sub_l = (gray[st:r, int(W * (xm - 0.5) / 100) : int(W * (xm + 3.2) / 100)] < 192).any(axis=0)
                if sub_l.any():
                    sub_num = (gray[st:r, int(W * (xm - 0.5) / 100) : int(W * (xm + 9.0) / 100)] < 192).any(axis=0)
                    ns = np.where(sub_num)[0]
                    a_start_px = None
                    in_w, ws = False, 0
                    for k in range(int(ns[0]), len(sub_num)):
                        if not sub_num[k] and not in_w:
                            in_w, ws = True, k
                        elif sub_num[k] and in_w:
                            in_w = False
                            if k - ws >= 12:
                                a_start_px = int(W * (xm - 0.5) / 100) + k - 2
                                break
                    if a_start_px is not None:
                        zones = split_line_into_3_options(gray, st, r, a_start_px, int(W * 0.94))
                        if zones:
                            found.append({"y": pct(st, H), "yc": pct((st + r) * 0.5, H), "zones": zones, "x0": round(xm + 1.0, 2)})
            ins = False
    if len(found) > 7:
        good = []
        for idx, row in enumerate(found):
            has_close = (idx > 0 and row["y"] - found[idx - 1]["y"] <= 4.5) or (
                idx + 1 < len(found) and found[idx + 1]["y"] - row["y"] <= 4.5
            )
            if has_close:
                good.append(row)
        found = good
    assert len(found) == 7, f"ListenP23 expected 7 rows, got {len(found)}: {found}"
    return found


def detect_readp3(gray):
    H, W = gray.shape
    body_ink = (gray[int(H * 0.20) : int(H * 0.75), int(W * 0.12) : int(W * 0.26)] < 185).any(axis=0)
    xs = np.where(body_ink)[0]
    xm = (int(W * 0.12) + int(xs[0])) / W * 100.0 if len(xs) else 16.0
    prof = (gray[:, int(W * 0.12) : int(W * 0.93)] < 192).sum(axis=1)
    found = []
    ins, st = False, 0
    for r, c in enumerate(prof):
        if c >= 4 and not ins:
            ins, st = True, r
        elif c < 4 and ins:
            if r - st >= 6 and int(H * 0.20) <= st <= int(H * 0.84):
                cols = np.where((gray[st:r, int(W * 0.12) : int(W * 0.93)] < 192).any(axis=0))[0]
                if len(cols):
                    x0p = (int(W * 0.12) + int(cols[0])) / W * 100.0
                    x1p = (int(W * 0.12) + int(cols[-1])) / W * 100.0
                    if x0p >= xm + 4.8 and (x1p - x0p) >= 28.0:
                        zones = split_line_into_3_options(gray, st, r, int(W * (xm + 4.2) / 100), int(W * 0.93))
                        if zones:
                            found.append({"y": pct(st, H), "yc": pct((st + r) * 0.5, H), "zones": zones})
            ins = False
    res = found[-4:]
    assert len(res) == 4, f"ReadP3 expected 4 rows, got {len(res)}"
    return res


def detect_r1_flex(gray):
    res = detect_wide_parens_blanks(gray, (62.0, 96.0), (45.0, 88.0), (26, 210))
    if len(res) >= 5:
        return res[-5:]
    med_w = round(float(np.median([r["w"] for r in res])), 2)
    med_h = round(float(np.median([r["h"] for r in res])), 2)
    est_dy = float(np.median(np.diff([r["y"] for r in res]))) if len(res) >= 2 else 3.7
    while len(res) < 5:
        ny = round(res[-1]["y"] + est_dy, 2)
        res.append({"x": res[-1]["x"], "y": ny, "w": med_w, "h": med_h, "yc": round(ny + med_h * 0.5, 2)})
    return res[:5]


def detect_w2_flex(gray):
    H, W = gray.shape
    x0, x1 = int(W * 0.62), int(W * 0.74)
    y0, y1 = int(H * 0.25), int(H * 0.87)
    roi = gray[y0:y1, x0:x1] < 224
    hits = np.where(roi.mean(axis=1) > 0.70)[0] + y0
    cl = []
    for y in hits:
        if not cl or y - cl[-1][-1] > 10:
            cl.append([y, y])
        else:
            cl[-1][-1] = y
    ys = [round(float(np.mean(c)) / H * 100.0, 2) for c in cl if (c[-1] - c[0]) <= 8][-3:]
    assert len(ys) == 3, f"WriteP2 expected 3 lines, got {ys}"
    # Measure cue-word right edge above the blank line so boxRect starts cleanly AFTER printed Hanzi cue word.
    ly = int(ys[0] / 100.0 * H)
    above = (gray[max(0, ly - 34) : max(0, ly - 6), int(W * 0.30) : int(W * 0.65)] < 195).any(axis=0)
    above_xs = np.where(above)[0]
    cue_end_pct = round((int(W * 0.30) + int(above_xs[-1])) / W * 100.0, 2) if len(above_xs) else 42.0
    start_px = int(W * (cue_end_pct + 0.8) / 100.0)
    line_row = (gray[max(0, ly - 3) : min(H, ly + 4), start_px : int(W * 0.95)] < 224).any(axis=0)
    cols = np.where(line_row)[0]
    lx0 = round((start_px + int(cols[0])) / W * 100.0, 2) if len(cols) else round(cue_end_pct + 1.5, 2)
    lx1 = round((start_px + int(cols[-1])) / W * 100.0, 2) if len(cols) else 85.0
    lx0 = round(max(lx0, cue_end_pct + 1.2), 2)
    return ys, lx0, round(max(18.0, lx1 - lx0), 2)


def draw_audit(rgb, page_cfg: dict, out_path: str):
    im = Image.fromarray(rgb)
    draw = ImageDraw.Draw(im, "RGBA")
    H, W = rgb.shape[:2]

    def px(rect):
        return (
            rect["x"] / 100.0 * W,
            rect["y"] / 100.0 * H,
            (rect["x"] + rect["w"]) / 100.0 * W,
            (rect["y"] + rect["h"]) / 100.0 * H,
        )

    cy = page_cfg.get("cropY")
    if cy:
        draw.rectangle((0, 0, W, cy["top"] / 100.0 * H), fill=(120, 113, 108, 115))
        draw.rectangle((0, cy["bottom"] / 100.0 * H, W, H), fill=(120, 113, 108, 115))

    for sp in page_cfg.get("sectionAudioPins", []):
        sx, sy = sp["pos"]["x"] / 100.0 * W, sp["pos"]["y"] / 100.0 * H
        draw.rounded_rectangle((sx, sy - 10, sx + 120, sy + 10), radius=9, fill=(153, 27, 27, 230), outline=(255, 255, 255, 255), width=2)

    for cue in page_cfg.get("lineCues", []):
        x0, y0, x1, y1 = px(cue["rect"])
        draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 40), outline=(185, 28, 28, 185), width=1)
        draw.line((x0, y1, x1, y1), fill=(185, 28, 28, 245), width=3)

    for qov in page_cfg.get("questionOverlays", []):
        if qov.get("playPos"):
            qx, qy = qov["playPos"]["x"] / 100.0 * W, qov["playPos"]["y"] / 100.0 * H
            draw.ellipse((qx - 11, qy - 11, qx + 11, qy + 11), fill=(153, 27, 27, 235), outline=(255, 255, 255, 255), width=2)
        if qov.get("boxRect"):
            draw.rectangle(px(qov["boxRect"]), fill=(251, 191, 36, 75), outline=(185, 28, 28, 225), width=2)
        for z in qov.get("zones", []):
            draw.rectangle(px(z["rect"]), fill=(22, 163, 74, 42), outline=(22, 163, 74, 210), width=2)
        if qov.get("infoPos"):
            ix, iy = qov["infoPos"]["x"] / 100.0 * W, qov["infoPos"]["y"] / 100.0 * H
            draw.ellipse((ix - 11, iy - 11, ix + 11, iy + 11), fill=(245, 158, 11, 235), outline=(255, 255, 255, 255), width=2)

    im.save(out_path)


def find_clean_pill_pos(rgb, x0: float, y0: float, w_p: float = 14.0, ry: float = 1.5, max_ink: float = 2.0):
    """Search nearby margins for a pill box [cx, cx+w_p] x [cy-ry, cy+ry] with <= max_ink ink."""
    best = None
    for dy in (0.0, -1.0, 1.0, -2.0, 2.0, -3.5, 3.5, -5.0, 5.0):
        cy = round(y0 + dy, 2)
        if not (7.5 <= cy <= 86.0):
            continue
        for dx in (0.0, 2.0, 4.0, 6.0, 8.0, 10.0, -2.0, -4.0, -6.0, -10.0, -14.0):
            cx = round(x0 + dx, 2)
            if not (10.0 <= cx <= 96.5 - w_p):
                continue
            r = nonwhite_ratio(rgb, cx, cy - ry, cx + w_p, cy + ry)
            if r <= max_ink:
                return cx, cy
            score = (r, abs(dy) * 2.0 + abs(dx))
            if best is None or score < best[0]:
                best = (score, cx, cy)
    return (best[1], best[2]) if best else (round(x0, 2), round(y0, 2))


def verify_ink(rgb, page_cfg: dict):
    for sp in page_cfg.get("sectionAudioPins", []):
        sx, sy = sp["pos"]["x"], sp["pos"]["y"]
        if sp.get("align") == "center":
            r = nonwhite_ratio(rgb, sx - 7.0, sy - 1.5, sx + 7.0, sy + 1.5)
        else:
            r = nonwhite_ratio(rgb, sx, sy - 1.5, sx + 14.0, sy + 1.5)
        assert r <= 2.5, f"p.{page_cfg['printedPage']} {sp['id']} pin overlap {r:.1f}%"
    for qov in page_cfg.get("questionOverlays", []):
        if qov.get("playPos"):
            qx, qy = qov["playPos"]["x"], qov["playPos"]["y"]
            r = nonwhite_ratio(rgb, qx - 2.3, qy - 1.4, qx + 2.3, qy + 1.4)
            assert r <= 2.5, f"p.{page_cfg['printedPage']} {qov['questionId']} playPos overlap {r:.1f}%"
        if qov.get("infoPos"):
            ix, iy = qov["infoPos"]["x"], qov["infoPos"]["y"]
            r = nonwhite_ratio(rgb, ix - 2.3, iy - 1.4, ix + 2.3, iy + 1.4)
            assert r <= 2.5, f"p.{page_cfg['printedPage']} {qov['questionId']} infoPos overlap {r:.1f}%"


def enclose_crop_y(pg: dict):
    ys = []
    for sp in pg.get("sectionAudioPins", []):
        ys.extend([sp["pos"]["y"] - 1.5, sp["pos"]["y"] + 1.5])
    for cue in pg.get("lineCues", []):
        r = cue["rect"]
        ys.extend([r["y"], r["y"] + r["h"]])
    for qov in pg.get("questionOverlays", []):
        if qov.get("playPos"):
            ys.append(qov["playPos"]["y"])
        if qov.get("infoPos"):
            ys.append(qov["infoPos"]["y"])
        if qov.get("boxRect"):
            b = qov["boxRect"]
            ys.extend([b["y"], b["y"] + b["h"]])
        for z in qov.get("zones", []):
            zr = z["rect"]
            ys.extend([zr["y"], zr["y"] + zr["h"]])
    if ys:
        pg["cropY"]["top"] = round(max(2.0, min(pg["cropY"]["top"], min(ys) - 1.5)), 1)
        pg["cropY"]["bottom"] = round(min(92.0, max(pg["cropY"]["bottom"], max(ys) + 1.5)), 1)


def main():
    keys_pages = json.load(open(KEYS_JSON, encoding="utf-8"))["pages"]
    audio_cache = json.load(open(AUDIO_CACHE, encoding="utf-8"))
    doc = fitz.open(SBT_PDF)

    for lnum, st_p, sim_p, end_p, title_zh, title_vi in LESSONS_META:
        voc_ans, sim_ans = parse_official_keys(keys_pages, lnum)
        aud = audio_cache[str(lnum)]
        track_name = f"hsk3-sbt-{lnum:02d}.mp3"
        pages = []

        # ---- Page A: Writing Hanzi (st_p) ----
        pages.append({
            "pdfPage": st_p,
            "printedPage": st_p,
            "skill": "writing",
            "sectionBadge": f"Trang {st_p:02d} · Luyện chữ Hán (Bài {lnum})",
            "sectionGuideVi": "Tập viết chuẩn nét các chữ Hán trọng tâm của bài, rồi chụp ảnh vở gửi thầy/cô chấm ngay tại đây.",
            "cropY": {"top": 5.0, "bottom": 88.0},
            "inlineAction": "photo_writing",
            "questionOverlays": [],
        })

        # ---- Page B: Vocab Mục 3 (sim_p - 1, 5 blanks) ----
        p_voc = sim_p - 1
        rgb_v, gray_v = render_rgb(doc, p_voc)
        v_blanks = detect_wide_parens_blanks(gray_v, (18.0, 86.0), (48.0, 88.0), (26, 200))
        if len(v_blanks) < 5:
            v_blanks = detect_wide_parens_blanks(gray_v, (18.0, 86.0), (24.0, 88.0), (26, 200))[-5:]
        if len(v_blanks) > 5:
            v_blanks = v_blanks[-5:]
        assert len(v_blanks) == 5, f"L{lnum:02d} p.{p_voc}: expected 5 vocab blanks, got {len(v_blanks)}"
        v_choices = [voc_ans[k][0] for k in range(1, 6)]
        # Deduplicate while keeping order
        v_choices = list(dict.fromkeys(v_choices))
        v_qovs = []
        for i, b in enumerate(v_blanks):
            ix, iy = nudge_pin_to_whitespace(rgb_v, 91.5, b["yc"])
            v_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-v{i+1}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "blank_pick",
                "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
                "pickChoices": v_choices,
            })
        v_top = round(max(4.0, v_blanks[0]["y"] - 27.0), 1)
        v_bot = round(min(89.0, max(54.0, v_blanks[-1]["y"] + 8.0)), 1)
        pages.append({
            "pdfPage": p_voc,
            "printedPage": p_voc,
            "skill": "reading",
            "sectionBadge": f"Trang {p_voc:02d} · Chọn từ điền chỗ trống (Câu 1–5)",
            "sectionGuideVi": "Chạm trực tiếp vào dấu ngoặc trống để chọn từ thích hợp điền vào câu.",
            "cropY": {"top": min(8.0, v_top), "bottom": v_bot},
            "questionOverlays": v_qovs,
        })

        # ---- Page C: Listen P1 (sim_p, Q1–3 square boxes + playPos + lineCues) ----
        p_l1 = sim_p
        rgb_l1, gray_l1 = render_rgb(doc, p_l1)
        sq3 = detect_sq_flex(gray_l1)
        # Find Listen header whitespace
        sp_p1 = find_clean_pill_pos(rgb_l1, 70.0, 18.2, w_p=14.0)
        l1_qovs = []
        l1_cues = [
            {
                "id": f"hsk3-l{lnum:02d}-sbt-ex1",
                "trackMatch": track_name,
                "startSec": aud["ex1"]["startSec"],
                "endSec": aud["ex1"]["endSec"],
                "rect": {"x": 22.0, "y": round(sq3[0]["yc"] - 9.0, 2), "w": 45.0, "h": 5.5},
                "speaker": "Ví dụ Phần 1",
                "textZh": aud["ex1"]["textZh"] or "喂，请问张经理在吗？",
                "textVi": "Hội thoại mẫu (chạm để nghe lại ví dụ Phần 1).",
                "style": "underline",
            }
        ]
        # Shift playPos based on square margin
        play_x_l1 = 14.5
        for i, sq in enumerate(sq3):
            qn = i + 1
            qa = aud["questions"][str(qn)]
            px_x, px_y = nudge_pin_to_whitespace(rgb_l1, play_x_l1, sq["yc"])
            ix, iy = nudge_pin_to_whitespace(rgb_l1, 91.5, sq["yc"])
            l1_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{qn}",
                "playPos": {"x": px_x, "y": px_y},
                "infoPos": {"x": ix, "y": iy},
                "kind": "square_box",
                "boxRect": {"x": sq["x"], "y": sq["y"], "w": sq["w"], "h": sq["h"]},
                "pickChoices": ["A", "B", "C", "D"],
            })
            l1_cues.append({
                "id": f"hsk3-l{lnum:02d}-sbt-q{qn}-line",
                "trackMatch": track_name,
                "startSec": qa["startSec"],
                "endSec": qa["endSec"],
                "rect": {"x": 18.5, "y": round(sq["yc"] - 1.0, 2), "w": round(sq["x"] - 20.5, 2), "h": 2.0},
                "speaker": f"Câu {qn}",
                "textZh": qa["transcriptZh"],
                "pinyin": qa["transcriptPinyin"],
                "textVi": f"Đáp án chuẩn: hình {sim_ans[qn]} (bấm ▶ nghe lại câu {qn}).",
                "style": "underline",
            })
        pages.append({
            "pdfPage": p_l1,
            "printedPage": p_l1,
            "skill": "listening",
            "sectionBadge": f"Trang {p_l1:02d} · Nghe Phần 1 (Câu 1–3)",
            "sectionGuideVi": "Chạm ▶ bên trái từng câu để nghe băng và xem gạch chân đỏ + lời thoại chữ Hán chạy theo giọng đọc, rồi chọn tranh A–D.",
            "cropY": {"top": 6.0, "bottom": round(min(89.0, max(84.0, sq3[-1]["yc"] + 9.0)), 1)},
            "sectionAudioPins": [
                {"id": f"hsk3-l{lnum:02d}-sbt-p1", "label": "Nghe Phần 1", "align": "left", "pos": {"x": sp_p1[0], "y": sp_p1[1]}, "trackMatch": track_name, "startSec": aud["p1StartSec"]}
            ],
            "lineCues": l1_cues,
            "questionOverlays": l1_qovs,
        })

        # ---- Page D: Listen P2 & P3 (sim_p + 1, Q4–10 text_zones A/B/C + playPos + lineCues) ----
        p_l2 = sim_p + 1
        rgb_l2, gray_l2 = render_rgb(doc, p_l2)
        lp_rows = detect_listenp23(gray_l2)
        sp_p2 = find_clean_pill_pos(rgb_l2, 66.0, 11.2, w_p=14.0)
        mid_p3_y = round(lp_rows[3]["yc"] - 22.0, 2)
        sp_p3 = find_clean_pill_pos(rgb_l2, 66.0, max(44.0, mid_p3_y), w_p=14.0)
        l2_qovs = []
        l2_cues = [
            {
                "id": f"hsk3-l{lnum:02d}-sbt-ex2",
                "trackMatch": track_name,
                "startSec": aud["ex2"]["startSec"],
                "endSec": aud["ex2"]["endSec"],
                "rect": {"x": 21.0, "y": round(max(18.0, lp_rows[0]["y"] - 11.5), 2), "w": 48.0, "h": 5.5},
                "speaker": "Ví dụ Phần 2",
                "textZh": aud["ex2"]["textZh"] or "例如（第二部分）",
                "textVi": "Hội thoại mẫu Phần 2.",
                "style": "underline",
            }
        ]
        for idx, row in enumerate(lp_rows):
            qn = 4 + idx
            if qn == 7:
                l2_cues.append({
                    "id": f"hsk3-l{lnum:02d}-sbt-ex3",
                    "trackMatch": track_name,
                    "startSec": aud["ex3"]["startSec"],
                    "endSec": aud["ex3"]["endSec"],
                    "rect": {"x": 21.0, "y": round(max(45.0, row["y"] - 11.5), 2), "w": 50.0, "h": 5.2},
                    "speaker": "Ví dụ Phần 3",
                    "textZh": aud["ex3"]["textZh"] or "例如（第三部分）",
                    "textVi": "Đoạn văn mẫu Phần 3.",
                    "style": "underline",
                })
            qa = aud["questions"][str(qn)]
            zones = row["zones"]
            yc = row["yc"]
            px_x, px_y = nudge_pin_to_whitespace(rgb_l2, 13.5, yc)
            ix, iy = nudge_pin_to_whitespace(rgb_l2, 91.5, yc)
            l2_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{qn}",
                "playPos": {"x": px_x, "y": px_y},
                "infoPos": {"x": ix, "y": iy},
                "kind": "text_zones",
                "zones": zones,
            })
            rx0 = max(15.5, zones[0]["rect"]["x"] - 3.5)
            rx1 = min(87.0, zones[-1]["rect"]["x"] + zones[-1]["rect"]["w"] + 1.0)
            l2_cues.append({
                "id": f"hsk3-l{lnum:02d}-sbt-q{qn}-line",
                "trackMatch": track_name,
                "startSec": qa["startSec"],
                "endSec": qa["endSec"],
                "rect": {"x": round(rx0, 2), "y": round(yc - 1.05, 2), "w": round(rx1 - rx0, 2), "h": 2.1},
                "speaker": f"Câu {qn}" if qn < 9 else f"Câu {qn} (Đoạn 9–10)",
                "textZh": qa["transcriptZh"],
                "pinyin": qa["transcriptPinyin"],
                "textVi": f"Nghe băng câu {qn} và chọn đáp án đúng.",
                "style": "underline",
            })
        pages.append({
            "pdfPage": p_l2,
            "printedPage": p_l2,
            "skill": "listening",
            "sectionBadge": f"Trang {p_l2:02d} · Nghe Phần 2 & 3 (Câu 4–10)",
            "sectionGuideVi": "Chạm ▶ bên trái từng câu để nghe + xem gạch chân đỏ, rồi chạm thẳng chọn phương án A, B hoặc C trên trang.",
            "cropY": {"top": 4.0, "bottom": round(min(89.0, max(85.0, lp_rows[-1]["yc"] + 4.5)), 1)},
            "sectionAudioPins": [
                {"id": f"hsk3-l{lnum:02d}-sbt-p2", "label": "Nghe Phần 2", "align": "left", "pos": {"x": sp_p2[0], "y": sp_p2[1]}, "trackMatch": track_name, "startSec": aud["p2StartSec"]},
                {"id": f"hsk3-l{lnum:02d}-sbt-p3", "label": "Nghe Phần 3", "align": "left", "pos": {"x": sp_p3[0], "y": sp_p3[1]}, "trackMatch": track_name, "startSec": aud["p3StartSec"]},
            ],
            "lineCues": l2_cues,
            "questionOverlays": l2_qovs,
        })

        # ---- Page E: Read P1 (sim_p + 2, Q11–15 blank_pick A–F) ----
        p_r1 = sim_p + 2
        rgb_r1, gray_r1 = render_rgb(doc, p_r1)
        r1_b = detect_r1_flex(gray_r1)
        r1_qovs = []
        for i, b in enumerate(r1_b):
            ix, iy = nudge_pin_to_whitespace(rgb_r1, 92.0 if b["x"] < 80 else 94.5, b["yc"])
            r1_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{11+i}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "blank_pick",
                "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
                "pickChoices": ["A", "B", "C", "D", "E", "F"],
            })
        pages.append({
            "pdfPage": p_r1,
            "printedPage": p_r1,
            "skill": "reading",
            "sectionBadge": f"Trang {p_r1:02d} · Đọc Phần 1 (Câu 11–15 · Nối câu)",
            "sectionGuideVi": "Đọc 6 câu trả lời A–F phía trên, rồi chạm trực tiếp vào dấu ngoặc trống ở câu 11–15 để chọn chữ cái phù hợp.",
            "cropY": {"top": 4.5, "bottom": round(min(89.0, max(83.0, r1_b[-1]["yc"] + 6.0)), 1)},
            "questionOverlays": r1_qovs,
        })

        # ---- Page F: Read P2 (sim_p + 3, Q16–20 blank_pick A–F) ----
        p_r2 = sim_p + 3
        rgb_r2, gray_r2 = render_rgb(doc, p_r2)
        r2_b = detect_wide_parens_blanks(gray_r2, (16.0, 88.0), (30.0, 88.0), (26, 175))
        if len(r2_b) > 5:
            r2_b = r2_b[-5:]
        assert len(r2_b) == 5, f"L{lnum:02d} p.{p_r2}: expected 5 ReadP2 blanks, got {len(r2_b)}"
        r2_qovs = []
        for i, b in enumerate(r2_b):
            ix, iy = nudge_pin_to_whitespace(rgb_r2, 91.5, b["yc"])
            r2_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{16+i}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "blank_pick",
                "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
                "pickChoices": ["A", "B", "C", "D", "E", "F"],
            })
        pages.append({
            "pdfPage": p_r2,
            "printedPage": p_r2,
            "skill": "reading",
            "sectionBadge": f"Trang {p_r2:02d} · Đọc Phần 2 (Câu 16–20 · Chọn từ điền câu)",
            "sectionGuideVi": "Chạm vào dấu ngoặc trống trên từng câu/hội thoại để chọn chữ cái A–F phù hợp với bảng từ vựng phía trên.",
            "cropY": {"top": 4.5, "bottom": round(min(89.0, max(83.0, r2_b[-1]["yc"] + 6.0)), 1)},
            "questionOverlays": r2_qovs,
        })

        # ---- Page G: Read P3 (sim_p + 4, Q21–24 text_zones A/B/C) ----
        p_r3 = sim_p + 4
        rgb_r3, gray_r3 = render_rgb(doc, p_r3)
        r3_rows = detect_readp3(gray_r3)
        r3_qovs = []
        for i, row in enumerate(r3_rows):
            ix, iy = nudge_pin_to_whitespace(rgb_r3, 91.5, row["yc"])
            r3_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{21+i}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "text_zones",
                "zones": row["zones"],
            })
        pages.append({
            "pdfPage": p_r3,
            "printedPage": p_r3,
            "skill": "reading",
            "sectionBadge": f"Trang {p_r3:02d} · Đọc Phần 3 (Câu 21–24 · Đọc hiểu đoạn văn)",
            "sectionGuideVi": "Đọc kỹ đoạn văn ngắn rồi chạm trực tiếp vào đáp án A, B hoặc C ngay trên trang sách.",
            "cropY": {"top": 4.5, "bottom": round(min(89.0, max(82.0, r3_rows[-1]["yc"] + 5.0)), 1)},
            "questionOverlays": r3_qovs,
        })

        # ---- Page H: Write P1 (sim_p + 5, Q25–27 blank_input Hanzi) ----
        p_w1 = sim_p + 5
        rgb_w1, gray_w1 = render_rgb(doc, p_w1)
        w1_b = detect_wide_parens_blanks(gray_w1, (16.0, 86.0), (28.0, 86.0), (35, 215))[-3:]
        assert len(w1_b) == 3, f"L{lnum:02d} p.{p_w1}: expected 3 WriteP1 blanks, got {len(w1_b)}"
        w1_qovs = []
        for i, b in enumerate(w1_b):
            ix, iy = nudge_pin_to_whitespace(rgb_w1, 91.5, b["yc"])
            w1_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{25+i}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "blank_input",
                "boxRect": {"x": b["x"], "y": round(b["y"] - 0.15, 2), "w": b["w"], "h": round(b["h"] + 0.55, 2)},
            })
        pages.append({
            "pdfPage": p_w1,
            "printedPage": p_w1,
            "skill": "writing",
            "sectionBadge": f"Trang {p_w1:02d} · Viết Phần 1 (Câu 25–27 · Gõ chữ theo Pinyin)",
            "sectionGuideVi": "Nhìn Pinyin phía trên dấu ngoặc rồi gõ đúng 1 chữ Hán vào ô (chú ý bộ thủ và nét chữ).",
            "cropY": {"top": 4.0, "bottom": round(min(88.0, max(58.0, w1_b[-1]["yc"] + 6.5)), 1)},
            "questionOverlays": w1_qovs,
        })

        # ---- Page I: Write P2 (end_p = sim_p + 6, Q28–30 blank_input + photo_writing) ----
        p_w2 = end_p
        rgb_w2, gray_w2 = render_rgb(doc, p_w2)
        w2_ys, lx0, lw = detect_w2_flex(gray_w2)
        w2_qovs = []
        for i, ly in enumerate(w2_ys):
            by = round(ly - 2.9, 2)
            ix, iy = nudge_pin_to_whitespace(rgb_w2, 92.5, round(ly - 1.4, 2))
            w2_qovs.append({
                "questionId": f"hsk3-l{lnum:02d}-q{28+i}",
                "infoPos": {"x": ix, "y": iy},
                "kind": "blank_input",
                "boxRect": {"x": lx0, "y": by, "w": round(min(33.5, lw), 2), "h": 2.9},
            })
        pages.append({
            "pdfPage": p_w2,
            "printedPage": p_w2,
            "skill": "writing",
            "sectionBadge": f"Trang {p_w2:02d} · Viết Phần 2 (Câu 28–30 · Nhìn tranh đặt câu)"
            + (" · Kèm Đề thi thử 70 câu" if lnum == 18 else ""),
            "sectionGuideVi": (
                "Nhìn tranh và từ gợi ý để gõ câu hoàn chỉnh hoặc chụp ảnh vở gửi thầy/cô. Bài 18 có kèm file nghe Đề thi thử HSK 3 (Câu 1–30, từ trang 167)."
                if lnum == 18
                else "Nhìn tranh và từ gợi ý để gõ câu tiếng Trung hoàn chỉnh vào dòng kẻ, hoặc viết ra vở rồi chụp ảnh gửi thầy/cô chấm."
            ),
            "cropY": {"top": 5.0, "bottom": 87.5},
            "inlineAction": "photo_writing",
            "questionOverlays": w2_qovs,
        })

        for pg in pages:
            enclose_crop_y(pg)
            rgb_p, _ = render_rgb(doc, pg["pdfPage"])
            verify_ink(rgb_p, pg)
            draw_audit(rgb_p, pg, os.path.join(AUDIT_DIR, f"l{lnum:02d}_p{pg['printedPage']:03d}.png"))

        # ---- Build Vietnamese worksheet matching official answer key ----
        sec_vocab = {
            "id": f"hsk3-l{lnum:02d}-vocab",
            "skill": "reading",
            "badge": f"Tiểu Ngữ giảng đường · Tr.{p_voc:02d}",
            "titleVi": "Chọn từ thích hợp điền vào chỗ trống",
            "titleZh": "二、词语汇聚（第1—5题）",
            "pageRange": f"{p_voc:02d}",
            "guideVi": f"Đọc ngữ cảnh 5 câu ở trang {p_voc:02d} và chọn đúng từ cần điền.",
            "questions": [
                {
                    "id": f"hsk3-l{lnum:02d}-v{k}",
                    "num": f"TV{k}",
                    "type": "read_fill_blank",
                    "pageNum": p_voc,
                    "promptVi": f"Chọn từ thích hợp điền vào chỗ trống ({k}) trên trang {p_voc:02d}.",
                    "acceptedAnswers": voc_ans[k],
                    "hintVi": f"Xem bảng từ vựng phía trên trang {p_voc:02d}.",
                    "explanationVi": f"Đáp án chuẩn của giáo trình: {' / '.join(voc_ans[k])}.",
                }
                for k in range(1, 6)
            ],
        }

        sec_listen = {
            "id": f"hsk3-l{lnum:02d}-listen",
            "skill": "listening",
            "badge": f"Nghe hiểu · Tr.{p_l1:02d}–{p_l2:02d}",
            "titleVi": "Nghe hiểu (Phần 1, 2, 3 — Câu 1–10)",
            "titleZh": "一、听力（第1—10题）",
            "pageRange": f"{p_l1:02d}–{p_l2:02d}",
            "guideVi": "Bấm ▶ từng câu để nghe băng và xem gạch chân đỏ + lời thoại, sau đó chọn đáp án.",
            "questions": [
                {
                    "id": f"hsk3-l{lnum:02d}-q{qn}",
                    "num": qn,
                    "type": "listen_image_match" if qn <= 3 else "listen_mcq",
                    "pageNum": p_l1 if qn <= 3 else p_l2,
                    "promptVi": f"Câu {qn} · Nghe và chọn {'bức tranh' if qn <= 3 else 'đáp án'} phù hợp.",
                    "audioSlice": {
                        "trackMatch": track_name,
                        "startSec": aud["questions"][str(qn)]["startSec"],
                        "endSec": aud["questions"][str(qn)]["endSec"],
                    },
                    "transcriptZh": aud["questions"][str(qn)]["transcriptZh"],
                    "transcriptPinyin": aud["questions"][str(qn)]["transcriptPinyin"],
                    "transcriptVi": f"Đáp án chuẩn: {sim_ans[qn]}.",
                    "acceptedAnswers": [sim_ans[qn]],
                    "hintVi": f"Nghe kỹ từ khóa chính trong câu {qn} (bấm ▶ bên trái).",
                    "explanationVi": f"Đáp án chuẩn của giáo trình: {sim_ans[qn]}.",
                }
                for qn in range(1, 11)
            ],
        }

        sec_read = {
            "id": f"hsk3-l{lnum:02d}-read",
            "skill": "reading",
            "badge": f"Đọc hiểu · Tr.{p_r1:02d}–{p_r3:02d}",
            "titleVi": "Đọc hiểu (Nối câu · Điền từ · Đọc đoạn văn)",
            "titleZh": "二、阅读（第11—24题）",
            "pageRange": f"{p_r1:02d}–{p_r3:02d}",
            "guideVi": "Hoàn thành 14 câu Đọc hiểu từ câu 11 đến 24 trực tiếp trên trang sách.",
            "questions": [
                {
                    "id": f"hsk3-l{lnum:02d}-q{qn}",
                    "num": qn,
                    "type": "read_sentence_match" if qn <= 15 else ("read_fill_blank" if qn <= 20 else "read_passage_mcq"),
                    "pageNum": p_r1 if qn <= 15 else (p_r2 if qn <= 20 else p_r3),
                    "promptVi": f"Câu {qn} · Chọn đáp án đúng trên trang sách.",
                    "acceptedAnswers": [sim_ans[qn]],
                    "hintVi": f"Đọc kỹ ngữ cảnh và đối chiếu lựa chọn trên trang {p_r1 if qn <= 15 else (p_r2 if qn <= 20 else p_r3):02d}.",
                    "explanationVi": f"Đáp án chuẩn của giáo trình: {sim_ans[qn]}.",
                }
                for qn in range(11, 25)
            ],
        }

        sec_write = {
            "id": f"hsk3-l{lnum:02d}-write",
            "skill": "writing",
            "badge": f"Viết chữ & Đặt câu · Tr.{p_w1:02d}–{p_w2:02d}",
            "titleVi": "Viết chữ theo Pinyin & Nhìn tranh đặt câu (Câu 25–30)",
            "titleZh": "三、书写（第25—30题）",
            "pageRange": f"{p_w1:02d}–{p_w2:02d}",
            "guideVi": "Gõ 1 chữ Hán tương ứng ở câu 25–27; tự đặt câu hoàn chỉnh hoặc chụp ảnh vở ở câu 28–30.",
            "questions": [
                {
                    "id": f"hsk3-l{lnum:02d}-q{qn}",
                    "num": qn,
                    "type": "write_pinyin_hanzi",
                    "pageNum": p_w1 if qn <= 27 else p_w2,
                    "promptVi": (
                        f"Câu {qn} · Nhìn Pinyin phía trên chỗ trống để gõ đúng 1 chữ Hán."
                        if qn <= 27
                        else f"Câu {qn} · Nhìn tranh và từ gợi ý để đặt câu tiếng Trung hoàn chỉnh (giáo viên sẽ chấm trực tiếp)."
                    ),
                    "acceptedAnswers": [sim_ans[qn]] if qn <= 27 else ["*"],
                    "hintVi": (
                        f"Đáp án cần gõ là chữ '{sim_ans[qn]}'."
                        if qn <= 27
                        else "Đặt 1 câu hoàn chỉnh có chứa từ gợi ý và chụp ảnh vở nếu viết tay."
                    ),
                    "explanationVi": (
                        f"Chữ Hán chính xác: {sim_ans[qn]}."
                        if qn <= 27
                        else "Câu tự luận được ghi nhận gửi giáo viên chấm trực tiếp."
                    ),
                }
                for qn in range(25, 31)
            ],
        }

        bundle = {
            "key": f"{HSK3_CID}:{lnum}",
            "courseId": HSK3_CID,
            "lessonNum": lnum,
            "overlay": {
                "key": f"{HSK3_CID}:{lnum}",
                "courseId": HSK3_CID,
                "lessonNum": lnum,
                "documentMode": "sbt",
                "titleVi": f"Bài {lnum}: {title_zh} — Sách bài tập trang {st_p:02d}–{end_p:02d}",
                "pages": pages,
            },
            "worksheet": {
                "key": f"{HSK3_CID}:{lnum}",
                "courseId": HSK3_CID,
                "lessonNum": lnum,
                "titleZh": title_zh,
                "titleVi": f"Bài {lnum}: {title_vi}",
                "subtitleVi": f"Trọn bộ 35 câu Từ vựng · Nghe (có gạch chân chạy từng câu) · Đọc · Viết trang {st_p:02d}–{end_p:02d} SBT.",
                "sections": [sec_vocab, sec_listen, sec_read, sec_write],
            },
        }

        out_path = os.path.join(OUT_DIR, f"hsk3-l{lnum:02d}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, indent=2)

        q_total = sum(len(s["questions"]) for s in bundle["worksheet"]["sections"])
        ov_total = sum(len(pg["questionOverlays"]) for pg in pages)
        assert q_total == 35 and ov_total == 35, f"L{lnum:02d}: q={q_total}, ov={ov_total}"
        print(f"[SBT L{lnum:02d}] OK -> 9 pages, 35/35 overlays, 13 lineCues, keys={sim_ans[1]}..{sim_ans[27]}")

    print("ALL 17 HSK3 SBT BUNDLES (L02-L18) GENERATED AND VERIFIED!")


if __name__ == "__main__":
    main()
