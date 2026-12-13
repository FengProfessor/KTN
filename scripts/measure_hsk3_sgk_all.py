import json
import os
import re
import sys
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw
from pypinyin import Style, pinyin

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_all_hsk_overlays import nonwhite_ratio

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
SGK_PDF = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SGK.pdf")
AUDIO_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_audio_cache.json"
VI_TRANS_JSON = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_vi_trans.json"
OUT_DIR = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons")
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_all_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)

HSK3_CID = "6b1817bc5c4bbe2a8257d2ef"
OFFSET = 12
STARTS = [1, 10, 19, 29, 38, 47, 57, 67, 76, 86, 95, 104, 115, 124, 133, 144, 154, 163, 174]

LESSONS_META = {
    2: ("你们想吃什么就点什么", "Các em muốn ăn món gì thì gọi món đó"),
    3: ("这个小区挺好的", "Khu dân cư này khá tốt"),
    4: ("这家宾馆跟别的都不一样", "Khách sạn này không giống như những khách sạn khác"),
    5: ("这样的照片才好看", "Những bức ảnh như thế này mới đẹp"),
    6: ("高铁上还可以点外卖", "Trên tàu cao tốc vẫn có thể đặt đồ ăn giao tận nơi"),
    7: ("那条裙子比短裤更好看", "Chiếc váy đó đẹp hơn quần soóc"),
    8: ("今天我出院了", "Hôm nay tôi xuất viện rồi"),
    9: ("打不好没关系", "Chơi không tốt cũng không sao"),
    10: ("你明天再把书还给我", "Ngày mai em trả lại sách cho cô nhé"),
    11: ("看来我没办法解决这个问题", "Xem ra em không thể giải quyết vấn đề này"),
    12: ("这个季节天气变化很快", "Thời tiết thay đổi rất nhanh vào mùa này"),
    13: ("我的新邻居来自英国", "Hàng xóm mới của tôi đến từ Vương quốc Anh"),
    14: ("这本书被别人借走了", "Quyển sách này đã bị người khác mượn rồi"),
    15: ("我是半个南京人", "Em cũng là một nửa người Nam Kinh"),
    16: ("我听说有的熊猫出国了", "Con nghe nói có một số con gấu trúc đã ra nước ngoài"),
    17: ("我要多向认真的人学习", "Mình sẽ học hỏi từ những người cẩn thận"),
    18: ("我学会了包饺子", "Cháu đã học được cách gói sủi cảo"),
}

BANNED_WORDS_RE = re.compile(r"\b(SLA|CSV|KPI|API|PDF\.js|CDN|Supabase|Range)\b", re.I)


