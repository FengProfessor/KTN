import json
import os
import re
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
PDF_PATH = os.path.join(ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf")
AUDIO_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk1_extra_audio_cache.json"
OUT_DIR = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons")
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk1_yuyin_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)


def render_page(doc, pdf_page: int, scale: float = 1.6):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def ink_bands(gray, x0p, x1p, y0p, y1p, thr=175, min_h=0.6, merge_v=0.45):
    H, W = gray.shape
    ix0, ix1 = max(0, int(x0p / 100 * W)), min(W, int(x1p / 100 * W))
    iy0, iy1 = max(0, int(y0p / 100 * H)), min(H, int(y1p / 100 * H))
    sub = gray[iy0:iy1, ix0:ix1] < thr
    row_has = sub.sum(axis=1) >= 2
    bands = []
    in_b = False
    st = 0
    for r, f in enumerate(row_has):
        if f and not in_b:
            in_b, st = True, r
        elif not f and in_b:
            in_b = False
            if (r - st) / H * 100 >= min_h:
                bands.append((iy0 + st, iy0 + r))
    if in_b and (len(row_has) - st) / H * 100 >= min_h:
        bands.append((iy0 + st, iy0 + len(row_has)))
    merged = []
    for a, b in bands:
        if merged and (a - merged[-1][1]) / H * 100 < merge_v:
            merged[-1] = (merged[-1][0], b)
        else:
            merged.append((a, b))
    out = []
    for ya, yb in merged:
        cols = np.where((gray[ya:yb, ix0:ix1] < thr).sum(axis=0) > 0)[0]
        if cols.size:
            out.append((
                round((ix0 + cols.min()) / W * 100, 2),
                round(ya / H * 100, 2),
                round((cols.max() - cols.min() + 1) / W * 100, 2),
                round((yb - ya) / H * 100, 2),
            ))
    return out


def split_row_clusters(gray, rx0p, rx1p, ry0p, ry1p, thr=175, gap_pct=1.6):
    H, W = gray.shape
    ix0, ix1 = max(0, int(rx0p / 100 * W)), min(W, int(rx1p / 100 * W))
    iy0, iy1 = max(0, int(ry0p / 100 * H)), min(H, int(ry1p / 100 * H))
    has = (gray[iy0:iy1, ix0:ix1] < thr).sum(axis=0) > 0
    gpx = max(2, int(gap_pct / 100 * W))
    dil = cv2.dilate(has.astype(np.uint8).reshape(1, -1), np.ones((1, gpx), np.uint8)).reshape(-1) > 0
    spans = []
    in_s, st = False, 0
    for c, f in enumerate(dil):
        if f and not in_s:
            in_s, st = True, c
        elif not f and in_s:
            in_s = False
            cols = np.where(has[st:c])[0]
            if cols.size:
                spans.append((round((ix0 + st + cols.min()) / W * 100, 2), round((cols.max() - cols.min() + 1) / W * 100, 2)))
    if in_s:
        cols = np.where(has[st:])[0]
        if cols.size:
            spans.append((round((ix0 + st + cols.min()) / W * 100, 2), round((cols.max() - cols.min() + 1) / W * 100, 2)))
    return spans


def find_paren_box_in_row(gray, rx0p, rx1p, ryp, rhp, thr=175):
    """Find the rightmost '(' ... ')' parenthesis blank span in a row."""
    spans = split_row_clusters(gray, rx0p, rx1p, ryp, ryp + rhp, thr=thr, gap_pct=0.55)
    # Last two clusters in a "(   )" row are "(" and ")" (or single wide "( B )"!)
    if len(spans) >= 2 and spans[-1][0] - (spans[-2][0] + spans[-2][1]) >= 1.2:
        lpar_x, lpar_w = spans[-2]
        rpar_x, rpar_w = spans[-1]
        bx0 = round(lpar_x + lpar_w + 0.15, 2)
        bx1 = round(rpar_x - 0.15, 2)
        return {
            "x": bx0,
            "y": round(ryp - 0.18, 2),
            "w": round(max(2.6, bx1 - bx0), 2),
            "h": round(max(1.8, rhp + 0.36), 2),
        }
    return None


def find_audio_times(ac_entry, count: int, t_start_hint: float, t_end_hint: float):
    """Split voiced window evenly using silence gaps when segment counts vary."""
    gaps = [g for g in ac_entry.get("gaps", []) if t_start_hint <= g[0] <= t_end_hint]
    dur = ac_entry.get("duration", t_end_hint)
    win0 = max(0.0, t_start_hint)
    win1 = min(dur, t_end_hint)
    span = max(2.0, win1 - win0)
    step = span / max(1, count)
    res = []
    for k in range(count):
        a = round(win0 + k * step, 2)
        b = round(win0 + (k + 1) * step - 0.1, 2)
        res.append((a, max(a + 0.6, b)))
    return res


