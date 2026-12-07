import json
import os
import re
import sys
import av
import cv2
import fitz
import numpy as np
from faster_whisper import WhisperModel
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_all_hsk_overlays import nudge_pill_to_whitespace, nonwhite_ratio

SGK_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk3\docs\HSK3_SGK.pdf"
SGK_AUDIO_DIR = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk3\audio\sgk"
OUT_JSON = r"d:\Vibe\khongtunhi_sofl_style\apps\ktn-web-v2\src\features\learning\data\hsk-lessons\hsk3-sgk-l01.json"
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_l01_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)

HSK3_CID = "6b0300000000000000000003"


def pct(v: float, total: int) -> float:
    return round(float(v) / float(total) * 100.0, 2)


def render_rgb(doc, pdf_page: int):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def rms_islands(mp3_path: str, db_thresh=-36.0, min_gap=0.18, min_dur=0.10):
    with av.open(mp3_path) as c:
        sr = 16000
        resampler = av.AudioResampler(format="s16", layout="mono", rate=sr)
        chunks = [r.to_ndarray().ravel() for frame in c.decode(audio=0) for r in resampler.resample(frame)]
        samples = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.int16)
    hop = int(sr * 0.02)
    rms = np.array([
        np.sqrt(np.mean((samples[i : i + hop].astype(np.float32) / 32768.0) ** 2) + 1e-12)
        for i in range(0, max(1, len(samples) - hop), hop)
    ])
    db = 20.0 * np.log10(rms + 1e-12)
    active = db > db_thresh
    segs = []
    in_s, st = False, 0
    for idx, val in enumerate(active):
        if val and not in_s:
            in_s, st = True, idx
        elif not val and in_s:
            in_s = False
            segs.append([st * 0.02, idx * 0.02])
    if in_s:
        segs.append([st * 0.02, len(active) * 0.02])
    merged = []
    for a, b in segs:
        if merged and a - merged[-1][1] < min_gap:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    return [(round(a, 2), round(b, 2)) for a, b in merged if (b - a) >= min_dur]


def detect_speech_bubbles(rgb, y_min_p: float, y_max_p: float, expected_count: int):
    """Detect orange-outlined dialogue bubbles via left vertical border and right border extension."""
    H, W = rgb.shape[:2]
    orange = ((rgb[:, :, 0].astype(int) - rgb[:, :, 2].astype(int)) > 32) & (rgb[:, :, 0] > 195)
    y0, y1 = int(H * y_min_p / 100.0), int(H * y_max_p / 100.0)
    v_strip = orange[y0:y1, int(W * 0.132) : int(W * 0.148)]
    rows = np.where(v_strip.any(axis=1))[0] + y0
    runs = []
    for y in rows:
        if not runs or y - runs[-1][1] > 10:
            runs.append([y, y])
        else:
            runs[-1][1] = y
    bubbles = []
    for a, b in runs:
        if (b - a) < 36:
            continue
        mid_slice = orange[a + 6 : b - 6, :]
        col_frac = mid_slice.mean(axis=0)
        mid_cols = np.where(col_frac[int(W * 0.44) : int(W * 0.50)] > 0.65)[0]
        wide_cols = np.where(col_frac[int(W * 0.86) : int(W * 0.92)] > 0.65)[0]
        x0_p = 13.4
        if len(mid_cols) > 0:
            x1_p = round((int(mid_cols[-1]) + int(W * 0.44)) / float(W) * 100.0, 2)
        elif len(wide_cols) > 0:
            x1_p = round((int(wide_cols[-1]) + int(W * 0.86)) / float(W) * 100.0, 2)
        else:
            x1_p = 48.6
        bubbles.append({
            "x": round(x0_p, 2),
            "y": pct(a, H),
            "w": round(x1_p - x0_p, 2),
            "h": round(pct(b - a, H), 2),
        })
    if len(bubbles) != expected_count:
        raise RuntimeError(f"Expected {expected_count} speech bubbles in y=({y_min_p},{y_max_p}), got {len(bubbles)}: {bubbles}")
    return bubbles