def to_pinyin(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def is_clean_vi_line(s: str) -> bool:
    clean = s.strip()
    if not clean or len(clean) < 8:
        return False
    if re.search(r"Ph[aẩ]n dịch|New HSK|Gi[aá]o trình|^[ìiI][Rkx][xkyv]?\s*\d*", clean, re.I):
        return False
    # Must contain mostly real Vietnamese words/spaces, not OCR glyph noise like #liJ4tl3is or {3}
    vi_letters = len(re.findall(r"[A-Za-zÀ-ỹ]", clean))
    noise_chars = len(re.findall(r"[#{}|<>\[\]~`^\\]", clean))
    if noise_chars > 0 and vi_letters < 14:
        return False
    return vi_letters >= max(6, len(clean) * 0.45)


def find_r_split(L, b_idx, R):
    est = int(round((b_idx / max(1, len(L))) * len(R)))
    for j in range(max(1, est - 3), min(len(R), est + 4)):
        prev_ln = R[j - 1].strip()
        cur_ln = R[j].strip()
        if (
            len(cur_ln) <= 14
            and not re.search(r"^(Bạch|Lý|Vương|Lưu|Trần|Chú|Cô|Bạn|Dương|Đông)", cur_ln)
            and re.search(r"[#<>{}|~^=0-9@]", cur_ln)
        ):
            return j + 1
        if prev_ln.endswith(".") and re.match(r"^([ìiI1l][RrkKkxX]{1,2}|[1-4]$|[A-ZÀ-Ỹa-zà-ỹ\s]{1,22}:)", cur_ln):
            return j
    return est


SEC_HDR_RE = re.compile(
    r"^(?:[ìiI1lỉ][RrkKkxXyY<ỷ]{1,2}\s*([1-4])\b|(?:ifx|G#lt|Jx|Ji\s*ìRx)\s*([1-4])\b|([1-4])$|74$|24$|54$|4\s+4$|x\s*([1-4])$)",
    re.I,
)


def parse_sec_hdr(s: str):
    m = SEC_HDR_RE.match(s)
    if not m:
        return None
    if s in ("74", "24", "54", "4 4"):
        return 4
    for g in m.groups():
        if g:
            return int(g)
    return None


def lines_to_turns(raw_lines):
    all_lines = []
    for ln in raw_lines:
        ln = re.sub(r"^(?:[ìiI1lỉ][RrkKkxXyY<ỷ]{1,2}\s*[1-4]?|G#lt\s*\d?|#\S+|\{\S+\}|Joá)\s*", "", ln).strip()
        ln = BANNED_WORDS_RE.sub("", ln).strip()
        if is_clean_vi_line(ln):
            all_lines.append(ln)
    turns = []
    cur = ""
    for ln in all_lines:
        if re.match(r"^[A-ZÀ-Ỹ][A-Za-zÀ-ỹ\s]{1,26}[:;]\s*", ln):
            if cur and is_clean_vi_line(cur):
                turns.append(cur.strip())
            cur = ln
        else:
            cur = (cur + " " + ln).strip() if cur else ln
    if cur and is_clean_vi_line(cur):
        turns.append(cur.strip())
    return [t for t in turns if len(re.findall(r"[A-Za-zÀ-ỹ]", t)) >= 10]


def parse_vi_trans():
    data = json.load(open(VI_TRANS_JSON, encoding="utf-8"))
    cols = [c for c in data["columns"] if 195 <= c["pdfPage"] <= 209]
    by_lesson = {}
    cur_l = None
    # Process page by page using horizontal-band splits across L and R columns
    for i in range(0, len(cols), 2):
        L = cols[i]["lines"] if i < len(cols) else []
        R = cols[i + 1]["lines"] if i + 1 < len(cols) else []
        bais = [
            (idx, int(m.group(1)))
            for idx, ln in enumerate(L)
            if (m := re.match(r"^Bài\s*(\d{1,2})\b", ln.strip(), re.I)) and 1 <= int(m.group(1)) <= 18
        ]
        if not bais:
            if cur_l is not None:
                by_lesson.setdefault(cur_l, []).extend(L + R)
            continue

        r_splits = [find_r_split(L, b_idx, R) for b_idx, _ in bais]
        if bais[0][0] > 2 and cur_l is not None:
            by_lesson.setdefault(cur_l, []).extend(L[:bais[0][0]] + R[:r_splits[0]])
        for k, (b_idx, lnum) in enumerate(bais):
            l_end = bais[k + 1][0] if k + 1 < len(bais) else len(L)
            r_start = r_splits[k] if b_idx > 2 else 0
            r_end = r_splits[k + 1] if k + 1 < len(bais) else len(R)
            cur_l = lnum
            by_lesson.setdefault(cur_l, []).extend(L[b_idx + 1:l_end] + R[r_start:r_end])

    out = {}
    for lnum in range(2, 19):
        secs = {1: [], 2: [], 3: [], 4: []}
        cur_s = 1
        for ln in by_lesson.get(lnum, []):
            s = ln.strip()
            sn = parse_sec_hdr(s)
            if sn is not None and sn >= cur_s:
                cur_s = sn
                continue
            secs[cur_s].append(s)

        sec_out = {}
        for k in (1, 2, 3):
            sec_out[k] = lines_to_turns(secs[k])

        # Section 4: L03 is a dialogue; all other lessons are prose narratives -> split into clean sentences
        if lnum == 3:
            sec_out[4] = lines_to_turns(secs[4])
        else:
            raw4 = []
            for ln in secs[4]:
                ln2 = re.sub(r"^(?:[ìiI1lỉ][RrkKkxXyY<ỷ]{1,2}\s*[1-4]?|G#lt\s*\d?|#\S+|\{\S+\}|Joá)\s*", "", ln).strip()
                ln2 = BANNED_WORDS_RE.sub("", ln2).strip()
                if is_clean_vi_line(ln2):
                    raw4.append(ln2)
            full4 = re.sub(r"\s+", " ", " ".join(raw4)).strip()
            sents4 = [st.strip() for st in re.split(r"(?<=[.!?;])\s+", full4) if len(re.findall(r"[A-Za-zÀ-ỹ]", st)) >= 8]
            sec_out[4] = sents4 if sents4 else ([full4] if full4 else [])
        out[lnum] = sec_out
    return out


def orange_ch(rgb):
    return np.clip(rgb[:, :, 0].astype(np.int16) - rgb[:, :, 2].astype(np.int16), 0, 255).astype(np.uint8)


def build_sinhtu_template(doc):
    p23 = doc[22].get_pixmap(matrix=fitz.Matrix(0.8, 0.8), colorspace=fitz.csRGB)
    r23 = np.frombuffer(p23.samples, dtype=np.uint8).reshape(p23.height, p23.width, 3)
    o23 = orange_ch(r23)
    H, W = o23.shape
    roi = o23[int(0.708 * H):int(0.742 * H), int(0.515 * W):int(0.575 * W)]
    ys, xs = np.where(roi > 60)
    return roi[int(ys.min()):int(ys.max()) + 1, int(xs.min()):int(xs.min()) + int(0.048 * W)], W


def find_sinhtu_tabs(rgb, tmpl_st, tmpl_w0):
    och = orange_ch(rgb)
    sc = tmpl_w0 / float(rgb.shape[1])
    och_s = cv2.resize(och, (tmpl_w0, int(rgb.shape[0] * sc)))
    res = cv2.matchTemplate(och_s, tmpl_st, cv2.TM_CCOEFF_NORMED)
    mask = (res >= 0.62).astype(np.uint8)
    nl, _, st, _ = cv2.connectedComponentsWithStats(mask)
    tabs = []
    H, W = och_s.shape
    for k in range(1, nl):
        x, y, w, h, _ = st[k]
        sub = res[y:y + h, x:x + w]
        iy, ix = np.unravel_index(np.argmax(sub), sub.shape)
        xp, yp = (x + ix) / W * 100.0, (y + iy) / H * 100.0
        if 5.0 <= yp <= 92.0:
            tabs.append((round(xp, 2), round(yp, 2)))
    tabs.sort(key=lambda z: z[1])
    return tabs


def find_bubbles(rgb):
    H, W = rgb.shape[:2]
    r, g, b = rgb[:, :, 0].astype(int), rgb[:, :, 1].astype(int), rgb[:, :, 2].astype(int)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    warm = (((r - b) >= 10) & (r >= 165) & (g >= 110) & (b <= 238)).astype(np.uint8) * 255
    warm_c = cv2.morphologyEx(warm, cv2.MORPH_CLOSE, np.ones((3, 5), np.uint8))
    cnts, _ = cv2.findContours(warm_c, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    out = []
    for c in cnts:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp, wp, hp = x / W * 100.0, y / H * 100.0, w / W * 100.0, h / H * 100.0
        if not (9.0 <= xp <= 24.5 and 26.0 <= wp <= 84.0 and 2.5 <= hp <= 22.0 and 6.0 <= yp <= 93.0):
            continue
        iy0, iy1 = y + max(3, int(0.18 * h)), y + h - max(3, int(0.18 * h))
        ix0, ix1 = x + max(5, int(0.08 * w)), x + w - max(5, int(0.08 * w))
        if iy1 <= iy0 or ix1 <= ix0:
            continue
        if float(np.mean(np.min(rgb[iy0:iy1, ix0:ix1], axis=2) > 224)) < 0.58:
            continue
        ax0, ax1 = max(0, x - int(0.085 * W)), max(1, x - int(0.006 * W))
        ay0, ay1 = max(0, y - int(0.005 * H)), min(H, y + h + int(0.005 * H))
        av = gray[ay0:ay1, ax0:ax1]
        if av.size == 0 or float(np.mean(av < 215)) < 0.035:
            continue
        out.append({"x": round(xp, 2), "y": round(yp, 2), "w": round(wp, 2), "h": round(hp, 2)})
    out.sort(key=lambda z: (z["y"], -z["w"]))
    clean = []
    for bb in out:
        if any(abs(bb["y"] - ex["y"]) < 1.8 and abs(bb["x"] - ex["x"]) < 2.2 for ex in clean):
            continue
        clean.append(bb)
    return clean


def project_text_rows(gray, x0p, x1p, y0p, y1p, dark_thr=182, min_h_pct=0.9, min_w_pct=3.5):
    H, W = gray.shape
    px0 = max(0, int(x0p / 100.0 * W))
    px1 = min(W, int(x1p / 100.0 * W))
    py0 = max(0, int(y0p / 100.0 * H))
    py1 = min(H, int(y1p / 100.0 * H))
    if py1 <= py0 + 4 or px1 <= px0 + 8:
        return []
    sub = gray[py0:py1, px0:px1] < dark_thr
    row_has = np.sum(sub, axis=1) >= max(3, int(0.008 * (px1 - px0)))
    # Merge tiny 1-2px vertical gaps within diacritics/strokes
    row_has = cv2.dilate(row_has.astype(np.uint8).reshape(-1, 1), np.ones((3, 1), np.uint8)).ravel() > 0
    rows = []
    in_r, st = False, 0
    for i, v in enumerate(row_has):
        if v and not in_r:
            in_r, st = True, i
        elif not v and in_r:
            in_r = False
            rows.append((st, i))
    if in_r:
        rows.append((st, len(row_has)))

    out = []
    for r0, r1 in rows:
        ry0 = (py0 + r0) / H * 100.0
        ry1 = (py0 + r1) / H * 100.0
        if ry1 - ry0 < min_h_pct or ry1 - ry0 > 6.5:
            continue
        col_has = np.any(sub[r0:r1, :], axis=0)
        xs = np.where(col_has)[0]
        if len(xs) < 4:
            continue
        lx0 = (px0 + int(xs[0])) / W * 100.0
        lx1 = (px0 + int(xs[-1]) + 1) / W * 100.0
        if lx1 - lx0 < min_w_pct:
            continue
        out.append({
            "x": round(max(x0p, lx0 - 0.4), 2),
            "y": round(ry0, 2),
            "w": round(min(x1p - x0p, lx1 - lx0 + 0.8), 2),
            "h": round(max(1.55, ry1 - ry0 + 0.25), 2),
        })
    return out


def detect_vocab_table_rows(rgb, gray, tab_x: float, tab_y: float):
    H, W = rgb.shape[:2]
    narrow = tab_x >= 35.0
    x0_search = max(36.0, tab_x - 2.5) if narrow else max(4.5, tab_x - 2.5)
    x1_search = 95.0 if narrow else 94.0
    px0, px1 = int(x0_search / 100.0 * W), int(x1_search / 100.0 * W)
    py_start = int((tab_y + 1.6) / 100.0 * H)
    py_end = int(min(94.8, tab_y + 58.0) / 100.0 * H)

    roi = rgb[py_start:py_end, px0:px1]
    if roi.size == 0:
        return [{"x": round(tab_x, 2), "y": round(tab_y + 3.5, 2), "w": 42.0, "h": 3.0}]

    # Sample interior [2.8%..6.5% H, 15%..45% W] -> 85th percentile = actual table fill (white or tan)
    s_y0, s_y1 = int(0.028 * H), min(roi.shape[0], int(0.068 * H))
    samp = roi[s_y0:s_y1, int(0.15 * (px1 - px0)):int(0.45 * (px1 - px0))]
    bg = np.percentile(samp.reshape(-1, 3), 85, axis=0) if samp.size > 0 else np.array([252, 240, 225])
    bg_g = float(bg[1])

    rr, gg, bb = roi[:, :, 0].astype(float), roi[:, :, 1].astype(float), roi[:, :, 2].astype(float)
    is_orange_stroke = ((bg_g - gg) >= 14.0) & ((rr - bb) >= 18.0) & (rr > gg + 12.0)
    row_frac = np.mean(is_orange_stroke, axis=1)

    # Top border sits right at bottom of the "生词" tab [tab_y+1.8% .. tab_y+3.3%]; NEVER let search drift down to Row 1 divider!
    top_right_frac = np.mean(is_orange_stroke[:min(len(row_frac), int(0.019 * H)), int(0.35 * (px1 - px0)):int(0.95 * (px1 - px0))], axis=1)
    top_cands = np.where(top_right_frac >= 0.25)[0]
    top_y = py_start + int(top_cands[0]) if len(top_cands) else int((tab_y + 2.6) / 100.0 * H)

    # Bottom stop: solid filled orange bullet ■ (fill >= 0.72) OR flush left orange banner (wp > 8%, hp > 2.2%, x < 35%)
    y_stop = py_end
    scan_y0 = top_y + int(0.045 * H)
    if scan_y0 < py_end:
        bright_or = (
            (rgb[scan_y0:py_end, :, 0].astype(int) - rgb[scan_y0:py_end, :, 2].astype(int) >= 65)
            & (rgb[scan_y0:py_end, :, 0] >= 200)
            & (rgb[scan_y0:py_end, :, 1] <= 170)
        ).astype(np.uint8)
        nl_b, _, st_b, _ = cv2.connectedComponentsWithStats(bright_or)
        cand_stops = []
        for k in range(1, nl_b):
            bx, by, bw, bh, area = st_b[k]
            bxp, bwp, bhp = bx / W * 100.0, bw / W * 100.0, bh / H * 100.0
            fill = float(area) / max(1.0, float(bw * bh))
            if (bwp > 8.0 and bhp > 2.2 and bxp < 35.0) or (
                0.8 <= bwp <= 2.4 and 0.8 <= bhp <= 2.4 and 4.0 <= bxp <= 25.0 and fill >= 0.72
            ):
                cand_stops.append(scan_y0 + by - int(0.008 * H))
        if cand_stops:
            y_stop = min(y_stop, min(cand_stops))

    rel_top = top_y - py_start
    rel_stop = max(rel_top + 10, y_stop - py_start)
    solid = np.where(row_frac[rel_top:rel_stop] >= 0.62)[0] + rel_top
    clusters = []
    for rr_i in solid:
        if not clusters or rr_i - clusters[-1][-1] > 4:
            clusters.append([int(rr_i)])
        else:
            clusters[-1].append(int(rr_i))
    bot_cands = [
        py_start + int(np.mean(cl))
        for cl in clusters
        if (py_start + int(np.mean(cl)) - top_y) >= int(0.05 * H) and (cl[-1] - cl[0]) <= 8
    ]
    if bot_cands:
        bot_y = bot_cands[-1]
    elif bg_g < 242:
        tan_rows = np.mean((rr[rel_top:rel_stop, :] - bb[rel_top:rel_stop, :]) >= 22.0, axis=1) >= 0.45
        idx_t = np.where(tan_rows)[0]
        bot_y = (py_start + rel_top + int(idx_t[-1]) + 2) if len(idx_t) else y_stop
    else:
        last_dash = np.where(row_frac[rel_top:rel_stop] >= 0.14)[0]
        bot_y = min(y_stop, py_start + rel_top + int(last_dash[-1]) + int(0.045 * H)) if len(last_dash) else y_stop

    bot_y = min(bot_y, y_stop)
    if bot_y <= top_y + int(0.03 * H):
        bot_y = min(y_stop, top_y + int(0.15 * H))

    w_box = px1 - px0
    mid_band = is_orange_stroke[(top_y - py_start + 4):max(top_y - py_start + 5, bot_y - py_start - 4), :]
    col_frac = np.mean(mid_band, axis=0) if mid_band.shape[0] > 5 else np.zeros(w_box)

    has_vdiv, mid_x = False, None
    if not narrow and len(col_frac):
        c_sub = col_frac[int(0.40 * w_box):int(0.58 * w_box)]
        base_med = float(np.median(c_sub))
        pk = float(np.max(c_sub)) if len(c_sub) else 0.0
        if pk >= max(0.30, base_med * 2.2):
            mid_cands = np.where(c_sub >= pk * 0.72)[0]
            has_vdiv = True
            mid_x = px0 + int(0.40 * w_box) + int(np.median(mid_cands))

    def find_cells(cx0, cx1, cy0, cy1):
        if cy1 <= cy0 + 8 or cx1 <= cx0 + 20:
            return []
        c_stroke = is_orange_stroke[cy0 - py_start:cy1 - py_start, cx0 - px0:cx1 - px0]
        c_rf = np.mean(c_stroke, axis=1) >= 0.14
        divs = [cy0]
        in_d, ds = False, 0
        for r_i, v in enumerate(c_rf):
            if v and not in_d:
                in_d, ds = True, r_i
            elif not v and in_d:
                in_d = False
                yc = cy0 + (ds + r_i) // 2
                if yc - divs[-1] >= int(0.023 * H):
                    divs.append(yc)
        if cy1 - divs[-1] >= int(0.023 * H):
            divs.append(cy1)
        elif len(divs) > 1:
            divs[-1] = cy1
        cells = []
        for j in range(len(divs) - 1):
            ya, yb = divs[j] + 2, divs[j + 1] - 2
            if yb <= ya + int(0.015 * H):
                continue
            sub_g = gray[ya:yb, cx0:cx1]
            # Must contain dark black printed characters (not purely orange subheader)
            if float(np.mean(sub_g < 145)) < 0.008:
                continue
            cells.append({
                "x": round((cx0 + 0.008 * W) / W * 100.0, 2),
                "y": round(ya / H * 100.0, 2),
                "w": round((cx1 - cx0 - 0.016 * W) / W * 100.0, 2),
                "h": round((yb - ya) / H * 100.0, 2),
            })
        return cells

    if has_vdiv:
        vd_rows = np.where(np.mean(mid_band[:, max(0, mid_x - px0 - 3):min(w_box, mid_x - px0 + 4)], axis=1) > 0)[0]
        split_end = top_y + 4 + int(vd_rows[-1]) if len(vd_rows) else bot_y
        if bot_y - split_end < int(0.028 * H):
            split_end = bot_y
        cells = find_cells(px0 + int(0.01 * W), mid_x - 3, top_y, split_end) + find_cells(mid_x + 3, px1 - int(0.01 * W), top_y, split_end)
        if split_end < bot_y - int(0.025 * H):
            cells.extend(find_cells(px0 + int(0.01 * W), px1 - int(0.01 * W), split_end, bot_y))
    else:
        cells = find_cells(px0 + int(0.01 * W), px1 - int(0.01 * W), top_y, bot_y)

    if not cells:
        cells = project_text_rows(gray, x0_search + 1.5, x1_search - 1.5, top_y / H * 100.0, min(92.0, bot_y / H * 100.0))
    return cells or [{"x": round(x0_search + 1.5, 2), "y": round(tab_y + 3.5, 2), "w": round(x1_search - x0_search - 3.0, 2), "h": 3.0}]


def pair_vocab_audio(track_data: dict, n_rows: int):
    dur = float(track_data["duration"])
    fine = track_data.get("fine_islands", [])
    words = track_data.get("words", [])
    if n_rows <= 0:
        return []

    def merge_gaps(islands, gap):
        if not islands:
            return []
        m = [list(islands[0])]
        for s, e in islands[1:]:
            if s - m[-1][1] < gap:
                m[-1][1] = e
            else:
                m.append([s, e])
        return [[round(s, 2), round(e, 2)] for s, e in m if e - s >= 0.14]

    # Try finding a merge_gap whose island count == 2*n_rows (2x read!) or n_rows (grouped pairs)
    best_pair = None
    for gap in (0.22, 0.18, 0.16, 0.20, 0.14, 0.24, 0.12, 0.28, 0.10, 0.35):
        isl = merge_gaps(fine, gap)
        if len(isl) == 2 * n_rows:
            best_pair = [(isl[2 * i][0], isl[2 * i + 1][1]) for i in range(n_rows)]
            break
        if len(isl) == n_rows:
            best_pair = [(isl[i][0], isl[i][1]) for i in range(n_rows)]
            break

    if best_pair is None:
        # Clean proportional slices across active audio span [s0..s1]
        s0 = fine[0][0] if fine else 0.3
        s1 = min(dur - 0.1, fine[-1][1] + 0.15) if fine else max(1.0, dur - 0.3)
        dt = max(0.3, s1 - s0) / float(n_rows)
        best_pair = [(round(s0 + i * dt, 2), round(min(dur, s0 + (i + 1) * dt - 0.05), 2)) for i in range(n_rows)]

    out = []
    for i, (t0, t1) in enumerate(best_pair):
        t0 = max(0.0, round(float(t0), 2))
        t1 = max(t0 + 0.35, round(min(dur, float(t1)), 2))
        # Grab Whisper words overlapping [t0-0.1, t1+0.1]
        w_hits = [w[0].strip() for w in words if w[2] >= t0 - 0.1 and w[1] <= t1 + 0.1 and re.search(r"[\u4e00-\u9fff]", w[0])]
        # Deduplicate repeated 2x read word
        zh = ""
        if w_hits:
            zh = w_hits[0]
            for wh in w_hits:
                if len(wh) >= len(zh):
                    zh = wh
        if not zh:
            zh = f"生词 {i + 1}"
        out.append((t0, t1, zh))
    return out


def align_char_times_to_rows(track_data: dict, row_rects: list[dict], vi_lines: list[str], speaker_prefix: str):
    n = len(row_rects)
    if n == 0:
        return []
    dur = float(track_data["duration"])
    islands = track_data.get("rms_islands", [])
    s0 = max(0.0, islands[0][0] - 0.1) if islands else 0.3
    s1 = min(dur - 0.05, islands[-1][1] + 0.25) if islands else max(1.0, dur - 0.3)
    if s1 <= s0 + 0.5:
        s0, s1 = 0.2, max(1.0, dur - 0.2)

    ctimes = [c for c in track_data.get("char_times", []) if c[1] <= s1 + 0.4]
    # Build clean full text
    full_zh = "".join(c[0] for c in ctimes).strip() or track_data.get("text", "")
    # Compute weight of each row by its visual width
    weights = [max(4.0, r["w"]) for r in row_rects]
    tot_w = sum(weights)

    cues = []
    acc = 0.0
    total_chars = len(ctimes)
    cur_t = s0
    for idx, r in enumerate(row_rects):
        frac0 = acc / tot_w
        acc += weights[idx]
        frac1 = acc / tot_w

        if total_chars >= n * 2:
            i0 = min(total_chars - 1, int(round(frac0 * total_chars)))
            i1 = min(total_chars, max(i0 + 1, int(round(frac1 * total_chars))))
            seg_chars = ctimes[i0:i1]
            t0 = max(cur_t, round(float(seg_chars[0][1]), 2))
            t1 = round(float(seg_chars[-1][2]), 2)
            if t1 <= t0 + 0.25:
                t1 = round(min(dur, t0 + max(0.5, (s1 - s0) * (weights[idx] / tot_w))), 2)
            zh = "".join(c[0] for c in seg_chars).strip()
        else:
            t0 = round(s0 + frac0 * (s1 - s0), 2)
            t1 = round(max(t0 + 0.35, s0 + frac1 * (s1 - s0)), 2)
            zh = ""
        cur_t = t1
        if not zh:
            # Slice proportionally from full_zh
            a = int(round(frac0 * len(full_zh)))
            b = max(a + 1, int(round(frac1 * len(full_zh))))
            zh = full_zh[a:b] or speaker_prefix
        vi_txt = ""
        if vi_lines:
            vi_idx = min(len(vi_lines) - 1, int(round(frac0 * len(vi_lines))))
            vi_txt = vi_lines[vi_idx]
        else:
            vi_txt = "Nghe và đọc theo từng dòng."
        cues.append((t0, t1, zh, to_pinyin(zh), vi_txt))
    return cues


def detect_bk4_lines_on_page(rgb, gray, printed_p: int, y_min_p: float, y_max_p: float):
    H, W = rgb.shape[:2]
    is_peach = (printed_p % 2 == 1)
    r, g, b = rgb[:, :, 0].astype(int), rgb[:, :, 1].astype(int), rgb[:, :, 2].astype(int)

    py0, py1 = int(y_min_p / 100.0 * H), int(y_max_p / 100.0 * H)
    sub_rgb = rgb[py0:py1, :]
    if not is_peach:
        # Tan parchment box on white even page
        sr, sg, sb = sub_rgb[:, :, 0].astype(int), sub_rgb[:, :, 1].astype(int), sub_rgb[:, :, 2].astype(int)
        mask = (((sr - sb) >= 16) & ((sr - sb) <= 85) & (sr >= 198) & (sb >= 140)).astype(np.uint8) * 255
    else:
        # White parchment box on peach odd page
        mask = ((np.abs(sub_rgb[:, :, 0].astype(int) - sub_rgb[:, :, 2].astype(int)) <= 8) & (np.min(sub_rgb, axis=2) >= 240)).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    nl, _, st, _ = cv2.connectedComponentsWithStats(mask)
    box = None
    best_a = 0
    for k in range(1, nl):
        x, y, w, h, area = st[k]
        xp, yp, wp, hp = x / W * 100.0, (py0 + y) / H * 100.0, w / W * 100.0, h / H * 100.0
        if 4.0 <= xp <= 22.0 and 58.0 <= wp <= 86.0 and 12.0 <= hp <= 42.0:
            if area > best_a:
                best_a = area
                box = (xp, yp, xp + wp, yp + hp)

    if box is None:
        # Clean fallback inside page region directly
        bx0, by0, bx1, by1 = 10.0, max(y_min_p, 12.0), 89.5, min(y_max_p, 85.0)
    else:
        bx0, by0, bx1, by1 = box[0] + 1.5, box[1] + 1.5, box[2] - 0.3, box[3] - 1.5

    # Detect embedded photo rect inside [bx0..bx1, by0..by1] relative to actual parchment color!
    ix0, ix1 = int(bx0 / 100.0 * W), int(bx1 / 100.0 * W)
    iy0, iy1 = int(by0 / 100.0 * H), int(by1 / 100.0 * H)
    gray_clean = gray.copy()
    box_rgb = rgb[iy0:iy1, ix0:ix1]
    if box_rgb.size > 0:
        box_bg = np.percentile(box_rgb.reshape(-1, 3), 82, axis=0)
        box_gray_val = int(round(0.299 * box_bg[0] + 0.587 * box_bg[1] + 0.114 * box_bg[2]))
        # Detect full photo rectangle including bright highlights inside indoor photos
        diff_bg = np.sum(np.abs(box_rgb.astype(int) - box_bg.astype(int)), axis=2) >= 38
        ph_mask = cv2.morphologyEx(diff_bg.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
        # Open slightly to drop lone text rows while preserving solid photo rect, then erase full photo bbox!
        ph_mask = cv2.morphologyEx(ph_mask, cv2.MORPH_OPEN, np.ones((11, 11), np.uint8))
        pnl, _, pst, _ = cv2.connectedComponentsWithStats(ph_mask)
        for pk in range(1, pnl):
            px, py, pw, ph, _ = pst[pk]
            pwp, php = pw / W * 100.0, ph / H * 100.0
            if 15.0 <= pwp <= 46.0 and 7.5 <= php <= 26.0:
                gray_clean[iy0 + max(0, py - 4):min(H, iy0 + py + ph + 4), ix0 + max(0, px - 4):min(W, ix0 + px + pw + 4)] = box_gray_val
    else:
        box_gray_val = 235

    text_thr = max(145, box_gray_val - 42)
    lines = project_text_rows(gray_clean, bx0, bx1, by0, by1, dark_thr=text_thr, min_h_pct=0.95, min_w_pct=6.0)
    return lines


def is_clean_paper_spot(rgb, x1p, y1p, x2p, y2p, max_ink=1.8):
    H, W = rgb.shape[:2]
    px1, px2 = max(0, int(x1p / 100.0 * W)), min(W, int(x2p / 100.0 * W))
    py1, py2 = max(0, int(y1p / 100.0 * H)), min(H, int(y2p / 100.0 * H))
    if px2 <= px1 or py2 <= py1:
        return False
    patch = rgb[py1:py2, px1:px2]
    # Reject dark ink AND textured bright photo regions (std > 10)
    if float(np.std(patch)) > 10.0:
        return False
    return nonwhite_ratio(rgb, x1p, y1p, x2p, y2p) <= max_ink


def pill_collides(cx: float, cy: float, existing_pins: list[dict]) -> bool:
    for ex in existing_pins:
        ex_x = float(ex["pos"]["x"])
        ex_y = float(ex["pos"]["y"])
        if abs(cy - ex_y) < 4.5 and abs(cx - ex_x) < 19.0:
            return True
    return False


def find_sgk_clean_pill(rgb, x0: float, y0: float, align: str = "left", existing_pins: list[dict] = ()):
    ry = 1.5
    # Cap coordinates inside card bounds so pills never clip on 390px mobile
    if align == "center":
        x0 = max(14.0, min(80.0, x0))
    else:
        x0 = max(8.0, min(66.0, x0))
    for dy in (0.0, -1.5, 1.5, -3.0, 3.0, -4.5, 4.5, -6.5, 6.5):
        cy = round(y0 + dy, 2)
        if not (5.5 <= cy <= 91.5):
            continue
        dx_cands = (0.0, 2.0, -2.0, 4.0, -4.0, 7.0, -7.0, -12.0, 12.0, -18.0, 18.0)
        for dx in dx_cands:
            cx = round(x0 + dx, 2)
            if pill_collides(cx, cy, existing_pins):
                continue
            if align == "center":
                if not (14.0 <= cx <= 81.0):
                    continue
                ok = is_clean_paper_spot(rgb, cx - 7.0, cy - ry, cx + 7.0, cy + ry)
            else:
                if not (8.0 <= cx <= 66.0):
                    continue
                ok = is_clean_paper_spot(rgb, cx, cy - ry, cx + 14.0, cy + ry)
            if ok:
                return cx, cy, align
    # Secondary grid search across quiet margins
    best = None
    for cy in range(7, 92, 3):
        for cx in (75.0, 68.0, 79.0, 58.0, 48.0, 16.0, 28.0):
            cyf, cxf = float(cy), float(cx)
            if pill_collides(cxf, cyf, existing_pins):
                continue
            if align == "center":
                if not (14.0 <= cxf <= 81.0):
                    continue
                if is_clean_paper_spot(rgb, cxf - 7.0, cyf - ry, cxf + 7.0, cyf + ry, max_ink=2.0):
                    r = nonwhite_ratio(rgb, cxf - 7.0, cyf - ry, cxf + 7.0, cyf + ry)
                else:
                    continue
            else:
                if not (8.0 <= cxf <= 66.0):
                    continue
                if is_clean_paper_spot(rgb, cxf, cyf - ry, cxf + 14.0, cyf + ry, max_ink=2.0):
                    r = nonwhite_ratio(rgb, cxf, cyf - ry, cxf + 14.0, cyf + ry)
                else:
                    continue
            dist = abs(cyf - y0) * 2.0 + abs(cxf - x0)
            cand = (r + dist * 0.001, cxf, cyf)
            if best is None or cand[0] < best[0]:
                best = cand
    if best is not None:
        return best[1], best[2], align
    return round(x0, 2), round(y0, 2), align


def draw_sgk_audit(rgb, pg: dict, out_path: str):
    im = Image.fromarray(rgb).convert("RGBA")
    draw = ImageDraw.Draw(im, "RGBA")
    W, H = im.size
    top, bot = pg["cropY"]["top"] / 100.0 * H, pg["cropY"]["bottom"] / 100.0 * H
    draw.rectangle((0, 0, W, int(top)), fill=(0, 0, 0, 55))
    draw.rectangle((0, int(bot), W, H), fill=(0, 0, 0, 55))

    for sp in pg.get("sectionAudioPins", []):
        sx, sy = sp["pos"]["x"] / 100.0 * W, sp["pos"]["y"] / 100.0 * H
        if sp.get("align") == "center":
            draw.rounded_rectangle((sx - 62, sy - 10, sx + 62, sy + 10), radius=9, fill=(153, 27, 27, 230), outline=(255, 255, 255, 255), width=2)
        else:
            draw.rounded_rectangle((sx, sy - 10, sx + 124, sy + 10), radius=9, fill=(153, 27, 27, 230), outline=(255, 255, 255, 255), width=2)

    for cue in pg.get("lineCues", []):
        r = cue["rect"]
        x0, y0 = r["x"] / 100.0 * W, r["y"] / 100.0 * H
        x1, y1 = (r["x"] + r["w"]) / 100.0 * W, (r["y"] + r["h"]) / 100.0 * H
        draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 40), outline=(185, 28, 28, 175), width=1)
        draw.line((x0, y1, x1, y1), fill=(185, 28, 28, 245), width=3)

    im.save(out_path)


def main():
    doc = fitz.open(SGK_PDF)
    ac = json.load(open(AUDIO_CACHE, encoding="utf-8"))
    vi_by_lesson = parse_vi_trans()
    tmpl_st, tmpl_w0 = build_sinhtu_template(doc)

    for lnum in range(2, 19):
        lidx = lnum - 1
        title_zh, title_vi = LESSONS_META[lnum]
        p0 = STARTS[lidx] + OFFSET
        p1 = STARTS[lidx + 1] + OFFSET - 1

        rgbs, grays, tabs, bub_by_p = {}, {}, [], {}
        for pn in range(p0, p1 + 1):
            pix = doc[pn - 1].get_pixmap(matrix=fitz.Matrix(2.0, 2.0), colorspace=fitz.csRGB)
            rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            rgbs[pn] = rgb
            grays[pn] = gray
            for tx, ty in find_sinhtu_tabs(rgb, tmpl_st, tmpl_w0):
                tabs.append((pn, tx, ty))
            bs = find_bubbles(rgb)
            if bs:
                bub_by_p[pn] = bs

        assert len(tabs) == 4, f"L{lnum:02d} expected 4 生词 tabs, got {tabs}"
        tm1, tm2, tm3, tm4 = tabs

        # Partition bubbles cleanly across BK1..BK3 (+ L03 BK4)
        bk_bubs = [[], [], [], []]
        for pn, bs in sorted(bub_by_p.items()):
            for b in bs:
                if pn < tm1[0] or (pn == tm1[0] and (tm1[1] >= 35.0 or b["y"] < tm1[2])):
                    bk_bubs[0].append((pn, b))
                elif pn < tm2[0] or (pn == tm2[0] and (tm2[1] >= 35.0 or b["y"] < tm2[2])):
                    bk_bubs[1].append((pn, b))
                elif pn < tm3[0] or (pn == tm3[0] and (tm3[1] >= 35.0 or b["y"] < tm3[2])):
                    bk_bubs[2].append((pn, b))
                elif pn <= tm4[0] and b["y"] < tm4[2] + 35.0 and (tm4[1] >= 35.0 or b["y"] < tm4[2]):
                    bk_bubs[3].append((pn, b))

        pages_dict = {}  # pdf_page -> dict

        def get_page(pn):
            if pn not in pages_dict:
                pr = pn - OFFSET
                pages_dict[pn] = {
                    "pdfPage": pn,
                    "printedPage": pr,
                    "skill": "listening",
                    "sectionBadge": f"SGK Trang {pr:03d} · Bài {lnum}",
                    "sectionGuideVi": "Bấm Nghe từng phần hoặc chạm trực tiếp vào từng dòng chữ Hán để nghe theo dòng và xem dịch tiếng Việt.",
                    "cropY": {"top": 6.5, "bottom": 93.0},
                    "sectionAudioPins": [],
                    "lineCues": [],
                    "questionOverlays": [],
                }
            return pages_dict[pn]

        vi_sec_map = vi_by_lesson.get(lnum, {})

        # ---- 1. Dialogues BK1, BK2, BK3 (plus BK4 for L03) ----
        bk_tracks = [(1, f"{lnum:02d}-1.mp3", bk_bubs[0]), (2, f"{lnum:02d}-3.mp3", bk_bubs[1]), (3, f"{lnum:02d}-5.mp3", bk_bubs[2])]
        if len(bk_bubs[3]) >= 2:
            bk_tracks.append((4, f"{lnum:02d}-7.mp3", bk_bubs[3]))

        # Partition any merged dialogue turns (when OCR omitted header 2 or 3) strictly within BK1..3
        merged_123 = []
        if not vi_sec_map.get(2) or not vi_sec_map.get(3):
            all_123 = (vi_sec_map.get(1, []) + vi_sec_map.get(2, []) + vi_sec_map.get(3, []))
            total_b = sum(len(items) for bi, _, items in bk_tracks if bi <= 3)
            pos_b = 0
            for bi, _, items in bk_tracks:
                if bi <= 3:
                    a = int(round(pos_b / max(1, total_b) * len(all_123)))
                    pos_b += len(items)
                    b_end = int(round(pos_b / max(1, total_b) * len(all_123)))
                    merged_123.append((bi, all_123[a:max(a + 1, b_end)]))
        bk_vi_by_id = dict(merged_123) if merged_123 else {k: vi_sec_map.get(k, []) for k in (1, 2, 3, 4)}
        if lnum == 3:
            bk_vi_by_id[4] = vi_sec_map.get(4, [])

        for bk_i, tname, items in bk_tracks:
            assert items, f"L{lnum:02d} BK{bk_i} empty!"
            first_pn, first_b = items[0]
            pg0 = get_page(first_pn)
            pin_x, pin_y, pin_al = find_sgk_clean_pill(
                rgbs[first_pn],
                76.0,
                max(8.5, first_b["y"] - 4.5),
                align="center",
                existing_pins=pg0["sectionAudioPins"],
            )
            pg0["sectionAudioPins"].append({
                "id": f"hsk3-l{lnum:02d}-sgk-bk{bk_i}",
                "label": f"Nghe Bài khoá {bk_i}",
                "align": pin_al,
                "pos": {"x": pin_x, "y": pin_y},
                "trackMatch": tname,
                "startSec": 0.0,
            })

            # Extract 1 horizontal row per line inside every bubble in BK{bk_i}
            vi_slice = bk_vi_by_id.get(bk_i, [])
            line_items = []
            row_vi_list = []
            n_bubs = max(1, len(items))
            for bub_idx, (pn, b) in enumerate(items):
                lines = project_text_rows(
                    grays[pn],
                    b["x"] + 1.0,
                    b["x"] + b["w"] - 1.0,
                    b["y"] + 0.6,
                    b["y"] + b["h"] - 0.6,
                    dark_thr=182,
                    min_h_pct=0.85,
                    min_w_pct=2.5,
                )
                if not lines:
                    lines = [{"x": b["x"] + 1.0, "y": b["y"] + 0.8, "w": b["w"] - 2.0, "h": min(3.2, b["h"] - 1.2)}]
                bub_vi = vi_slice[min(len(vi_slice) - 1, int(round(bub_idx / n_bubs * len(vi_slice))))] if vi_slice else "Nghe và đọc theo từng dòng."
                for ln in lines:
                    line_items.append((pn, ln))
                    row_vi_list.append(bub_vi)

            aligned = align_char_times_to_rows(ac[tname], [x[1] for x in line_items], [], f"Bài khoá {bk_i}")
            for idx, ((pn, rect), (t0, t1, zh, py, _vi), row_vi) in enumerate(zip(line_items, aligned, row_vi_list)):
                get_page(pn)["lineCues"].append({
                    "id": f"hsk3-l{lnum:02d}-bk{bk_i}-l{idx+1}",
                    "trackMatch": tname,
                    "startSec": t0,
                    "endSec": t1,
                    "rect": rect,
                    "speaker": f"Bài khoá {bk_i}",
                    "textZh": zh,
                    "pinyin": py,
                    "textVi": row_vi,
                    "style": "underline",
                })

        # ---- 2. Passage BK4 (except L03 which is dialogue above) ----
        if len(bk_bubs[3]) < 2:
            tname4 = f"{lnum:02d}-7.mp3"
            if tm4[2] >= 26.0:
                bk4_pn = tm4[0]
                yb0, yb1 = 7.5, tm4[2] - 1.2
            else:
                bk4_pn = tm4[0] - 1
                yb0, yb1 = 44.0, 95.0
            pg4 = get_page(bk4_pn)
            p4_lines = detect_bk4_lines_on_page(rgbs[bk4_pn], grays[bk4_pn], bk4_pn - OFFSET, yb0, yb1)
            assert len(p4_lines) >= 2, f"L{lnum:02d} BK4 p.{bk4_pn-OFFSET}: too few passage lines ({len(p4_lines)})"

            pin_x, pin_y, pin_al = find_sgk_clean_pill(
                rgbs[bk4_pn], 72.0, max(7.5, p4_lines[0]["y"] - 4.5), align="center", existing_pins=pg4["sectionAudioPins"]
            )
            pg4["sectionAudioPins"].append({
                "id": f"hsk3-l{lnum:02d}-sgk-bk4",
                "label": "Nghe Bài khoá 4",
                "align": pin_al,
                "pos": {"x": pin_x, "y": pin_y},
                "trackMatch": tname4,
                "startSec": 0.0,
            })
            vi4 = vi_sec_map.get(4, [])
            aligned4 = align_char_times_to_rows(ac[tname4], p4_lines, vi4 or ["Đọc thầm và nghe theo từng dòng Bài khoá 4."], "Bài khoá 4")
            for idx, (rect, (t0, t1, zh, py, vi)) in enumerate(zip(p4_lines, aligned4)):
                pg4["lineCues"].append({
                    "id": f"hsk3-l{lnum:02d}-bk4-l{idx+1}",
                    "trackMatch": tname4,
                    "startSec": t0,
                    "endSec": t1,
                    "rect": rect,
                    "speaker": "Bài khoá 4",
                    "textZh": zh,
                    "pinyin": py,
                    "textVi": vi,
                    "style": "underline",
                })

        # ---- 3. Vocab tables Từ mới 1..4 (XX-2, 4, 6, 8) ----
        for tm_idx, (tm_pn, tm_x, tm_y) in enumerate(tabs, 1):
            tname_v = f"{lnum:02d}-{tm_idx * 2}.mp3"
            pgv = get_page(tm_pn)
            # Clean empty header bar directly right of "生词 Từ mới <speaker>"
            pin_x0 = min(78.0, tm_x + 26.5)
            vx, vy, val = find_sgk_clean_pill(
                rgbs[tm_pn], pin_x0, tm_y + 1.3, align="center" if pin_x0 > 66.0 else "left", existing_pins=pgv["sectionAudioPins"]
            )
            pgv["sectionAudioPins"].append({
                "id": f"hsk3-l{lnum:02d}-sgk-tm{tm_idx}",
                "label": f"Nghe Từ mới {tm_idx}",
                "align": val,
                "pos": {"x": vx, "y": vy},
                "trackMatch": tname_v,
                "startSec": 0.0,
            })

            v_rows = detect_vocab_table_rows(rgbs[tm_pn], grays[tm_pn], tm_x, tm_y)
            aud_rows = pair_vocab_audio(ac[tname_v], len(v_rows))
            for ridx, (rect, (t0, t1, zh)) in enumerate(zip(v_rows, aud_rows)):
                pgv["lineCues"].append({
                    "id": f"hsk3-l{lnum:02d}-tm{tm_idx}-w{ridx+1}",
                    "trackMatch": tname_v,
                    "startSec": t0,
                    "endSec": t1,
                    "rect": rect,
                    "speaker": f"Từ mới {tm_idx}",
                    "textZh": zh,
                    "pinyin": to_pinyin(zh),
                    "textVi": f"Mục từ mới #{ridx + 1} (chạm để nghe đọc lại 2 lần).",
                    "style": "underline",
                })

        # ---- 4. Sort pages, enclose cropY, verify ink & banned words, draw audit ----
        pages = [pages_dict[k] for k in sorted(pages_dict.keys())]
        for pg in pages:
            ys = []
            for sp in pg["sectionAudioPins"]:
                ys.extend([sp["pos"]["y"] - 1.6, sp["pos"]["y"] + 1.6])
            for cue in pg["lineCues"]:
                ys.extend([cue["rect"]["y"], cue["rect"]["y"] + cue["rect"]["h"]])
            if ys:
                pg["cropY"]["top"] = round(max(4.0, min(pg["cropY"]["top"], min(ys) - 1.5)), 1)
                pg["cropY"]["bottom"] = round(min(96.0, max(pg["cropY"]["bottom"], max(ys) + 1.8)), 1)

            # Update friendly badge listing what tracks are on this page
            labels = [sp["label"].replace("Nghe ", "") for sp in pg["sectionAudioPins"]]
            pg["sectionBadge"] = f"SGK Tr.{pg['printedPage']:03d} · " + " & ".join(labels)

            # Ink overlap verification matching validator
            for sp in pg["sectionAudioPins"]:
                sx, sy = sp["pos"]["x"], sp["pos"]["y"]
                if sp.get("align") == "center":
                    r_ink = nonwhite_ratio(rgbs[pg["pdfPage"]], sx - 7.0, sy - 1.5, sx + 7.0, sy + 1.5)
                else:
                    r_ink = nonwhite_ratio(rgbs[pg["pdfPage"]], sx, sy - 1.5, sx + 14.0, sy + 1.5)
                assert r_ink <= 2.6, f"L{lnum:02d} p.{pg['printedPage']} {sp['id']} pin overlap {r_ink:.1f}%"

            draw_sgk_audit(rgbs[pg["pdfPage"]], pg, os.path.join(AUDIT_DIR, f"l{lnum:02d}_p{pg['printedPage']:03d}.png"))

        bundle = {
            "key": f"sgk:{HSK3_CID}:{lnum}",
            "courseId": HSK3_CID,
            "lessonNum": lnum,
            "overlay": {
                "key": f"sgk:{HSK3_CID}:{lnum}",
                "courseId": HSK3_CID,
                "lessonNum": lnum,
                "documentMode": "sgk",
                "titleVi": f"SGK Bài {lnum}: {title_zh} — {title_vi}",
                "pages": pages,
            },
            "worksheet": {
                "key": f"sgk:{HSK3_CID}:{lnum}",
                "courseId": HSK3_CID,
                "lessonNum": lnum,
                "titleZh": title_zh,
                "titleVi": f"SGK Bài {lnum}: {title_vi}",
                "subtitleVi": "Nghe 4 bài khoá & 4 bảng từ mới kèm gạch chân đỏ chạy từng dòng theo giọng đọc.",
                "sections": [],
            },
        }
        raw_txt = json.dumps(bundle, ensure_ascii=False)
        assert not BANNED_WORDS_RE.search(raw_txt), f"L{lnum:02d} leaked banned jargon!"
        out_path = os.path.join(OUT_DIR, f"hsk3-sgk-l{lnum:02d}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, indent=2)
        tot_cues = sum(len(p["lineCues"]) for p in pages)
        tot_pins = sum(len(p["sectionAudioPins"]) for p in pages)
        print(f"[SGK L{lnum:02d}] OK -> {len(pages)} pages, {tot_pins} pins (8 tracks), {tot_cues} 1-row lineCues", flush=True)

    print("ALL 17 HSK3 SGK BUNDLES (L02-L18) GENERATED AND VERIFIED!")


if __name__ == "__main__":
    main()