def parse_l08_m1(gray):
    # Two columns × 4 rows around y=47.5..57.5: split into left item and right choice
    rows = ink_bands(gray, 15.0, 88.0, 47.5, 57.5, thr=175, min_h=0.8)[:4]
    items = []
    for r_i, (rx, ry, rw, rh) in enumerate(rows):
        # Split into 2 main items at midpoint ~48%
        c1 = split_row_clusters(gray, 15.0, 48.0, ry, ry + rh, thr=175, gap_pct=1.8)
        c2 = split_row_clusters(gray, 50.0, 88.0, ry, ry + rh, thr=175, gap_pct=1.8)
        # In c1: [num, optA, optB] (or [num+optA, optB])
        for col_idx, cl in [(0, c1), (1, c2)]:
            # Rightmost cluster is B, previous is A
            b_x, b_w = cl[-1]
            a_x, a_w = cl[-2] if len(cl) >= 2 else (b_x - 8.5, 4.5)
            # If len == 2, cl[0] might include "(1)" -> shift past number
            if len(cl) == 2 and a_w > 6.0:
                a_x = round(a_x + 4.4, 2)
                a_w = round(a_w - 4.4, 2)
            y_box = round(ry - 0.35, 2)
            h_box = round(rh + 0.7, 2)
            items.append({
                "idx": r_i * 2 + col_idx + 1,
                "rowY": round(ry, 2),
                "rowH": round(rh, 2),
                "zones": [
                    {"key": "A", "rect": {"x": round(a_x - 0.6, 2), "y": y_box, "w": round(a_w + 1.2, 2), "h": h_box}},
                    {"key": "B", "rect": {"x": round(b_x - 0.6, 2), "y": y_box, "w": round(b_w + 1.2, 2), "h": h_box}},
                ],
                "lineRect": {"x": round(a_x - 4.5, 2), "y": round(ry - 0.2, 2), "w": round((b_x + b_w) - (a_x - 4.5) + 0.5, 2), "h": round(rh + 0.4, 2)},
            })
    items.sort(key=lambda x: x["idx"])
    return items


def parse_l09_11_m1(gray, y0p=47.3, y1p=53.5):
    rows = ink_bands(gray, 18.0, 92.0, y0p, y1p, thr=175, min_h=0.9, merge_v=0.12)
    rows = [r for r in rows if r[2] > 45.0][:2]
    # If two rows still fused (<0.12%), split at valley near middle
    if len(rows) == 1 and rows[0][3] > 3.2:
        rx, ry, rw, rh = rows[0]
        rows = [(rx, ry, rw, round(rh * 0.46, 2)), (rx, round(ry + rh * 0.54, 2), rw, round(rh * 0.46, 2))]
    items = []
    for r_i, (rx, ry, rw, rh) in enumerate(rows):
        # Detect the 4 syllable columns cleanly (gap > 2.2%), then place playPos left of "(n)" using syl_x - 6.2
        col_groups = split_row_clusters(gray, 13.0, 92.0, ry, ry + rh, thr=175, gap_pct=2.2)
        # Re-group any split "(1)" + "dui" pairs into 4 column items
        cols4 = []
        for g in col_groups:
            if cols4 and g[0] - (cols4[-1][0] + cols4[-1][1]) < 3.6:
                end_x = max(cols4[-1][0] + cols4[-1][1], g[0] + g[1])
                cols4[-1] = (cols4[-1][0], round(end_x - cols4[-1][0], 2))
            else:
                cols4.append(g)
        for c_i, (cx, cw) in enumerate(cols4[:4]):
            sub = split_row_clusters(gray, cx, cx + cw + 0.2, ry, ry + rh, thr=175, gap_pct=0.55)
            syl_x, syl_w = (sub[-1][0], sub[-1][1]) if len(sub) >= 2 else (round(cx + 4.2, 2), round(max(3.5, cw - 4.2), 2))
            left_x = round(min(cx, syl_x - 4.8), 2)
            items.append({
                "idx": r_i * 4 + c_i + 1,
                "boxRect": {"x": round(syl_x - 0.4, 2), "y": round(ry - 0.25, 2), "w": round(syl_w + 0.8, 2), "h": round(rh + 0.5, 2)},
                "lineRect": {"x": left_x, "y": round(ry - 0.2, 2), "w": round((syl_x + syl_w) - left_x, 2), "h": round(rh + 0.4, 2)},
                "playX": round(left_x - 1.8, 2),
            })
    return items


def parse_abc_pink_rows(gray, x0p, x1p, y0p, y1p, expected_n):
    rows = ink_bands(gray, x0p, x1p, y0p, y1p, thr=175, min_h=0.8)[:expected_n]
    out = []
    for idx, (rx, ry, rw, rh) in enumerate(rows):
        # Use finer split (1.2%) then merge into A, B, C columns by X gap
        raw_c = split_row_clusters(gray, rx, min(92.0, rx + rw + 1.0), ry, ry + rh, thr=175, gap_pct=1.15)
        cols = []
        for seg in raw_c:
            # Skip number "(1)" at far left (~2-4% wide) when locating option A
            cols.append(seg)
        # Merge "(1)" + "A ..." -> keep rightmost tokens grouped around ~14% column boundaries
        merged = []
        for s in cols:
            if not merged:
                merged.append(s)
            elif len(merged) == 1 and s[0] - (merged[-1][0] + merged[-1][1]) < 2.2:
                # "(1)" before "A"
                merged[-1] = (s[0], s[1]) if merged[-1][1] < 3.5 else (merged[-1][0], round(s[0] + s[1] - merged[-1][0], 2))
            elif s[0] - (merged[-1][0] + merged[-1][1]) < 1.35:
                merged[-1] = (merged[-1][0], round(s[0] + s[1] - merged[-1][0], 2))
            else:
                merged.append(s)
        if len(merged) >= 4:
            opt_spans = merged[-3:]
        elif len(merged) == 3:
            # Strip leading "(1)" if attached
            opt_spans = [(round(merged[0][0] + 4.4, 2), round(max(5.0, merged[0][1] - 4.4), 2)) if idx >= 0 and merged[0][0] < 30.0 else merged[0], merged[1], merged[2]]
        else:
            w3 = max(8.0, (rw - 4.5) / 3.0)
            opt_spans = [(round(rx + 4.5 + k * w3, 2), round(w3 - 0.8, 2)) for k in range(3)]
        raw_zones = [
            {"key": k_lbl, "x": round(ox - 0.35, 2), "w": round(ow + 0.7, 2)}
            for k_lbl, (ox, ow) in zip(("A", "B", "C"), opt_spans)
        ]
        # Guarantee adjacent A/B/C zones never touch each other horizontally
        for k_z in range(1, len(raw_zones)):
            prev_end = raw_zones[k_z - 1]["x"] + raw_zones[k_z - 1]["w"]
            if raw_zones[k_z]["x"] < prev_end + 0.3:
                mid = round((prev_end + raw_zones[k_z]["x"]) / 2.0, 2)
                raw_zones[k_z - 1]["w"] = round(mid - 0.15 - raw_zones[k_z - 1]["x"], 2)
                delta = (mid + 0.15) - raw_zones[k_z]["x"]
                raw_zones[k_z]["x"] = round(mid + 0.15, 2)
                raw_zones[k_z]["w"] = round(max(4.0, raw_zones[k_z]["w"] - delta), 2)
        out.append({
            "idx": idx + 1,
            "y": ry,
            "h": rh,
            "zones": [
                {"key": rz["key"], "rect": {"x": rz["x"], "y": round(ry - 0.3, 2), "w": rz["w"], "h": round(rh + 0.6, 2)}}
                for rz in raw_zones
            ],
            "lineRect": {"x": round(rx - 0.4, 2), "y": round(ry - 0.2, 2), "w": round(rw + 0.8, 2), "h": round(rh + 0.4, 2)},
        })
    return out