def split_bubble_into_text_lines(
    gray,
    bubble_rect: dict,
    split_lines_zh: list[str],
    t0: float,
    t1: float,
    turn_idx: int,
    prefix: str,
    track_match: str,
    spk: str,
    py: str,
    vi: str,
):
    """Split a speech bubble into tight per-row lineCues matching printed Chinese rows."""
    H, W = gray.shape
    ix0 = int(W * (bubble_rect["x"] + 0.9) / 100.0)
    ix1 = int(W * (bubble_rect["x"] + bubble_rect["w"] - 0.8) / 100.0)
    iy0 = int(H * bubble_rect["y"] / 100.0) + 8
    iy1 = int(H * (bubble_rect["y"] + bubble_rect["h"]) / 100.0) - 8
    roi = gray[iy0:iy1, ix0:ix1] < 175
    prof = roi.sum(axis=1)
    bands = []
    ins, st = False, 0
    for r, c in enumerate(prof):
        if c >= 5 and not ins:
            ins, st = True, r
        elif c < 5 and ins:
            if r - st >= 7:
                sub = roi[st:r, :]
                cols = np.where(sub.sum(axis=0) >= 2)[0]
                if len(cols):
                    bands.append((
                        round(float(iy0 + st) / H * 100.0 - 0.22, 2),
                        round(float(iy0 + r) / H * 100.0 + 0.35, 2),
                        round(float(ix0 + int(cols[0])) / W * 100.0 - 0.45, 2),
                        round(float(ix0 + int(cols[-1])) / W * 100.0 + 0.55, 2),
                    ))
            ins = False
    if ins and len(prof) - st >= 7:
        sub = roi[st:, :]
        cols = np.where(sub.sum(axis=0) >= 2)[0]
        if len(cols):
            bands.append((
                round(float(iy0 + st) / H * 100.0 - 0.22, 2),
                round(float(iy0 + len(prof)) / H * 100.0 + 0.35, 2),
                round(float(ix0 + int(cols[0])) / W * 100.0 - 0.45, 2),
                round(float(ix0 + int(cols[-1])) / W * 100.0 + 0.55, 2),
            ))
    if len(bands) != len(split_lines_zh):
        raise RuntimeError(
            f"{prefix}-l{turn_idx+1}: expected {len(split_lines_zh)} text rows, detected {len(bands)}: {bands}"
        )

    weights = [max(1, len(re.sub(r"[\s，。？！、；：“”‘’（）,.?!;:\-\"'()]", "", s))) for s in split_lines_zh]
    total_w = float(sum(weights))
    cues = []
    cur_t = float(t0)
    span = max(0.25, float(t1) - float(t0))
    for r_idx, ((ry0, ry1, rx0, rx1), ln_zh, w) in enumerate(zip(bands, split_lines_zh, weights)):
        next_t = round(t1 if r_idx == len(bands) - 1 else min(t1 - 0.08, cur_t + span * (w / total_w)), 2)
        c_end = round(max(cur_t + 0.1, next_t - 0.02), 2) if r_idx < len(bands) - 1 else round(t1, 2)
        cues.append({
            "id": f"{prefix}-l{turn_idx+1}" if len(bands) == 1 else f"{prefix}-l{turn_idx+1}-r{r_idx+1}",
            "trackMatch": track_match,
            "startSec": round(cur_t, 2),
            "endSec": c_end,
            "rect": {
                "x": rx0,
                "y": ry0,
                "w": round(rx1 - rx0, 2),
                "h": round(ry1 - ry0, 2),
            },
            "speaker": spk if len(bands) == 1 else f"{spk} · Dòng {r_idx+1}/{len(bands)}",
            "textZh": ln_zh,
            "pinyin": py,
            "textVi": vi,
            "style": "underline",
        })
        cur_t = round(next_t, 2)
    return cues


def detect_vocab_dividers(rgb, x0p: float, x1p: float, y0p: float, y1p: float):
    H, W = rgb.shape[:2]
    y0, y1 = int(H * y0p / 100.0), int(H * y1p / 100.0)
    x0, x1 = int(W * x0p / 100.0), int(W * x1p / 100.0)
    roi = rgb[y0:y1, x0:x1]
    rb = roi[:, :, 0].astype(int) - roi[:, :, 2].astype(int)
    not_dark = roi.min(axis=2) >= 120
    dash_frac = ((rb > 68) & not_dark).mean(axis=1)
    hits = np.where(dash_frac > 0.25)[0] + y0
    cl = []
    for y in hits:
        if not cl or y - cl[-1][-1] > 12:
            cl.append([y, y])
        else:
            cl[-1][-1] = y
    return [round(float(np.mean(c)) / H * 100.0, 2) for c in cl if (c[-1] - c[0]) <= 8]


def detect_tan_table_bounds(rgb, x_slice_p, y0p: float, y1p: float):
    H, W = rgb.shape[:2]
    y0, y1 = int(H * y0p / 100.0), int(H * y1p / 100.0)
    x0, x1 = int(W * x_slice_p[0] / 100.0), int(W * x_slice_p[1] / 100.0)
    rb = np.median(rgb[y0:y1, x0:x1, 0].astype(float) - rgb[y0:y1, x0:x1, 2].astype(float), axis=1)
    hits = np.where(rb > 20.0)[0] + y0
    return round(float(hits[0]) / H * 100.0, 2), round(float(hits[-1]) / H * 100.0, 2)


def detect_mcq_options(gray, y_band_p):
    """Detect A/B/C option bounding rects on a single SGK MCQ options row."""
    H, W = gray.shape
    y0, y1 = int(H * y_band_p[0] / 100.0), int(H * y_band_p[1] / 100.0)
    col_ranges = [("A", 19.0, 41.5), ("B", 42.0, 64.5), ("C", 65.0, 90.0)]
    zones = []
    for key, x0p, x1p in col_ranges:
        x0, x1 = int(W * x0p / 100.0), int(W * x1p / 100.0)
        dark = gray[y0:y1, x0:x1] < 190
        rx = np.where(dark.sum(axis=0) >= 2)[0]
        ry = np.where(dark.sum(axis=1) >= 2)[0]
        if len(rx) == 0 or len(ry) == 0:
            raise RuntimeError(f"Empty SGK MCQ option {key} in y={y_band_p}")
        bx0 = max(0, int(rx[0]) + x0 - 6)
        bx1 = min(W, int(rx[-1]) + x0 + 8)
        by0 = max(0, int(ry[0]) + y0 - 4)
        by1 = min(H, int(ry[-1]) + y0 + 5)
        zones.append({
            "key": key,
            "rect": {
                "x": pct(bx0, W),
                "y": pct(by0, H),
                "w": pct(bx1 - bx0, W),
                "h": pct(by1 - by0, H),
            },
        })
    return zones


def detect_passage_lines(gray, x_range_p=(16.0, 56.0), y_range_p=(58.0, 85.5), expected=10):
    H, W = gray.shape
    x0, x1 = int(W * x_range_p[0] / 100.0), int(W * x_range_p[1] / 100.0)
    y0, y1 = int(H * y_range_p[0] / 100.0), int(H * y_range_p[1] / 100.0)
    prof = (gray[y0:y1, x0:x1] < 175).sum(axis=1)
    bands = []
    ins, st = False, 0
    for i, c in enumerate(prof):
        if c >= 6 and not ins:
            ins, st = True, i
        elif c < 6 and ins:
            if i - st >= 8:
                row_roi = gray[st + y0 : i + y0, x0:x1] < 175
                cols = np.where(row_roi.sum(axis=0) >= 2)[0]
                lx0 = max(x0, int(cols[0]) + x0 - 4) if len(cols) else x0
                lx1 = min(x1, int(cols[-1]) + x0 + 5) if len(cols) else x1
                bands.append({
                    "x": pct(lx0, W),
                    "y": round(pct(st + y0, H) - 0.15, 2),
                    "w": round(pct(lx1 - lx0, W), 2),
                    "h": round(pct(i - st, H) + 0.35, 2),
                })
            ins = False
    if len(bands) != expected:
        raise RuntimeError(f"Expected {expected} passage lines, got {len(bands)}")
    return bands


