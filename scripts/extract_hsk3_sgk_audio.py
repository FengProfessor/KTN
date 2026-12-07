import concurrent.futures
import json
import os
import re
import av
import easyocr
import fitz
import numpy as np
from faster_whisper import WhisperModel
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
SGK_AUDIO_DIR = os.path.join(ROOT, "assets", "hsk3", "audio", "sgk")
SGK_PDF = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SGK.pdf")
OUT_AUDIO_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_audio_cache.json"
OUT_VI_TRANS = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sgk_vi_trans.json"

_WORKER_MODEL = None


def get_model():
    global _WORKER_MODEL
    if _WORKER_MODEL is None:
        _WORKER_MODEL = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=3)
    return _WORKER_MODEL


def to_pinyin(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def compute_rms_islands(s16k: np.ndarray, sr: int, merge_gap: float, min_len: float):
    hop = int(sr * 0.01)  # 10ms hop
    win = int(sr * 0.02)  # 20ms window
    n_frames = max(1, (len(s16k) - win) // hop)
    arr = s16k.astype(np.float32) / 32768.0
    # Fast strided frame RMS
    idx = np.arange(win)[None, :] + (np.arange(n_frames) * hop)[:, None]
    frames = arr[idx]
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    thr = max(0.008, 0.08 * float(np.percentile(rms, 95)))
    active = rms > thr

    raw = []
    in_a, st = False, 0
    for i, v in enumerate(active):
        if v and not in_a:
            in_a, st = True, i
        elif not v and in_a:
            in_a = False
            raw.append([st * 0.01, i * 0.01])
    if in_a:
        raw.append([st * 0.01, n_frames * 0.01])

    merged = []
    for seg in raw:
        if merged and seg[0] - merged[-1][1] < merge_gap:
            merged[-1][1] = seg[1]
        else:
            merged.append(seg)

    return [[round(s, 3), round(e, 3)] for s, e in merged if e - s >= min_len]


def process_track(task):
    lnum, tnum = task
    fname = f"{lnum:02d}-{tnum}.mp3"
    fp = os.path.join(SGK_AUDIO_DIR, fname)
    with av.open(fp) as c:
        sr = 16000
        rs = av.AudioResampler(format="s16", layout="mono", rate=sr)
        chunks = [r.to_ndarray().ravel() for f in c.decode(audio=0) for r in rs.resample(f)]
        s16k = np.concatenate(chunks)

    dur = round(len(s16k) / float(sr), 2)
    f32 = s16k.astype(np.float32) / 32768.0
    model = get_model()
    segs_iter, _ = model.transcribe(
        f32,
        language="zh",
        vad_filter=False,
        word_timestamps=True,
        initial_prompt=(
            "以下是新HSK三级标准教程课文对话、短文及生词表规范简体中文，"
            "请使用规范简体字和标点符号输出。"
        ),
    )

    segments = []
    words = []
    char_times = []
    texts = []
    for seg in segs_iter:
        stxt = seg.text.strip()
        if stxt:
            texts.append(stxt)
            segments.append([stxt, round(seg.start, 2), round(seg.end, 2)])
        if seg.words:
            for w in seg.words:
                wt = w.word.strip()
                if not wt:
                    continue
                ws = round(float(w.start), 2)
                we = round(float(w.end), 2)
                words.append([wt, ws, we])
                chars = [ch for ch in wt if not ch.isspace()]
                nch = len(chars)
                if nch > 0:
                    dt = max(0.01, we - ws) / nch
                    for ci, ch in enumerate(chars):
                        char_times.append([ch, round(ws + ci * dt, 2), round(ws + (ci + 1) * dt, 2)])

    full_text = "".join(texts).replace(" ", "")
    out = {
        "track": fname,
        "duration": dur,
        "text": full_text,
        "pinyin": to_pinyin(full_text) if full_text else "",
        "segments": segments,
        "words": words,
    }
    if tnum in (1, 3, 5, 7):
        out["char_times"] = char_times
        out["rms_islands"] = compute_rms_islands(s16k, sr, merge_gap=0.28, min_len=0.22)
    else:
        # Store fine & medium RMS islands so SGK table alignment can match any 2x word pairing
        out["fine_islands"] = compute_rms_islands(s16k, sr, merge_gap=0.06, min_len=0.10)
        out["rms_018"] = compute_rms_islands(s16k, sr, merge_gap=0.18, min_len=0.18)
    return fname, out


def extract_vi_translations():
    doc = fitz.open(SGK_PDF)
    reader = easyocr.Reader(["vi"], gpu=False, verbose=False)
    col_records = []
    # Pages 195..211 (1-based) contain "Phần dịch tiếng Việt của bài khoá"
    for pn in range(195, 212):
        pix = doc[pn - 1].get_pixmap(matrix=fitz.Matrix(2.0, 2.0), colorspace=fitz.csRGB)
        rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
        H, W = rgb.shape[:2]
        y_top = int(0.055 * H)
        y_bot = int(0.935 * H)
        mid_x = W // 2
        for side, crop in (("L", rgb[y_top:y_bot, :mid_x]), ("R", rgb[y_top:y_bot, mid_x:])):
            res = reader.readtext(crop, detail=1, paragraph=False)
            # Group boxes into horizontal lines (tol = 18px at 2x)
            items = []
            for box, txt, conf in res:
                t = re.sub(r"\s+", " ", txt).strip()
                if not t:
                    continue
                x0 = min(p[0] for p in box)
                y0 = sum(p[1] for p in box) / 4.0
                items.append((y0, x0, t))
            items.sort(key=lambda z: (z[0], z[1]))
            lines = []
            cur_y = None
            cur_toks = []
            for y0, x0, t in items:
                if cur_y is None or abs(y0 - cur_y) <= 18.0:
                    if cur_y is None:
                        cur_y = y0
                    cur_toks.append((x0, t))
                else:
                    cur_toks.sort(key=lambda z: z[0])
                    lines.append(" ".join(tok[1] for tok in cur_toks))
                    cur_y = y0
                    cur_toks = [(x0, t)]
            if cur_toks:
                cur_toks.sort(key=lambda z: z[0])
                lines.append(" ".join(tok[1] for tok in cur_toks))
            col_records.append({"pdfPage": pn, "side": side, "lines": lines})

    # Parse into lessons 1..18 sequentially
    lessons = {}
    cur_lesson = None
    cur_text = "1"
    for rec in col_records:
        for line in rec["lines"]:
            clean = line.strip()
            if not clean or "Phẩn dịch" in clean or "Phần dịch" in clean or "New HSK" in clean or "Glao trinh" in clean or "Giáo trình" in clean:
                continue
            m_b = re.match(r"^Bài\s*(\d{1,2})\b", clean, re.I)
            if m_b:
                n = int(m_b.group(1))
                if 1 <= n <= 18:
                    cur_lesson = str(n)
                    cur_text = "1"
                    lessons.setdefault(cur_lesson, {"texts": {"1": [], "2": [], "3": [], "4": []}, "raw": []})
                    rest = clean[m_b.end():].strip()
                    if rest:
                        lessons[cur_lesson]["raw"].append(rest)
                    continue
            if cur_lesson is None:
                continue
            # Check for "课文 X" OCR variants (often digits 1..4 on a short line or "Bài khoá X")
            m_k = re.match(r"^(?:[ìiI][Rkx][xkyv]|[課课]?[文叉x]|[Bb]ài\s*kho[aá])\s*([1-4])\b\s*(.*)$", clean)
            if m_k:
                cur_text = m_k.group(1)
                tail = m_k.group(2).strip()
                if tail:
                    lessons[cur_lesson]["texts"][cur_text].append(tail)
                    lessons[cur_lesson]["raw"].append(tail)
                continue
            # Sometimes OCR yields a standalone digit heading near section start or inside small artifact
            if re.fullmatch(r"[^\w\u00C0-\u024F\u1E00-\u1EFF]*([1-4])", clean):
                cur_text = clean[-1]
                continue
            lessons[cur_lesson]["texts"][cur_text].append(clean)
            lessons[cur_lesson]["raw"].append(clean)

    return {"columns": col_records, "lessons": lessons}


def main():
    tasks = [(lnum, tnum) for lnum in range(2, 19) for tnum in range(1, 9)]
    print(f"[SGK Audio] Processing {len(tasks)} MP3s across 4 workers...")
    tracks = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=4) as ex:
        for idx, (fname, data) in enumerate(ex.map(process_track, tasks), 1):
            tracks[fname] = data
            if idx % 16 == 0 or idx == len(tasks):
                print(f"[SGK Audio] {idx}/{len(tasks)} done (last={fname}, dur={data['duration']}s)")

    with open(OUT_AUDIO_CACHE, "w", encoding="utf-8") as f:
        json.dump(tracks, f, ensure_ascii=False, indent=2)
    print(f"[SGK Audio] Saved -> {OUT_AUDIO_CACHE}")

    print("[SGK ViTrans] Extracting Vietnamese translations from pp.195-211...")
    vi_data = extract_vi_translations()
    with open(OUT_VI_TRANS, "w", encoding="utf-8") as f:
        json.dump(vi_data, f, ensure_ascii=False, indent=2)
    print(f"[SGK ViTrans] Saved {len(vi_data['lessons'])} lessons -> {OUT_VI_TRANS}")


if __name__ == "__main__":
    main()