def parse_paren_rows(gray, x0p, x1p, y0p, y1p, expected_n, skip_first_example=True, thr=145):
    rows = ink_bands(gray, x0p, x1p, y0p, y1p, thr=thr, min_h=0.6, merge_v=0.04)
    # Split any vertically fused double rows (>2.5% tall) cleanly
    fixed_rows = []
    for rx, ry, rw, rh in rows:
        if rh > 2.4:
            n_sub = max(2, int(round(rh / 1.9)))
            sh = rh / n_sub
            for k in range(n_sub):
                fixed_rows.append((rx, round(ry + k * sh, 2), rw, round(sh * 0.78, 2)))
        else:
            fixed_rows.append((rx, ry, rw, rh))
    rows = fixed_rows
    start = 1 if skip_first_example else 0
    rows = rows[start:start + expected_n]
    out = []
    for idx, (rx, ry, rw, rh) in enumerate(rows):
        pbox = find_paren_box_in_row(gray, rx - 0.5, x1p, ry, rh, thr=thr)
        if not pbox:
            pbox = {"x": round(x1p - 8.0, 2), "y": round(ry - 0.18, 2), "w": 5.0, "h": round(rh + 0.36, 2)}
        out.append({
            "idx": idx + 2 if skip_first_example else idx + 1,
            "y": ry,
            "h": rh,
            "boxRect": pbox,
            "lineRect": {"x": round(rx - 0.4, 2), "y": round(ry - 0.2, 2), "w": round(max(12.0, pbox["x"] + pbox["w"] - rx + 0.8), 2), "h": round(rh + 0.4, 2)},
        })
    return out