def align_char_stream_to_lines(model, mp3_path: str, printed_lines_zh: list[str]):
    """Align Whisper per-character timestamps directly onto exact printed Chinese line counts."""
    segs, _ = model.transcribe(mp3_path, language="zh", word_timestamps=True, vad_filter=False)
    char_times = []
    for seg in segs:
        for w in (seg.words or []):
            clean = re.sub(r"[\s，。？！、；：“”‘’（）,.?!;:\-\"'()]", "", w.word or "")
            if not clean:
                continue
            dt = max(0.02, float(w.end) - float(w.start)) / len(clean)
            for k in range(len(clean)):
                char_times.append((float(w.start) + k * dt, float(w.start) + (k + 1) * dt, clean[k]))

    line_lens = [len(re.sub(r"[\s，。？！、；：“”‘’（）,.?!;:\-\"'()]", "", ln)) for ln in printed_lines_zh]
    total_printed = sum(line_lens)
    total_whisper = len(char_times)
    if abs(total_printed - total_whisper) > 6:
        raise RuntimeError(f"Char count mismatch: printed={total_printed}, whisper={total_whisper}")

    cues = []
    cursor = 0
    for idx, plen in enumerate(line_lens):
        end_idx = total_whisper if idx == len(line_lens) - 1 else min(total_whisper, round((cursor + plen) / total_printed * total_whisper))
        start_idx = round(cursor / total_printed * total_whisper)
        start_idx = min(start_idx, max(0, total_whisper - 1))
        end_idx = max(start_idx + 1, min(total_whisper, end_idx))
        t0 = round(char_times[start_idx][0], 2)
        t1 = round(char_times[end_idx - 1][1], 2)
        cues.append((t0, t1))
        cursor += plen
    return cues


def align_dialogue_turns(model, mp3_path: str, expected_turns: int):
    segs, _ = model.transcribe(mp3_path, language="zh", word_timestamps=True, vad_filter=False)
    segs = list(segs)
    if len(segs) != expected_turns:
        raise RuntimeError(f"{os.path.basename(mp3_path)}: expected {expected_turns} turns, got {len(segs)}")
    return [(round(float(s.start), 2), round(float(s.end), 2), s.text.strip()) for s in segs]


def draw_audit(rgb, page_cfg: dict, out_path: str):
    im = Image.fromarray(rgb)
    draw = ImageDraw.Draw(im, "RGBA")
    H, W = rgb.shape[:2]

    def px(rect):
        return (rect["x"] / 100.0 * W, rect["y"] / 100.0 * H, (rect["x"] + rect["w"]) / 100.0 * W, (rect["y"] + rect["h"]) / 100.0 * H)

    for cue in page_cfg.get("lineCues", []):
        x0, y0, x1, y1 = px(cue["rect"])
        if cue.get("style") == "underline":
            draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 48), outline=(185, 28, 28, 190), width=2)
            draw.line((x0, y1, x1, y1), fill=(185, 28, 28, 255), width=3)
        else:
            draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 36), outline=(217, 119, 6, 190), width=2)

    for qov in page_cfg.get("questionOverlays", []):
        for z in qov.get("zones", []):
            draw.rectangle(px(z["rect"]), outline=(22, 163, 74, 210), width=2)

    for sp in page_cfg.get("sectionAudioPins", []):
        sx = sp["pos"]["x"] / 100.0 * W
        sy = sp["pos"]["y"] / 100.0 * H
        if sp.get("align") == "center":
            draw.rounded_rectangle((sx - 66, sy - 11, sx + 66, sy + 11), radius=10, fill=(153, 27, 27, 235), outline=(255, 255, 255, 255), width=2)
        else:
            draw.rounded_rectangle((sx, sy - 11, sx + 132, sy + 11), radius=10, fill=(153, 27, 27, 235), outline=(255, 255, 255, 255), width=2)

    im.save(out_path)