L_SPECS = {
    8: {
        "pdfPage": 58, "printedPage": 48, "cropY": {"top": 32.0, "bottom": 84.5},
        "m1_label": "Nghe chọn âm tiết nghe được (1–8)",
        "m1_ans": [
            ("B", "nián", ["lián", "nián"]), ("A", "rěn", ["rěn", "shěn"]),
            ("B", "tiē", ["diē", "tiē"]), ("A", "chǎn", ["chǎn", "chǎng"]),
            ("B", "lüè", ["liè", "lüè"]), ("A", "hún", ["hún", "fén"]),
            ("B", "bīng", ["bīn", "bīng"]), ("B", "kǒng", ["gǒng", "kǒng"]),
        ],
        "m2_label": "Nghe chọn từ không phải từ láy (1–4)",
        "m2_box": (24.0, 82.0, 68.0, 81.0),
        "m2_ans": [("B", "tīnglì"), ("C", "gè kè"), ("B", "kànjiàn"), ("A", "méiyǒu")],
    },
    9: {
        "pdfPage": 67, "printedPage": 57, "cropY": {"top": 32.0, "bottom": 78.0},
        "m1_label": "Nghe đánh thanh điệu cho âm tiết (1–8)",
        "m1_picks": [
            ("hǎo", ["hāo", "háo", "hǎo", "hào"]),
            ("xiè", ["xiē", "xié", "xiě", "xiè"]),
            ("nín", ["nīn", "nín", "nǐn", "nìn"]),
            ("zhōng", ["zhōng", "zhóng", "zhǒng", "zhòng"]),
            ("tóngxué", ["tōngxué", "tóngxué", "tóngxuě", "tòngxué"]),
            ("dàjiā", ["dàjiā", "dájiā", "dǎjiā", "dàjià"]),
            ("zàijiàn", ["zāijiàn", "zàijiān", "zàijiàn", "zǎijiàn"]),
            ("rènshi", ["rēnshi", "rénshi", "rěnshi", "rènshi"]),
        ],
        "m2_label": "Nghe chọn âm tiết khác thanh điệu (1–4)",
        "m2_box": (25.0, 80.0, 62.0, 75.5),
        "m2_ans": [("B", "xiǎo"), ("A", "chàng"), ("C", "xué"), ("C", "dì")],
    },
    10: {
        "pdfPage": 78, "printedPage": 66, "cropY": {"top": 32.0, "bottom": 81.5},
        "m1_label": "Nghe đánh thanh điệu cho âm tiết (1–8)",
        "m1_picks": [
            ("duì", ["duī", "duí", "duǐ", "duì"]),
            ("jiā", ["jiā", "jiá", "jiǎ", "jià"]),
            ("guó", ["guō", "guó", "guǒ", "guò"]),
            ("xiǎng", ["xiāng", "xiáng", "xiǎng", "xiàng"]),
            ("chāoshì", ["chāoshì", "cháoshì", "chāoshí", "chàoshì"]),
            ("niúnǎi", ["niūnǎi", "niúnǎi", "niǔnǎi", "niùnài"]),
            ("shàngwǔ", ["shāngwǔ", "shángwǔ", "shǎngwǔ", "shàngwǔ"]),
            ("diànyǐng", ["diānyǐng", "diányǐng", "diǎnyǐng", "diànyǐng"]),
        ],
        "m2_label": "Nghe chọn âm tiết khác thanh điệu (1–5)",
        "m2_box": (24.0, 78.0, 63.0, 78.0),
        "m2_ans": [("C", "zhuō"), ("B", "chá"), ("B", "qù"), ("A", "yǒu"), ("C", "yīyuàn")],
    },
    11: {
        "pdfPage": 87, "printedPage": 75, "cropY": {"top": 32.0, "bottom": 83.0},
        "m1_label": "Nghe đánh thanh điệu cho âm tiết (1–8)",
        "m1_picks": [
            ("chàng", ["chāng", "cháng", "chǎng", "chàng"]),
            ("lěng", ["lēng", "léng", "lěng", "lèng"]),
            ("huí", ["huī", "huí", "huǐ", "huì"]),
            ("shuìjiào", ["shuījiào", "shuíjiào", "shuǐjiào", "shuìjiào"]),
            ("píngguǒ", ["pīngguǒ", "píngguǒ", "pǐngguǒ", "pìngguǒ"]),
            ("jīdàn", ["jīdàn", "jídàn", "jǐdàn", "jìdàn"]),
            ("dàxuéshēng", ["dàxuéshēng", "dáxuéshēng", "dàxuěshēng", "dàxuéshèng"]),
            ("diànyǐngyuàn", ["diànyīngyuàn", "diànyǐngyuàn", "diányǐngyuàn", "diǎnyǐngyuàn"]),
        ],
        "m2_label": "Nghe chọn âm tiết khác thanh điệu (1–5)",
        "m2_box": (26.0, 84.0, 64.0, 80.5),
        "m2_ans": [("A", "mǎi"), ("C", "rè"), ("C", "xiàbān"), ("B", "hǎotīng"), ("B", "zhōngxuéshēng")],
    },
    12: {
        "pdfPage": 96, "printedPage": 84, "cropY": {"top": 32.5, "bottom": 91.5},
        "m1_type": "abc",
        "m1_box": (22.0, 80.0, 49.0, 61.5),
        "m1_ans": [("B", "shuì"), ("A", "wèntí"), ("B", "fēicháng"), ("C", "duìbuqǐ")],
        "m2_type": "match",
        "m2_box": (59.5, 75.5, 72.5, 88.5),
        "m2_words": [("老师", "4", "lǎoshī"), ("谢谢", "6", "xièxie"), ("孩子", "5", "háizi"), ("名字", "2", "míngzi"), ("中国", "3", "Zhōngguó")],
    },
    13: {
        "pdfPage": 105, "printedPage": 93, "cropY": {"top": 32.0, "bottom": 90.5},
        "m1_type": "abc",
        "m1_box": (25.0, 84.0, 48.5, 60.5),
        "m1_ans": [("B", "shuǐguǒ"), ("A", "xuéxí"), ("B", "xiě Hànzì"), ("C", "zhǎo tóngxué")],
        "m2_type": "match",
        "m2_box": (60.0, 77.5, 72.0, 88.0),
        "m2_words": [("饺子", "5", "jiǎozi"), ("公司", "2", "gōngsī"), ("朋友", "6", "péngyou"), ("先生", "3", "xiānsheng"), ("工作", "4", "gōngzuò")],
    },
    14: {
        "pdfPage": 114, "printedPage": 102, "cropY": {"top": 32.0, "bottom": 67.5},
        "m1_type": "match",
        "m1_box": (55.5, 74.5, 49.0, 65.5),
        "m1_words": [("女儿", "5", "nǚ'ér"), ("好玩儿", "6", "hǎowánr"), ("没关系", "2", "méi guānxi"), ("男朋友", "3", "nánpéngyou"), ("不客气", "4", "bú kèqi")],
        "m2_same_page": False, "m2_pdfPage": 115, "m2_printedPage": 103,
        "m2_box": (20.0, 90.0, 23.0, 39.5),
        "m2_type": "tone_sent",
        "m2_picks": ["A", "B"],
        "m2_items": [
            ("B", "Nǐ shì nǎ guó rén?", "Bạn là người nước nào? (Nghi vấn → B)"),
            ("A", "Wǒ jiào Lǐ Wén.", "Tôi tên là Lý Văn. (Trần thuật → A)"),
            ("A", "Jīntiān wǒ xiūxi.", "Hôm nay tôi nghỉ. (Trần thuật → A)"),
            ("B", "Shéi shì lǎoshī?", "Ai là giáo viên? (Nghi vấn → B)"),
            ("A", "Wǒ xiǎng qù chāoshì mǎi dōngxi.", "Tôi muốn đi siêu thị mua đồ. (Trần thuật → A)"),
        ],
    },
    15: {
        "pdfPage": 123, "printedPage": 111, "cropY": {"top": 32.0, "bottom": 67.5},
        "m1_type": "match",
        "m1_box": (61.5, 81.5, 48.5, 65.0),
        "m1_words": [("说话", "4", "shuōhuà"), ("坐飞机", "6", "zuò fēijī"), ("没看见", "2", "méi kànjiàn"), ("哪些人", "3", "nǎxiē rén"), ("什么时候", "5", "shénme shíhou")],
        "m2_same_page": False, "m2_pdfPage": 124, "m2_printedPage": 112, "m2_cropY": {"top": 6.5, "bottom": 27.5},
        "m2_box": (18.5, 86.0, 9.0, 24.5),
        "m2_type": "tone_sent",
        "m2_picks": ["A", "B", "C", "D"],
        "m2_items": [
            ("A", "Wǒ ài chī shuǐguǒ.", "Tôi thích ăn hoa quả. (Trần thuật → A)"),
            ("C", "Zhè jiàn yīfu zhēn piàoliang!", "Bộ quần áo này đẹp thật đấy! (Cảm thán → C)"),
            ("B", "Nǐmen qù nǎlǐ?", "Các bạn đi đâu vậy? (Nghi vấn → B)"),
            ("D", "Qǐng zuò.", "Mời ngồi. (Cầu khiến → D)"),
            ("B", "Yǔ dà ma?", "Mưa to không? (Nghi vấn → B)"),
        ],
    },
}


def make_audit_png(rgb, page_cfg, out_name):
    im = Image.fromarray(rgb)
    H, W = im.size[1], im.size[0]
    if page_cfg.get("cropY"):
        ct, cb = page_cfg["cropY"]["top"], page_cfg["cropY"]["bottom"]
        y0, y1 = int(ct / 100 * H), int(cb / 100 * H)
        im = im.crop((0, y0, W, y1))
        map_y = lambda y: (y - ct) / max(1, cb - ct) * im.size[1]
        map_h = lambda h: h / max(1, cb - ct) * im.size[1]
    else:
        map_y = lambda y: y / 100 * im.size[1]
        map_h = lambda h: h / 100 * im.size[1]
    draw = ImageDraw.Draw(im)
    iw = im.size[0]
    for sp in page_cfg.get("sectionAudioPins", []):
        cx, cy = sp["pos"]["x"] / 100 * iw, map_y(sp["pos"]["y"])
        draw.rectangle([cx - 28, cy - 9, cx + 28, cy + 9], outline=(185, 28, 28), width=2)
    for cue in page_cfg.get("lineCues", []):
        r = cue["rect"]
        draw.line([(r["x"] / 100 * iw, map_y(r["y"] + r["h"])), ((r["x"] + r["w"]) / 100 * iw, map_y(r["y"] + r["h"]))], fill=(220, 38, 38), width=2)
    for ov in page_cfg.get("questionOverlays", []):
        if ov.get("playPos"):
            px, py = ov["playPos"]["x"] / 100 * iw, map_y(ov["playPos"]["y"])
            draw.ellipse([px - 7, py - 7, px + 7, py + 7], outline=(185, 28, 28), width=2)
        if ov.get("infoPos"):
            px, py = ov["infoPos"]["x"] / 100 * iw, map_y(ov["infoPos"]["y"])
            draw.ellipse([px - 7, py - 7, px + 7, py + 7], outline=(217, 119, 6), width=2)
        for z in ov.get("zones", []):
            r = z["rect"]
            draw.rectangle([r["x"] / 100 * iw, map_y(r["y"]), (r["x"] + r["w"]) / 100 * iw, map_y(r["y"]) + map_h(r["h"])], outline=(37, 99, 235), width=2)
        if ov.get("boxRect"):
            r = ov["boxRect"]
            draw.rectangle([r["x"] / 100 * iw, map_y(r["y"]), (r["x"] + r["w"]) / 100 * iw, map_y(r["y"]) + map_h(r["h"])], outline=(16, 185, 129), width=2)
    im.save(os.path.join(AUDIT_DIR, out_name))