def main():
    doc = fitz.open(SGK_PDF)
    model = WhisperModel("base", device="cpu", compute_type="int8")

    # 1. Exact dialogue & vocab transcripts from HSK3 SGK Lesson 1 (pages 002, 004, 006, 007, 008 + Vi translation p.183)
    b1_turns = [
        ("Lưu Minh", ["这是杨同乐吗？他怎么跟白", "家月在一起？"], "Zhè shì Yáng Tónglè ma? Tā zěnme gēn Bái Jiāyuè zài yìqǐ?", "Đây có phải là Dương Đồng Lạc không nhỉ? Sao em ấy lại đi cùng Bạch Gia Nguyệt thế?"),
        ("Vương Nhất Tuyết", ["他不是杨同乐，他叫李文，", "是白家月的好朋友。"], "Tā bú shì Yáng Tónglè, tā jiào Lǐ Wén, shì Bái Jiāyuè de hǎo péngyou.", "Em ấy không phải là Dương Đồng Lạc đâu. Em ấy tên là Lý Văn, là bạn thân của Bạch Gia Nguyệt."),
        ("Lưu Minh", ["我还以为是同乐呢，他们", "看上去有点儿像。"], "Wǒ hái yǐwéi shì Tónglè ne, tāmen kàn shàngqù yǒudiǎnr xiàng.", "Anh cứ tưởng là Đồng Lạc, trông họ hơi giống nhau."),
        ("Vương Nhất Tuyết", ["是长得有点儿像，但是他比", "同乐高，身高有一米八。"], "Shì zhǎng de yǒudiǎnr xiàng, dànshì tā bǐ Tónglè gāo, shēngāo yǒu yì mǐ bā.", "Đúng là hơi giống thật, nhưng em ấy cao hơn Đồng Lạc, cao khoảng 1m8."),
        ("Lưu Minh", ["看起来也比同乐瘦一点儿。"], "Kàn qǐlái yě bǐ Tónglè shòu yìdiǎnr.", "Xem ra cũng có vẻ gầy hơn Đồng Lạc một chút."),
        ("Vương Nhất Tuyết", ["下个星期家月和李文要来", "北京，我去机场接他们。"], "Xià ge xīngqī Jiāyuè hé Lǐ Wén yào lái Běijīng, wǒ qù jīchǎng jiē tāmen.", "Gia Nguyệt và Lý Văn sẽ đến Bắc Kinh vào tuần tới. Em định đi đón các em ấy ở sân bay."),
        ("Lưu Minh", ["他们哪天到北京？我跟你", "一起去机场接他们吧。"], "Tāmen nǎ tiān dào Běijīng? Wǒ gēn nǐ yìqǐ qù jīchǎng jiē tāmen ba.", "Các em ấy đến vào ngày nào? Anh sẽ đi đón cùng em."),
    ]
    b1_times = align_dialogue_turns(model, os.path.join(SGK_AUDIO_DIR, "01-1.mp3"), 7)

    v1_items = [
        ("① 以为", "yǐwéi", "đgt. cho rằng, nghĩ rằng"),
        ("② 像", "xiàng", "đgt. giống, giống như"),
        ("③ 长", "zhǎng", "đgt. phát triển, lớn lên"),
        ("④ 身高", "shēngāo", "dt. chiều cao"),
        ("⑤ 米", "mǐ", "lượng. mét (đơn vị đo lường)"),
        ("⑥ 瘦", "shòu", "tt. gầy, ốm"),
        ("⑦ 接", "jiē", "đgt. đón"),
    ]
    v1_isl = rms_islands(os.path.join(SGK_AUDIO_DIR, "01-2.mp3"), min_gap=0.18)
    assert len(v1_isl) == 14, f"01-2 islands={len(v1_isl)}"

    b2_turns = [
        ("Bạch Gia Nguyệt", ["我的行李怎么还没出来？", "是不是丢了？"], "Wǒ de xíngli zěnme hái méi chūlái? Shì bu shì diū le?", "Sao hành lý của em vẫn chưa thấy đâu nhỉ? Liệu có bị thất lạc không nhỉ?"),
        ("Lý Văn", ["你的行李箱是什么样的？"], "Nǐ de xínglixiāng shì shénme yàng de?", "Va li của em trông như thế nào?"),
        ("Bạch Gia Nguyệt", ["是一个黑色的箱子，上面", "写着我的名字和电话号码。"], "Shì yí ge hēisè de xiāngzi, shàngmiàn xiězhe wǒ de míngzi hé diànhuà hàomǎ.", "Là một chiếc va li màu đen, trên đó có ghi tên em và số điện thoại."),
        ("Lý Văn", ["我好像在哪儿看到过这个", "箱子，是不是有人拿错了？"], "Wǒ hǎoxiàng zài nǎr kàndào guo zhège xiāngzi, shì bu shì yǒurén ná cuò le?", "Hình như anh đã nhìn thấy một cái giống như vậy ở đâu đó rồi, hay ai đó đã lấy nhầm mất rồi?"),
        ("Bạch Gia Nguyệt", ["我们快找谁问一下吧，箱", "子里有不少重要的东西。"], "Wǒmen kuài zhǎo shéi wèn yíxià ba, xiāngzi lǐ yǒu bùshǎo zhòngyào de dōngxi.", "Chúng ta mau tìm người để hỏi đi, trong va li có nhiều đồ quan trọng lắm."),
        ("Lý Văn", ["别着急，我们拿着护照和机票，去服务台问问吧。"], "Bié zháojí, wǒmen názhe hùzhào hé jīpiào, qù fúwùtái wènwen ba.", "Đừng lo lắng. Chúng ta cầm theo hộ chiếu và vé máy bay đến quầy phục vụ để hỏi xem sao."),
    ]
    b2_times = align_dialogue_turns(model, os.path.join(SGK_AUDIO_DIR, "01-3.mp3"), 6)

    v2_items = [
        ("⑧ 行李", "xíngli", "dt. hành lý"),
        ("⑨ 丢", "diū", "đgt. làm mất, bị mất"),
        ("⑩ 箱子", "xiāngzi", "dt. va li"),
        ("⑪ 号码", "hàomǎ", "dt. số, mã số"),
        ("⑫ 好像", "hǎoxiàng", "phó. dường như, có vẻ như"),
        ("⑬ 重要", "zhòngyào", "tt. quan trọng"),
        ("⑭ 着急", "zháojí", "tt. lo lắng, sốt ruột"),
        ("⑮ 护照", "hùzhào", "dt. hộ chiếu"),
        ("⑯ 服务台", "fúwùtái", "dt. quầy phục vụ"),
    ]
    v2_isl = rms_islands(os.path.join(SGK_AUDIO_DIR, "01-4.mp3"), min_gap=0.16)
    assert len(v2_isl) == 18, f"01-4 islands={len(v2_isl)}"

    b3_turns = [
        ("Lưu Minh", ["飞机早就到了，你看见白", "家月他们了吗？"], "Fēijī zǎo jiù dào le, nǐ kànjiàn Bái Jiāyuè tāmen le ma?", "Máy bay đã hạ cánh từ lâu rồi. Em đã nhìn thấy Bạch Gia Nguyệt và Lý Văn chưa?"),
        ("Vương Nhất Tuyết", ["没有，他们应该快出来了。"], "Méi yǒu, tāmen yīnggāi kuài chūlái le.", "Chưa ạ, chắc các em ấy sẽ ra ngay bây giờ thôi."),
        ("Lưu Minh", ["我们站到中间去吧，这样", "他们好找一些。"], "Wǒmen zhàn dào zhōngjiān qù ba, zhèyàng tāmen hǎo zhǎo yìxiē.", "Chúng ta đứng ra giữa đi, như vậy các em ấy sẽ dễ nhìn thấy hơn."),
        ("Vương Nhất Tuyết", ["你看那个高个子的人是李", "文吗？"], "Nǐ kàn nàge gāo gèzi de rén shì Lǐ Wén ma?", "Anh nhìn xem, có phải chàng trai cao cao kia là Lý Văn không?"),
        ("Lưu Minh", ["你说的是哪个？那个穿着黑衣服的短头发的年轻人？"], "Nǐ shuō de shì nǎge? Nàge chuānzhe hēi yīfu de duǎn tóufa de niánqīngrén?", "Em nói người nào vậy? Chàng trai tóc ngắn, mặc đồ đen kia phải không?"),
        ("Vương Nhất Tuyết", ["对，那个人就是李文！你看，家月在他后面呢。"], "Duì, nàge rén jiùshì Lǐ Wén! Nǐ kàn, Jiāyuè zài tā hòumiàn ne.", "Đúng rồi, người đó chính là Lý Văn! Anh nhìn kia, Gia Nguyệt ở ngay phía sau em ấy."),
    ]
    b3_times = align_dialogue_turns(model, os.path.join(SGK_AUDIO_DIR, "01-5.mp3"), 6)

    v3_items = [
        ("⑰ 应该", "yīnggāi", "đtnn. nên"),
        ("⑱ 站", "zhàn", "đgt. đứng"),
        ("⑲ 中间", "zhōngjiān", "dt. ở giữa, trung gian"),
        ("⑳ 短", "duǎn", "tt. ngắn"),
        ("㉑ 头发", "tóufa", "dt. tóc"),
        ("㉒ 年轻", "niánqīng", "tt. trẻ, trẻ tuổi"),
    ]
    v3_isl = rms_islands(os.path.join(SGK_AUDIO_DIR, "01-6.mp3"), min_gap=0.18)
    assert len(v3_isl) == 12, f"01-6 islands={len(v3_isl)}"

    b4_lines = [
        ("昨天我到北京了。虽然路上", "Hôm qua tôi đã đến Bắc Kinh. Mặc dù trên đường"),
        ("花了十几个小时，但是跟家月坐在", "mất hơn mười tiếng, nhưng vì ngồi cạnh Gia Nguyệt"),
        ("一起，我觉得时间过得很快。到", "nên tôi thấy thời gian trôi rất nhanh. Khi đến"),
        ("机场的时候，家月发现行李箱不见", "sân bay, Gia Nguyệt phát hiện va li bị thất lạc,"),
        ("了，我带她去服务台，帮助她找到", "tôi đưa cô ấy đến quầy phục vụ, giúp cô ấy tìm lại"),
        ("了行李箱。走出机场的时候，已经", "được va li. Lúc rời khỏi sân bay đã hơn 8 giờ tối,"),
        ("八点多了，我们一出来就看见了", "chúng tôi vừa bước ra liền nhìn thấy chị gái của"),
        ("王老师的姐姐，她看起来比照片", "cô Vương, chị ấy trông trẻ hơn so với trong ảnh."),
        ("上年轻。晚上，一雪姐带我们去", "Buổi tối, chị Nhất Tuyết đưa chúng tôi đi ăn"),
        ("吃了一家很好吃的中国菜。", "một quán đồ ăn Trung Quốc rất ngon."),
    ]
    b4_times = align_char_stream_to_lines(model, os.path.join(SGK_AUDIO_DIR, "01-7.mp3"), [x[0] for x in b4_lines])

    v4_items = [
        ("㉓ 发现", "fāxiàn", "đgt. phát hiện, tìm thấy"),
        ("㉔ 不见", "bújiàn", "đgt. bị mất, không thấy"),
        ("㉕ 带", "dài", "đgt. mang, dẫn, đưa"),
        ("㉖ 帮助", "bāngzhù", "đgt. giúp, giúp đỡ"),
        ("㉗ 照片", "zhàopiàn", "dt. ảnh (chụp)"),
    ]
    v4_isl = rms_islands(os.path.join(SGK_AUDIO_DIR, "01-8.mp3"), min_gap=0.18)
    assert len(v4_isl) == 10, f"01-8 islands={len(v4_isl)}"

    pages = []
    questions = []

    # ---- Page 002 (pdf 14) ----
    rgb2, gray2 = render_rgb(doc, 14)
    p2_bubbles = detect_speech_bubbles(rgb2, 33.0, 82.0, 7)
    p2_v_top, p2_v_bot = detect_tan_table_bounds(rgb2, (68.0, 71.0), 50.0, 81.5)
    p2_divs = detect_vocab_dividers(rgb2, 52.0, 89.0, 52.5, 81.0)
    # Use clean row boundaries: [53.21, 58.63, 62.89, 67.14, 69.53, 75.71, 78.04, 80.47]
    v1_bounds = [53.21, 58.63, 62.89, 67.14, 69.53, 75.71, 78.04, p2_v_bot]

    p2_cues = []
    for i, ((spk, lines_zh, py, vi), (t0, t1, _), rc) in enumerate(zip(b1_turns, b1_times, p2_bubbles)):
        p2_cues.extend(split_bubble_into_text_lines(
            gray2, rc, lines_zh, t0, t1, i, "hsk3-l01-b1", "01-1.mp3", spk, py, vi
        ))
    for i, ((zh, py, vi), y_a, y_b) in enumerate(zip(v1_items, v1_bounds[:-1], v1_bounds[1:])):
        t0 = v1_isl[2 * i][0]
        t1 = v1_isl[2 * i + 1][1]
        p2_cues.append({
            "id": f"hsk3-l01-v1-{i+1}",
            "trackMatch": "01-2.mp3",
            "startSec": t0,
            "endSec": t1,
            "rect": {"x": 52.0, "y": round(y_a, 2), "w": 38.0, "h": round(y_b - y_a, 2)},
            "speaker": "Từ mới",
            "textZh": zh,
            "pinyin": py,
            "textVi": vi,
            "style": "underline",
        })

    q_b1_1_zones = detect_mcq_options(gray2, (25.3, 27.5))
    q_b1_2_zones = detect_mcq_options(gray2, (30.8, 33.1))
    sp_b1 = nudge_pill_to_whitespace(rgb2, 74.0, 14.0, w_p=14.0)
    sp_v1 = (81.0, 50.7)
    pages.append({
        "pdfPage": 14,
        "printedPage": 2,
        "skill": "listening",
        "sectionBadge": "SGK Trang 002 · Bài khoá 1 & Từ mới ①–⑦",
        "sectionGuideVi": "Bấm Nghe hội thoại hoặc chạm thẳng vào từng bong bóng lời thoại / từng hàng từ mới để nghe và xem dòng sáng chạy kèm dịch tiếng Việt.",
        "cropY": {"top": 6.5, "bottom": 93.0},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sgk-1-1", "label": "Nghe Bài khoá 1", "align": "left", "pos": {"x": sp_b1[0], "y": sp_b1[1]}, "trackMatch": "01-1.mp3", "startSec": 0.0},
            {"id": "hsk3-l01-sgk-1-2", "label": "Nghe Từ mới 1", "align": "center", "pos": {"x": sp_v1[0], "y": sp_v1[1]}, "trackMatch": "01-2.mp3", "startSec": 0.0},
        ],
        "lineCues": p2_cues,
        "questionOverlays": [
            {"questionId": "hsk3-l01-sgk-q1", "kind": "text_zones", "zones": q_b1_1_zones},
            {"questionId": "hsk3-l01-sgk-q2", "kind": "text_zones", "zones": q_b1_2_zones},
        ],
    })
    questions.extend([
        {
            "id": "hsk3-l01-sgk-q1",
            "num": 1,
            "pageNum": 2,
            "type": "listen_mcq",
            "promptZh": "刘明和王一雪在做什么？",
            "promptPinyin": "Liú Míng hé Wáng Yīxuě zài zuò shénme?",
            "promptVi": "Lưu Minh và Vương Nhất Tuyết đang làm gì?",
            "options": [{"key": "A", "labelZh": "看电视"}, {"key": "B", "labelZh": "看手机"}, {"key": "C", "labelZh": "去机场"}],
            "acceptedAnswers": ["B"],
            "hintVi": "Nhìn bức ảnh hai bạn cầm điện thoại trên ghế sofa.",
            "explanationVi": "Hai bạn đang xem ảnh trên điện thoại (B 看手机).",
        },
        {
            "id": "hsk3-l01-sgk-q2",
            "num": 2,
            "pageNum": 2,
            "type": "listen_mcq",
            "promptZh": "刘明跟王一雪一起去机场做什么？",
            "promptPinyin": "Liú Míng gēn Wáng Yīxuě yìqǐ qù jīchǎng zuò shénme?",
            "promptVi": "Lưu Minh đi sân bay cùng Vương Nhất Tuyết để làm gì?",
            "options": [{"key": "A", "labelZh": "坐飞机"}, {"key": "B", "labelZh": "找朋友"}, {"key": "C", "labelZh": "接白家月"}],
            "acceptedAnswers": ["C"],
            "hintVi": "Nghe 2 câu cuối của đoạn hội thoại Bài khoá 1.",
            "explanationVi": "Tuần sau Gia Nguyệt và Lý Văn đến Bắc Kinh, cả hai cùng ra sân bay đón (C 接白家月).",
        },
    ])

    # ---- Page 004 (pdf 16) ----
    rgb4, gray4 = render_rgb(doc, 16)
    p4_bubbles = detect_speech_bubbles(rgb4, 7.0, 50.0, 6)
    _, p4_v_bot = detect_tan_table_bounds(rgb4, (68.0, 71.0), 10.0, 42.5)
    v2_bounds = [10.55, 14.3, 18.9, 21.55, 24.26, 28.7, 31.51, 35.98, 38.72, p4_v_bot]
    p4_cues = []
    for i, ((spk, lines_zh, py, vi), (t0, t1, _), rc) in enumerate(zip(b2_turns, b2_times, p4_bubbles)):
        p4_cues.extend(split_bubble_into_text_lines(
            gray4, rc, lines_zh, t0, t1, i, "hsk3-l01-b2", "01-3.mp3", spk, py, vi
        ))
    for i, ((zh, py, vi), y_a, y_b) in enumerate(zip(v2_items, v2_bounds[:-1], v2_bounds[1:])):
        t0 = v2_isl[2 * i][0]
        t1 = v2_isl[2 * i + 1][1]
        p4_cues.append({
            "id": f"hsk3-l01-v2-{i+1}",
            "trackMatch": "01-4.mp3",
            "startSec": t0,
            "endSec": t1,
            "rect": {"x": 52.0, "y": round(y_a, 2), "w": 38.0, "h": round(y_b - y_a, 2)},
            "speaker": "Từ mới",
            "textZh": zh,
            "pinyin": py,
            "textVi": vi,
            "style": "underline",
        })
    sp_b2 = nudge_pill_to_whitespace(rgb4, 33.0, 6.2, w_p=14.0)
    sp_v2 = nudge_pill_to_whitespace(rgb4, 70.5, 7.4, w_p=14.0)
    pages.append({
        "pdfPage": 16,
        "printedPage": 4,
        "skill": "listening",
        "sectionBadge": "SGK Trang 004 · Bài khoá 2 & Từ mới ⑧–⑯",
        "sectionGuideVi": "Hội thoại ở khu nhận hành lý sân bay: chạm bong bóng thoại hoặc từ mới bất kỳ để nghe theo từng dòng.",
        "cropY": {"top": 4.2, "bottom": 57.0},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sgk-1-3", "label": "Nghe Bài khoá 2", "align": "left", "pos": {"x": sp_b2[0], "y": sp_b2[1]}, "trackMatch": "01-3.mp3", "startSec": 0.0},
            {"id": "hsk3-l01-sgk-1-4", "label": "Nghe Từ mới 2", "align": "left", "pos": {"x": sp_v2[0], "y": sp_v2[1]}, "trackMatch": "01-4.mp3", "startSec": 0.0},
        ],
        "lineCues": p4_cues,
        "questionOverlays": [],
    })

    # ---- Page 006 (pdf 18) ----
    rgb6, gray6 = render_rgb(doc, 18)
    p6_bubbles = detect_speech_bubbles(rgb6, 7.0, 48.0, 6)
    _, p6_v_bot = detect_tan_table_bounds(rgb6, (68.0, 71.0), 10.0, 35.5)
    v3_bounds = [10.9, 15.37, 18.87, 23.91, 27.41, 30.88, p6_v_bot]
    p6_cues = []
    for i, ((spk, lines_zh, py, vi), (t0, t1, _), rc) in enumerate(zip(b3_turns, b3_times, p6_bubbles)):
        p6_cues.extend(split_bubble_into_text_lines(
            gray6, rc, lines_zh, t0, t1, i, "hsk3-l01-b3", "01-5.mp3", spk, py, vi
        ))
    for i, ((zh, py, vi), y_a, y_b) in enumerate(zip(v3_items, v3_bounds[:-1], v3_bounds[1:])):
        t0 = v3_isl[2 * i][0]
        t1 = v3_isl[2 * i + 1][1]
        p6_cues.append({
            "id": f"hsk3-l01-v3-{i+1}",
            "trackMatch": "01-6.mp3",
            "startSec": t0,
            "endSec": t1,
            "rect": {"x": 52.0, "y": round(y_a, 2), "w": 38.0, "h": round(y_b - y_a, 2)},
            "speaker": "Từ mới",
            "textZh": zh,
            "pinyin": py,
            "textVi": vi,
            "style": "underline",
        })
    sp_b3 = nudge_pill_to_whitespace(rgb6, 33.0, 6.2, w_p=14.0)
    sp_v3 = nudge_pill_to_whitespace(rgb6, 70.5, 7.4, w_p=14.0)
    pages.append({
        "pdfPage": 18,
        "printedPage": 6,
        "skill": "listening",
        "sectionBadge": "SGK Trang 006 · Bài khoá 3 & Từ mới ⑰–㉒",
        "sectionGuideVi": "Hội thoại đón người ở sảnh sân bay: từng khung thoại sáng và gạch chân tự động theo giọng đọc.",
        "cropY": {"top": 4.2, "bottom": 55.5},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sgk-1-5", "label": "Nghe Bài khoá 3", "align": "left", "pos": {"x": sp_b3[0], "y": sp_b3[1]}, "trackMatch": "01-5.mp3", "startSec": 0.0},
            {"id": "hsk3-l01-sgk-1-6", "label": "Nghe Từ mới 3", "align": "left", "pos": {"x": sp_v3[0], "y": sp_v3[1]}, "trackMatch": "01-6.mp3", "startSec": 0.0},
        ],
        "lineCues": p6_cues,
        "questionOverlays": [],
    })

    # ---- Page 007 (pdf 19): Bài khoá 4 (10 lines underline sync!) ----
    rgb7, gray7 = render_rgb(doc, 19)
    p7_lines = detect_passage_lines(gray7, (15.5, 58.6), (58.0, 86.0), 10)
    p7_cues = []
    for i, ((zh, vi), (t0, t1), rc) in enumerate(zip(b4_lines, b4_times, p7_lines)):
        p7_cues.append({
            "id": f"hsk3-l01-b4-l{i+1}",
            "trackMatch": "01-7.mp3",
            "startSec": t0,
            "endSec": t1,
            "rect": rc,
            "speaker": f"Dòng {i+1}",
            "textZh": zh,
            "textVi": vi,
            "style": "underline",
        })
    q_b4_1_zones = detect_mcq_options(gray7, (46.8, 49.0))
    q_b4_2_zones = detect_mcq_options(gray7, (52.3, 54.8))
    sp_b4 = nudge_pill_to_whitespace(rgb7, 81.5, 42.3, w_p=14.0)
    pages.append({
        "pdfPage": 19,
        "printedPage": 7,
        "skill": "reading",
        "sectionBadge": "SGK Trang 007 · Bài khoá 4 (Gạch chân từng dòng)",
        "sectionGuideVi": "Bấm Nghe Bài khoá 4 (1-7): từng hàng chữ trong nhật ký của Lý Văn sẽ tự động gạch chân đỏ & sáng dòng kèm dịch nghĩa.",
        "cropY": {"top": 31.0, "bottom": 88.5},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sgk-1-7", "label": "Nghe Bài khoá 4", "align": "left", "pos": {"x": sp_b4[0], "y": sp_b4[1]}, "trackMatch": "01-7.mp3", "startSec": 0.0},
        ],
        "lineCues": p7_cues,
        "questionOverlays": [
            {"questionId": "hsk3-l01-sgk-q3", "kind": "text_zones", "zones": q_b4_1_zones},
            {"questionId": "hsk3-l01-sgk-q4", "kind": "text_zones", "zones": q_b4_2_zones},
        ],
    })
    questions.extend([
        {
            "id": "hsk3-l01-sgk-q3",
            "num": 3,
            "pageNum": 7,
            "type": "listen_mcq",
            "promptZh": "李文回北京的路上花了多长时间？",
            "promptPinyin": "Lǐ Wén huí Běijīng de lùshàng huā le duō cháng shíjiān?",
            "promptVi": "Lý Văn mất bao lâu trên đường về Bắc Kinh?",
            "options": [{"key": "A", "labelZh": "几个小时"}, {"key": "B", "labelZh": "十几个小时"}, {"key": "C", "labelZh": "几十个小时"}],
            "acceptedAnswers": ["B"],
            "hintVi": "Nghe dòng 1–2 của Bài khoá 4.",
            "explanationVi": "Bài đọc viết: 虽然路上花了十几个小时 (Mặc dù trên đường mất hơn mười tiếng) → B.",
        },
        {
            "id": "hsk3-l01-sgk-q4",
            "num": 4,
            "pageNum": 7,
            "type": "listen_mcq",
            "promptZh": "李文觉得王老师的姐姐看起来怎么样？",
            "promptPinyin": "Lǐ Wén juéde Wáng lǎoshī de jiějie kàn qǐlái zěnmeyàng?",
            "promptVi": "Lý Văn thấy chị gái cô Vương trông thế nào?",
            "options": [{"key": "A", "labelZh": "很累"}, {"key": "B", "labelZh": "很年轻"}, {"key": "C", "labelZh": "很像王老师"}],
            "acceptedAnswers": ["B"],
            "hintVi": "Nghe dòng 8–9 của Bài khoá 4.",
            "explanationVi": "Bài đọc viết: 她看起来比照片上年轻 (Chị ấy trông trẻ hơn so với trong ảnh) → B 很年轻.",
        },
    ])

    # ---- Page 008 (pdf 20): Từ mới 4 (㉓–㉗) ----
    rgb8, _ = render_rgb(doc, 20)
    v4_rects = [
        {"x": 12.2, "y": 10.52, "w": 38.2, "h": 3.63},
        {"x": 12.2, "y": 14.15, "w": 38.2, "h": 2.67},
        {"x": 12.2, "y": 16.82, "w": 38.2, "h": 2.71},
        {"x": 50.8, "y": 10.52, "w": 38.4, "h": 3.75},
        {"x": 50.8, "y": 14.27, "w": 38.4, "h": 2.65},
    ]
    p8_cues = []
    for i, ((zh, py, vi), rc) in enumerate(zip(v4_items, v4_rects)):
        t0 = v4_isl[2 * i][0]
        t1 = v4_isl[2 * i + 1][1]
        p8_cues.append({
            "id": f"hsk3-l01-v4-{i+1}",
            "trackMatch": "01-8.mp3",
            "startSec": t0,
            "endSec": t1,
            "rect": rc,
            "speaker": "Từ mới",
            "textZh": zh,
            "pinyin": py,
            "textVi": vi,
            "style": "underline",
        })
    sp_v4 = nudge_pill_to_whitespace(rgb8, 32.0, 8.9, w_p=14.0)
    pages.append({
        "pdfPage": 20,
        "printedPage": 8,
        "skill": "listening",
        "sectionBadge": "SGK Trang 008 · Từ mới ㉓–㉗",
        "sectionGuideVi": "Nghe bảng từ mới cuối bài (㉓–㉗): chạm vào ô bất kỳ để nghe phát âm chuẩn.",
        "cropY": {"top": 5.5, "bottom": 22.0},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sgk-1-8", "label": "Nghe Từ mới 4", "align": "left", "pos": {"x": sp_v4[0], "y": sp_v4[1]}, "trackMatch": "01-8.mp3", "startSec": 0.0},
        ],
        "lineCues": p8_cues,
        "questionOverlays": [],
    })

    # Verify all sectionAudioPins ink overlap <= 2.5%
    for pg in pages:
        rgb_p, _ = render_rgb(doc, pg["pdfPage"])
        for sp in pg["sectionAudioPins"]:
            if sp.get("align") == "center":
                r = nonwhite_ratio(rgb_p, sp["pos"]["x"] - 6.5, sp["pos"]["y"] - 0.85, sp["pos"]["x"] + 6.5, sp["pos"]["y"] + 0.85)
            else:
                r = nonwhite_ratio(rgb_p, sp["pos"]["x"], sp["pos"]["y"] - 0.85, sp["pos"]["x"] + 13.0, sp["pos"]["y"] + 0.85)
            print(f"Pin {sp['id']} p.{pg['printedPage']:03d} pos={sp['pos']} ink={r:.2f}%")
        draw_audit(rgb_p, pg, os.path.join(AUDIT_DIR, f"sgk_p{pg['printedPage']:03d}.png"))

    bundle = {
        "key": f"sgk:{HSK3_CID}:1",
        "courseId": HSK3_CID,
        "lessonNum": 1,
        "overlay": {
            "key": f"sgk:{HSK3_CID}:1",
            "courseId": HSK3_CID,
            "lessonNum": 1,
            "documentMode": "sgk",
            "titleVi": "SGK Bài 1: 我们去机场接你们 — Anh chị sẽ đến sân bay đón các em",
            "pages": pages,
        },
        "worksheet": {
            "key": f"sgk:{HSK3_CID}:1",
            "courseId": HSK3_CID,
            "lessonNum": 1,
            "titleZh": "我们去机场接你们",
            "titleVi": "SGK Bài 1: Anh chị sẽ đến sân bay đón các em",
            "subtitleVi": "Nghe 4 bài khoá & bảng từ mới có dòng sáng chạy theo giọng đọc và trả lời nhanh 4 câu hỏi trên trang sách.",
            "sections": [
                {
                    "id": "sgk-b1",
                    "skill": "listening",
                    "badge": "SGK · Bài khoá 1 & 4",
                    "titleVi": "Trả lời nhanh Bài khoá 1 & 4",
                    "guideVi": "Nghe hội thoại & bài đọc rồi chạm chọn A, B, C ngay trên trang sách.",
                    "questions": questions,
                }
            ],
        },
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=2)
    total_cues = sum(len(pg["lineCues"]) for pg in pages)
    print(f"Saved {OUT_JSON}: {len(pages)} pages, {total_cues} lineCues, {len(questions)} questions")


if __name__ == "__main__":
    main()