def main():
    doc = fitz.open(PDF_PATH)
    ac = json.load(open(AUDIO_CACHE, encoding="utf-8"))

    for lnum in range(8, 16):
        spec = L_SPECS[lnum]
        bpath = os.path.join(OUT_DIR, f"hsk1-l{lnum:02d}.json")
        bundle = json.load(open(bpath, encoding="utf-8"))

        # Idempotent strip any prior yuyin injection
        bundle["overlay"]["pages"] = [
            p for p in bundle["overlay"]["pages"]
            if p["printedPage"] not in (spec["printedPage"], spec.get("m2_printedPage"))
            or (lnum == 14 and p["printedPage"] == 103)
        ]
        if lnum == 14:
            for p in bundle["overlay"]["pages"]:
                if p["printedPage"] == 103:
                    p["questionOverlays"] = [o for o in p.get("questionOverlays", []) if "-yy-" not in o["questionId"]]
                    p["sectionAudioPins"] = [s for s in p.get("sectionAudioPins", []) if "-yy-" not in s["id"]]
                    p["lineCues"] = [c for c in p.get("lineCues", []) if "-yy-" not in c["id"]]
                    p.pop("cropY", None)
        bundle["worksheet"]["sections"] = [
            s for s in bundle["worksheet"]["sections"] if not str(s.get("id", "")).endswith("-yuyin")
        ]

        aud_key = f"l{lnum:02d}_yuyin"
        ae = ac[aud_key]
        dur = ae["duration"]
        rgb1, gray1 = render_page(doc, spec["pdfPage"])

        p1_ov = []
        p1_cues = []
        p1_ws_qs = []

        # Section 1 on pdfPage
        if lnum == 8:
            items1 = parse_l08_m1(gray1)
            times1 = find_audio_times(ae, len(items1), 61.0, 106.0)
            for it, (ans_k, ans_py, choices), (t0, t1) in zip(items1, spec["m1_ans"], times1):
                qid = f"hsk1-l08-yy-m1-{it['idx']}"
                qnum = f"P1.{it['idx']}"
                p1_ov.append({
                    "questionId": qid,
                    "kind": "text_zones",
                    "playPos": {"x": round(it["zones"][0]["rect"]["x"] - 6.2, 2), "y": round(it["rowY"] + it["rowH"] / 2, 2)},
                    "infoPos": {"x": round(it["zones"][1]["rect"]["x"] + it["zones"][1]["rect"]["w"] + 2.2, 2), "y": round(it["rowY"] + it["rowH"] / 2, 2)},
                    "zones": it["zones"],
                })
                p1_cues.append({
                    "id": f"hsk1-l08-yy-m1-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"({it['idx']}) {ans_py}", "pinyin": ans_py,
                    "textVi": f"Đáp án chuẩn mục 1 câu ({it['idx']}): {ans_py} ({'trái' if ans_k == 'A' else 'phải'}).",
                    "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": ans_py, "transcriptPinyin": ans_py,
                    "transcriptVi": f"Băng đọc âm tiết: {ans_py}.",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": "A", "labelZh": choices[0]}, {"key": "B", "labelZh": choices[1]}],
                    "acceptedAnswers": [ans_k],
                    "hintVi": "Nghe kỹ thanh mẫu và vận mẫu khác biệt giữa 2 âm tiết rồi chạm thẳng vào âm tiết nghe được.",
                    "explanationVi": f"Đáp án chuẩn theo sách bài tập: {ans_py}.",
                })
        elif lnum in (9, 10, 11):
            items1 = parse_l09_11_m1(gray1)
            assert len(items1) == 8, f"L{lnum} M1 got {len(items1)}"
            t_win_end = 104.0 if lnum == 10 else 112.0
            times1 = find_audio_times(ae, 8, 61.0, t_win_end)
            for it, (ans_py, picks), (t0, t1) in zip(items1, spec["m1_picks"], times1):
                qid = f"hsk1-l{lnum:02d}-yy-m1-{it['idx']}"
                qnum = f"P1.{it['idx']}"
                p1_ov.append({
                    "questionId": qid, "kind": "blank_pick", "isOverPrintedText": True,
                    "boxRect": it["boxRect"], "pickChoices": picks,
                    "playPos": {"x": it["playX"], "y": round(it["boxRect"]["y"] + it["boxRect"]["h"] / 2, 2)},
                })
                p1_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m1-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"({it['idx']}) {ans_py}", "pinyin": ans_py,
                    "textVi": f"Thanh điệu chuẩn câu ({it['idx']}): {ans_py}.", "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": ans_py, "transcriptPinyin": ans_py,
                    "transcriptVi": f"Băng đọc: {ans_py}.",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": c, "labelZh": c} for c in picks],
                    "acceptedAnswers": [ans_py],
                    "hintVi": "Chạm vào gạch chấm dưới âm tiết để chọn thanh điệu đúng vừa nghe được.",
                    "explanationVi": f"Đáp án chuẩn: {ans_py}.",
                })
        elif lnum in (12, 13):
            bx0, bx1, by0, by1 = spec["m1_box"]
            rows1 = parse_abc_pink_rows(gray1, bx0, bx1, by0, by1, len(spec["m1_ans"]))
            times1 = find_audio_times(ae, len(rows1), 57.0, 108.0)
            for it, (ans_k, ans_py), (t0, t1) in zip(rows1, spec["m1_ans"], times1):
                qid = f"hsk1-l{lnum:02d}-yy-m1-{it['idx']}"
                qnum = f"P1.{it['idx']}"
                p1_ov.append({
                    "questionId": qid, "kind": "text_zones", "zones": it["zones"],
                    "playPos": {"x": 20.5, "y": round(it["y"] + it["h"] / 2, 2)},
                    "infoPos": {"x": 85.0, "y": round(it["y"] + it["h"] / 2, 2)},
                })
                p1_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m1-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"({it['idx']}) {ans_k} {ans_py}", "pinyin": ans_py,
                    "textVi": f"Đáp án chuẩn câu ({it['idx']}): {ans_k} ({ans_py}) có thanh điệu khác nhóm.", "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": f"{ans_k}. {ans_py}", "transcriptPinyin": ans_py,
                    "transcriptVi": f"Âm tiết khác thanh điệu là phương án {ans_k} ({ans_py}).",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": k, "labelZh": k} for k in ("A", "B", "C")],
                    "acceptedAnswers": [ans_k],
                    "hintVi": "Nghe lần lượt A, B, C và chạm chọn âm tiết có thanh điệu khác với 2 âm còn lại.",
                    "explanationVi": f"Đáp án chuẩn: {ans_k} ({ans_py}).",
                })
        elif lnum in (14, 15):
            bx0, bx1, by0, by1 = spec["m1_box"]
            rows1 = parse_paren_rows(gray1, bx0, bx1, by0, by1, len(spec["m1_words"]), skip_first_example=True)
            times1 = find_audio_times(ae, len(rows1), 69.0, 106.0)
            for it, (zh, ans_num, py), (t0, t1) in zip(rows1, spec["m1_words"], times1):
                qid = f"hsk1-l{lnum:02d}-yy-m1-{it['idx']}"
                qnum = f"P1.{it['idx']}"
                p1_ov.append({
                    "questionId": qid, "kind": "blank_pick", "boxRect": it["boxRect"],
                    "pickChoices": ["2", "3", "4", "5", "6"],
                    "playPos": {"x": round(it["lineRect"]["x"] - 1.8, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                    "infoPos": {"x": round(it["boxRect"]["x"] + it["boxRect"]["w"] + 3.6, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                })
                p1_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m1-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"{zh} ({ans_num})", "pinyin": py,
                    "textVi": f"Từ «{zh}» ({py}) ghép với số ({ans_num}).", "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": zh, "transcriptPinyin": py,
                    "transcriptVi": f"Số ({ans_num}) đọc: {py} — {zh}.",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": k, "labelZh": k} for k in ("2", "3", "4", "5", "6")],
                    "acceptedAnswers": [ans_num],
                    "hintVi": "Nghe âm tiết mang số (2)–(6) rồi chạm vào dấu ngoặc trống để chọn đúng số tương ứng.",
                    "explanationVi": f"Đáp án chuẩn: {zh} ({py}) là số ({ans_num}).",
                })

        # Section 2 (same page for 8..13, next page for 14..15)
        if lnum in (8, 9, 10, 11):
            bx0, bx1, by0, by1 = spec["m2_box"]
            rows2 = parse_abc_pink_rows(gray1, bx0, bx1, by0, by1, len(spec["m2_ans"]))
            t2_start = 122.0 if lnum in (8, 9) else 115.0
            times2 = find_audio_times(ae, len(rows2), t2_start, dur - 2.0)
            for it, (ans_k, ans_py), (t0, t1) in zip(rows2, spec["m2_ans"], times2):
                qid = f"hsk1-l{lnum:02d}-yy-m2-{it['idx']}"
                qnum = f"P2.{it['idx']}"
                p1_ov.append({
                    "questionId": qid, "kind": "text_zones", "zones": it["zones"],
                    "playPos": {"x": 20.5, "y": round(it["y"] + it["h"] / 2, 2)},
                    "infoPos": {"x": 85.0, "y": round(it["y"] + it["h"] / 2, 2)},
                })
                p1_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m2-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"({it['idx']}) {ans_k} {ans_py}", "pinyin": ans_py,
                    "textVi": f"Đáp án chuẩn mục 2 câu ({it['idx']}): {ans_k} ({ans_py}).", "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": f"{ans_k}. {ans_py}", "transcriptPinyin": ans_py,
                    "transcriptVi": f"Đáp án đúng là phương án {ans_k} ({ans_py}).",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": k, "labelZh": k} for k in ("A", "B", "C")],
                    "acceptedAnswers": [ans_k],
                    "hintVi": "Nghe kỹ từng nhóm A, B, C rồi chạm thẳng vào phương án đúng trên sách.",
                    "explanationVi": f"Đáp án chuẩn theo sách: {ans_k} ({ans_py}).",
                })
        elif lnum in (12, 13):
            bx0, bx1, by0, by1 = spec["m2_box"]
            rows2 = parse_paren_rows(gray1, bx0, bx1, by0, by1, len(spec["m2_words"]), skip_first_example=True)
            times2 = find_audio_times(ae, len(rows2), 124.0, dur - 2.0)
            for it, (zh, ans_num, py), (t0, t1) in zip(rows2, spec["m2_words"], times2):
                qid = f"hsk1-l{lnum:02d}-yy-m2-{it['idx']}"
                qnum = f"P2.{it['idx']}"
                p1_ov.append({
                    "questionId": qid, "kind": "blank_pick", "boxRect": it["boxRect"],
                    "pickChoices": ["2", "3", "4", "5", "6"],
                    "playPos": {"x": round(bx0 - 4.2, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                    "infoPos": {"x": round(bx1 + 3.2, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                })
                p1_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m2-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ âm {qnum}",
                    "textZh": f"{zh} ({ans_num})", "pinyin": py,
                    "textVi": f"Từ «{zh}» ({py}) ghép với số ({ans_num}).", "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["printedPage"]),
                    "transcriptZh": zh, "transcriptPinyin": py,
                    "transcriptVi": f"Số ({ans_num}) đọc: {py} — {zh}.",
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": k, "labelZh": k} for k in ("2", "3", "4", "5", "6")],
                    "acceptedAnswers": [ans_num],
                    "hintVi": "Nghe âm tiết mang số (2)–(6) rồi chạm vào ngoặc trống chọn đúng số tương ứng.",
                    "explanationVi": f"Đáp án chuẩn: {zh} ({py}) là số ({ans_num}).",
                })

        yuyin_p1 = {
            "pdfPage": spec["pdfPage"],
            "printedPage": spec["printedPage"],
            "skill": "listening",
            "sectionBadge": f"Trang {spec['printedPage']:02d} · Nghe Ngữ âm Bài {lnum} (语音)",
            "sectionGuideVi": "Bấm Nghe ngữ âm rồi chọn đáp án ngay trên sách (không che chữ).",
            "cropY": spec["cropY"],
            "sectionAudioPins": [{
                "id": f"hsk1-l{lnum:02d}-yy-top",
                "label": "Nghe Ngữ âm",
                "align": "left",
                "pos": {"x": 49.0, "y": 35.3},
                "trackMatch": "语音",
                "startSec": 43.0,
            }],
            "lineCues": p1_cues,
            "questionOverlays": p1_ov,
        }
        make_audit_png(rgb1, yuyin_p1, f"l{lnum:02d}_p{spec['printedPage']:03d}.png")

        extra_pages = [yuyin_p1]
        if lnum in (14, 15):
            rgb2, gray2 = render_page(doc, spec["m2_pdfPage"])
            bx0, bx1, by0, by1 = spec["m2_box"]
            rows2 = parse_paren_rows(gray2, bx0, bx1, by0, by1, len(spec["m2_items"]), skip_first_example=True)
            times2 = find_audio_times(ae, len(rows2), 132.0, dur - 2.0)
            p2_ov, p2_cues = [], []
            for it, (ans_k, sent_py, sent_vi), (t0, t1) in zip(rows2, spec["m2_items"], times2):
                qid = f"hsk1-l{lnum:02d}-yy-m2-{it['idx']}"
                qnum = f"P2.{it['idx']}"
                p2_ov.append({
                    "questionId": qid, "kind": "blank_pick", "boxRect": it["boxRect"],
                    "pickChoices": spec["m2_picks"],
                    "playPos": {"x": round(bx0 - 2.2, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                    "infoPos": {"x": round(bx1 + 2.4, 2), "y": round(it["y"] + it["h"] / 2, 2)},
                })
                p2_cues.append({
                    "id": f"hsk1-l{lnum:02d}-yy-m2-c{it['idx']}", "trackMatch": "语音", "startSec": t0, "endSec": t1,
                    "rect": it["lineRect"], "speaker": f"Ngữ điệu {qnum}",
                    "textZh": f"({it['idx']}) {sent_py}", "pinyin": sent_py,
                    "textVi": sent_vi, "style": "underline",
                })
                p1_ws_qs.append({
                    "id": qid, "num": qnum, "type": "listen_mcq", "pageNum": str(spec["m2_printedPage"]),
                    "transcriptZh": sent_py, "transcriptPinyin": sent_py,
                    "transcriptVi": sent_vi,
                    "audioSlice": {"trackMatch": "语音", "startSec": t0, "endSec": t1},
                    "options": [{"key": k, "labelZh": k} for k in spec["m2_picks"]],
                    "acceptedAnswers": [ans_k],
                    "hintVi": "Nghe ngữ điệu cuối câu rồi chạm vào dấu ngoặc trống để chọn A/B" + ("/C/D." if lnum == 15 else "."),
                    "explanationVi": sent_vi,
                })

            if lnum == 14:
                # Merge onto existing printedPage 103 cleanly without touching writing section
                for pg in bundle["overlay"]["pages"]:
                    if pg["printedPage"] == 103:
                        pg["sectionBadge"] = "Trang 103 · Ngữ điệu (Mục 2) & Luyện viết Bài 14"
                        pg["sectionGuideVi"] = "Nghe & chọn A/B cho câu (2)–(6) ở nửa trên; tô nét viết chữ Hán ở nửa dưới và chụp ảnh vở nộp chung."
                        pg["cropY"] = {"top": 11.5, "bottom": 95.5}
                        pg.setdefault("sectionAudioPins", []).append({
                            "id": "hsk1-l14-yy-m2-top", "label": "Nghe Mục 2", "align": "left",
                            "pos": {"x": 78.0, "y": 20.6}, "trackMatch": "语音", "startSec": 110.0,
                        })
                        pg.setdefault("lineCues", []).extend(p2_cues)
                        pg["questionOverlays"] = p2_ov + pg.get("questionOverlays", [])
                        make_audit_png(rgb2, pg, "l14_p103.png")
            else:
                yuyin_p2 = {
                    "pdfPage": spec["m2_pdfPage"], "printedPage": spec["m2_printedPage"], "skill": "listening",
                    "sectionBadge": "Trang 112 · Nghe phân biệt ngữ điệu (2–6)",
                    "sectionGuideVi": "Nghe câu và chạm vào ngoặc trống để chọn A (trần thuật), B (nghi vấn), C (cảm thán) hoặc D (cầu khiến).",
                    "cropY": spec["m2_cropY"],
                    "sectionAudioPins": [{
                        "id": "hsk1-l15-yy-m2-top", "label": "Nghe Mục 2", "align": "left",
                        "pos": {"x": 62.0, "y": 10.7}, "trackMatch": "语音", "startSec": 106.0,
                    }],
                    "lineCues": p2_cues, "questionOverlays": p2_ov,
                }
                make_audit_png(rgb2, yuyin_p2, "l15_p112.png")
                extra_pages.append(yuyin_p2)

        bundle["overlay"]["pages"] = extra_pages + bundle["overlay"]["pages"]
        bundle["worksheet"]["sections"] = [{
            "id": f"hsk1-l{lnum:02d}-yuyin",
            "partLabel": f"Ngữ âm Bài {lnum} (语音)",
            "skill": "listening",
            "titleVi": "Bài tập Nghe – Ngữ âm đầu bài",
            "audioTrackMatch": "语音",
            "questions": p1_ws_qs,
        }] + bundle["worksheet"]["sections"]

        with open(bpath, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, indent=2)
        print(f"[HSK1 YUYIN L{lnum:02d}] +{len(p1_ws_qs)} questions -> total pages={len(bundle['overlay']['pages'])}, total Q={sum(len(s['questions']) for s in bundle['worksheet']['sections'])}")


if __name__ == "__main__":
    main()
