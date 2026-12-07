import json
import os
import subprocess
import wave
import numpy as np
from faster_whisper import WhisperModel

ROOT = r"d:\Vibe\khongtunhi_sofl_style\assets"
SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"
OUT_WAV_ROOT = os.path.join(SCRATCH_DIR, "audio_audit_all")
REPORT_PATH = os.path.join(SCRATCH_DIR, "audio_audit_all_report.json")

os.makedirs(OUT_WAV_ROOT, exist_ok=True)


def decode_pcm(mp3_path: str) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-i", mp3_path, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]
    raw = subprocess.check_output(cmd)
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def find_islands(samples: np.ndarray, sr: int = 16000, thresh_db: float = -38.0, min_sil: float = 0.30):
    win = int(sr * 0.01)
    n = len(samples) // win
    frames = samples[: n * win].reshape(n, win)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms + 1e-12)
    active = db > thresh_db
    segs = []
    in_seg = False
    st = 0
    for i, a in enumerate(active):
        if a and not in_seg:
            st = i
            in_seg = True
        elif not a and in_seg:
            segs.append([st * 0.01, i * 0.01])
            in_seg = False
    if in_seg:
        segs.append([st * 0.01, n * 0.01])
    merged = []
    for a, b in segs:
        if merged and a - merged[-1][1] < min_sil:
            merged[-1][1] = b
        elif b - a >= 0.03:
            merged.append([round(a, 2), round(b, 2)])
    return merged


def split_blocks(isl, min_gap: float):
    if not isl:
        return []
    blocks = [[isl[0]]]
    for seg in isl[1:]:
        if seg[0] - blocks[-1][-1][1] >= min_gap:
            blocks.append([seg])
        else:
            blocks[-1].append(seg)
    return blocks


def snap_window(isl, dur_total: float, w_lo: float, w_hi: float):
    in_win = [seg for seg in isl if w_lo <= (seg[0] + seg[1]) * 0.5 <= w_hi]
    if not in_win:
        raise RuntimeError(f"No speech islands inside [{w_lo}, {w_hi}]")
    first_on = in_win[0][0]
    last_off = in_win[-1][1]
    idx_first = isl.index(in_win[0])
    idx_last = isl.index(in_win[-1])
    prev_off = isl[idx_first - 1][1] if idx_first > 0 else 0.0
    next_on = isl[idx_last + 1][0] if idx_last + 1 < len(isl) else dur_total
    pre_pad = min(0.22, max(0.08, (first_on - prev_off) * 0.45))
    post_pad = min(0.35, max(0.18, (next_on - last_off) * 0.45))
    return round(max(0.0, first_on - pre_pad), 2), round(min(dur_total, last_off + post_pad), 2)


def snap_block(isl, dur_total: float, block):
    return snap_window(isl, dur_total, block[0][0] - 0.01, block[-1][1] + 0.01)


def split_intro_question_block(block):
    # Blocks starting "现在开始第X题 ..." have a 2.2s..4.0s pause before the number "一"/"四"/"六"/"七"/"九"
    sub = split_blocks(block, min_gap=2.2)
    if len(sub) >= 2:
        # Everything after the first intro sub-block belongs to the actual question
        rest = [seg for sb in sub[1:] for seg in sb]
        return rest
    # Fallback: try 1.8s gap
    sub2 = split_blocks(block, min_gap=1.8)
    if len(sub2) >= 2:
        return [seg for sb in sub2[1:] for seg in sb]
    return block


def measure_wav_silence(wav_path: str, thresh_db: float = -38.0):
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        frames = wf.readframes(wf.getnframes())
    s = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if nch > 1:
        s = s.reshape(-1, nch)[:, 0]
    win = int(sr * 0.01)
    n = len(s) // win
    if n == 0:
        return 0.0, 0.0, 0.0
    rms = np.sqrt(np.mean(s[: n * win].reshape(n, win) ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms + 1e-12)
    idx = np.where(db > thresh_db)[0]
    dur = len(s) / sr
    if len(idx) == 0:
        return round(dur, 2), round(dur, 2), round(dur, 2)
    first_speech = float(idx[0]) * 0.01
    last_speech = float(idx[-1] + 1) * 0.01
    trailing_sil = max(0.0, dur - last_speech)
    return round(dur, 2), round(first_speech, 2), round(trailing_sil, 2)


# Verified studio windows for HSK 1 File 1 (L1..L6)
HSK1_F1_SPECS = {
    1: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第01课", "听读练.mp3"),
        "trackMatch": "听读练",
        "items": [
            ("f1-all", "Toàn bài File 1 (听读练)", (0.0, 372.2), False),
            ("p04-m1", "Mục 1 · Thanh mẫu & Vận mẫu", (3.8, 108.5), True),
            ("p04-m2", "Mục 2 · Nghe viết thanh mẫu", (110.5, 189.0), True),
            ("p04-m3", "Mục 3 · Nghe viết vận mẫu", (191.5, 270.5), True),
            ("p04-m4", "Mục 4 · Nghe viết thanh điệu", (273.0, 336.5), True),
            ("p04-m5-intro", "Mục 5 · Nghe hội thoại chọn tranh", (337.8, 372.2), False),
            ("q1", "Mục 5 · Câu 1", (349.5, 356.0), True),
            ("q2", "Mục 5 · Câu 2", (358.0, 365.0), True),
            ("q3", "Mục 5 · Câu 3", (367.0, 372.2), True),
        ],
    },
    2: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第02课", "听读练 - phần bài tập .mp3"),
        "trackMatch": "听读练",
        "items": [
            ("f1-all", "Toàn bài File 1 (听读练)", (0.0, 253.3), False),
            ("p08-m1", "Mục 1 · Nghe viết thanh mẫu j/q/x", (3.5, 53.5), True),
            ("p08-m2", "Mục 2 · Nghe viết vận mẫu i/ü", (56.2, 137.2), True),
            ("p08-m3", "Mục 3 · Nghe viết thanh điệu", (140.5, 206.5), True),
            ("p08-m4-intro", "Mục 4 · Nghe hội thoại chọn tranh", (208.0, 253.3), False),
            ("q1", "Mục 4 · Câu 1", (214.8, 220.2), True),
            ("q2", "Mục 4 · Câu 2", (222.5, 228.0), True),
            ("q3", "Mục 4 · Câu 3", (230.2, 238.0), True),
            ("q4", "Mục 4 · Câu 4", (240.8, 253.3), True),
        ],
    },
    3: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第03课", "Phần bài tập.mp3"),
        "trackMatch": "Phần bài tập",
        "items": [
            ("f1-all", "Toàn bài File 1 (Phần bài tập)", (0.0, 282.5), False),
            ("p11-m1", "Mục 1 · Nghe viết thanh mẫu z/c/s/zh/ch/sh/r", (3.5, 68.5), True),
            ("p11-m2", "Mục 2 · Nghe viết vận mẫu", (71.0, 145.5), True),
            ("p12-m3", "Mục 3 · Nghe viết thanh điệu", (148.5, 230.0), True),
            ("p12-m4-intro", "Mục 4 · Nghe hội thoại chọn tranh", (232.0, 282.5), False),
            ("q1", "Mục 4 · Câu 1", (238.5, 247.0), True),
            ("q2", "Mục 4 · Câu 2", (249.0, 258.5), True),
            ("q3", "Mục 4 · Câu 3", (260.5, 269.0), True),
            ("q4", "Mục 4 · Câu 4", (270.8, 282.5), True),
        ],
    },
    4: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第04课", "听读练.mp3"),
        "trackMatch": "听读练",
        "items": [
            ("f1-all", "Toàn bài File 1 (听读练)", (0.0, 252.3), False),
            ("p15-m1", "Mục 1 · Phân biệt âm tiết", (3.5, 58.0), True),
            ("p15-m2", "Mục 2 · Biến điệu thanh 3", (59.5, 139.0), True),
            ("p15-m3", "Mục 3 · Thanh nhẹ", (139.8, 187.0), True),
            ("p15-m4", "Mục 4 · Phân biệt nghĩa thanh nhẹ", (188.0, 252.3), True),
        ],
    },
    5: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第05课", "听读练.mp3"),
        "trackMatch": "听读练",
        "items": [
            ("f1-all", "Toàn bài File 1 (听读练)", (0.0, 182.9), False),
            ("p23-m1", "Mục 1 · Phân biệt âm tiết", (3.8, 59.5), True),
            ("p24-m2", "Mục 2 · Biến điệu của 不", (61.5, 125.0), True),
            ("p24-m3", "Mục 3 · Biến điệu của 一", (127.0, 182.9), True),
        ],
    },
    6: {
        "mp3": os.path.join(ROOT, "hsk1", "audio", "sbt", "第06课", "听读练.mp3"),
        "trackMatch": "听读练",
        "items": [
            ("f1-all", "Toàn bài File 1 (听读练)", (0.0, 113.2), False),
            ("p32-m1", "Mục 1 · Phân biệt từ song âm tiết", (3.8, 49.0), True),
            ("p32-m2", "Mục 2 · Âm uốn lưỡi 儿化", (50.8, 113.2), True),
        ],
    },
}


def build_hsk1_f2_slices(lnum: int, isl, dur_total: float):
    # Special handling for L05 where Q1..Q3 gaps are ~2.25-2.60s instead of >=4.5s
    if lnum == 5:
        p1_head_isl = [x for x in isl if x[0] < 39.5]
        q1_b = [x for x in isl if 41.0 <= x[0] <= 49.0]
        q2_b = [x for x in isl if 50.0 <= x[0] <= 58.5]
        q3_b = [x for x in isl if 59.8 <= x[0] <= 68.5]
        rest = split_blocks([x for x in isl if x[0] >= 69.5], min_gap=4.5)
        assert len(rest) == 10, f"L05 F2 expected 10 remaining blocks from 69.5s, got {len(rest)}"
        p2_b = split_intro_question_block(rest[1])
        p3_b = split_intro_question_block(rest[4])
        p4_b = split_intro_question_block(rest[8])
        blocks_map = {
            "p1": (p1_head_isl[0][0], q3_b[-1][1]),
            "q1": (q1_b[0][0], q1_b[-1][1]),
            "q2": (q2_b[0][0], q2_b[-1][1]),
            "q3": (q3_b[0][0], q3_b[-1][1]),
            "p2": (rest[0][0][0], rest[2][-1][1]),
            "q4": (p2_b[0][0], p2_b[-1][1]),
            "q5": (rest[2][0][0], rest[2][-1][1]),
            "p3": (rest[3][0][0], rest[6][-1][1]),
            "q6": (p3_b[0][0], p3_b[-1][1]),
            "q7": (rest[5][0][0], rest[5][-1][1]),
            "q8": (rest[6][0][0], rest[6][-1][1]),
            "p4": (rest[7][0][0], rest[9][-1][1]),
            "q9": (p4_b[0][0], p4_b[-1][1]),
            "q10": (rest[9][0][0], rest[9][-1][1]),
        }
    else:
        bl = split_blocks(isl, min_gap=4.5)
        assert len(bl) == 14, f"HSK1 L{lnum:02d} F2 expected 14 blocks, got {len(bl)}"
        b_q1 = split_intro_question_block(bl[1])
        b_q4 = split_intro_question_block(bl[5])
        b_q6 = split_intro_question_block(bl[8])
        b_q9 = split_intro_question_block(bl[12])
        blocks_map = {
            "p1": (bl[0][0][0], bl[3][-1][1]),
            "q1": (b_q1[0][0], b_q1[-1][1]),
            "q2": (bl[2][0][0], bl[2][-1][1]),
            "q3": (bl[3][0][0], bl[3][-1][1]),
            "p2": (bl[4][0][0], bl[6][-1][1]),
            "q4": (b_q4[0][0], b_q4[-1][1]),
            "q5": (bl[6][0][0], bl[6][-1][1]),
            "p3": (bl[7][0][0], bl[10][-1][1]),
            "q6": (b_q6[0][0], b_q6[-1][1]),
            "q7": (bl[9][0][0], bl[9][-1][1]),
            "q8": (bl[10][0][0], bl[10][-1][1]),
            "p4": (bl[11][0][0], bl[13][-1][1]),
            "q9": (b_q9[0][0], b_q9[-1][1]),
            "q10": (bl[13][0][0], bl[13][-1][1]),
        }

    out = []
    order = [
        ("f2-p1", "Phần 1 (Câu 1–3)", "p1", False),
        ("q1", "Câu 1", "q1", True),
        ("q2", "Câu 2", "q2", True),
        ("q3", "Câu 3", "q3", True),
        ("f2-p2", "Phần 2 (Câu 4–5)", "p2", False),
        ("q4", "Câu 4", "q4", True),
        ("q5", "Câu 5", "q5", True),
        ("f2-p3", "Phần 3 (Câu 6–8)", "p3", False),
        ("q6", "Câu 6", "q6", True),
        ("q7", "Câu 7", "q7", True),
        ("q8", "Câu 8", "q8", True),
        ("f2-p4", "Phần 4 (Câu 9–10)", "p4", False),
        ("q9", "Câu 9", "q9", True),
        ("q10", "Câu 10", "q10", True),
    ]
    for sid, label, key, transcribe in order:
        lo, hi = blocks_map[key]
        st, en = snap_window(isl, dur_total, lo - 0.01, hi + 0.01)
        out.append((sid, label, st, en, transcribe))
    return out


def build_hsk2_slices(lnum: int, isl, dur_total: float):
    jingle_end = isl[0][1] if (isl and isl[0][1] - isl[0][0] > 15.0) else 0.0
    rest = [x for x in isl if x[0] > jingle_end] if jingle_end else isl
    bl = split_blocks(rest, min_gap=4.5)
    assert len(bl) == 13, f"HSK2 L{lnum:02d} expected 13 blocks, got {len(bl)}"

    # Skip block[0] header/intro when jumping to Q1; note bl[0] ends with "现在开始第一题", bl[1] IS Q1 ("一 ...")
    blocks_map = {
        "p1": (bl[0][0][0], bl[3][-1][1]),
        "q1": (bl[1][0][0], bl[1][-1][1]),
        "q2": (bl[2][0][0], bl[2][-1][1]),
        "q3": (bl[3][0][0], bl[3][-1][1]),
        "p2": (bl[4][0][0], bl[7][-1][1]),
        "q4": (bl[5][0][0], bl[5][-1][1]),
        "q5": (bl[6][0][0], bl[6][-1][1]),
        "q6": (bl[7][0][0], bl[7][-1][1]),
        "p3": (bl[8][0][0], bl[12][-1][1]),
        "q7": (bl[9][0][0], bl[9][-1][1]),
        "q8": (bl[10][0][0], bl[10][-1][1]),
        "q9": (bl[11][0][0], bl[11][-1][1]),
        "q10": (bl[12][0][0], bl[12][-1][1]),
    }
    order = [
        ("f1-p1", "Phần 1 (Câu 1–3)", "p1", False),
        ("q1", "Câu 1", "q1", True),
        ("q2", "Câu 2", "q2", True),
        ("q3", "Câu 3", "q3", True),
        ("p2", "Phần 2 (Câu 4–6)", "p2", False),
        ("q4", "Câu 4", "q4", True),
        ("q5", "Câu 5", "q5", True),
        ("q6", "Câu 6", "q6", True),
        ("p3", "Phần 3 (Câu 7–10)", "p3", False),
        ("q7", "Câu 7", "q7", True),
        ("q8", "Câu 8", "q8", True),
        ("q9", "Câu 9", "q9", True),
        ("q10", "Câu 10", "q10", True),
    ]
    out = []
    for sid, label, key, transcribe in order:
        lo, hi = blocks_map[key]
        st, en = snap_window(rest, dur_total, lo - 0.01, hi + 0.01)
        out.append((sid, label, st, en, transcribe))
    return out


def main():
    print("[AUDIT ALL] Loading faster-whisper base model...")
    model = WhisperModel("base", device="cpu", compute_type="int8")

    master = {"allOk": True, "totalFiles": 0, "totalSlices": 0, "lessons": {}}

    def process_clip(lesson_key: str, mp3_path: str, track_match: str, sid: str, label: str, st: float, en: float, do_transcribe: bool):
        ldir = os.path.join(OUT_WAV_ROOT, lesson_key)
        os.makedirs(ldir, exist_ok=True)
        wav_path = os.path.join(ldir, f"{sid}.wav")
        subprocess.check_call(
            ["ffmpeg", "-v", "error", "-y", "-ss", f"{st:.2f}", "-to", f"{en:.2f}", "-i", mp3_path, "-ac", "1", "-ar", "16000", wav_path]
        )
        wdur, lead, trail = measure_wav_silence(wav_path)
        wtext = ""
        if do_transcribe:
            segs, _ = model.transcribe(wav_path, language="zh", vad_filter=True)
            wtext = " ".join(s.text.strip() for s in segs).strip()
            if not wtext:
                segs2, _ = model.transcribe(
                    wav_path,
                    language="zh",
                    vad_filter=False,
                    no_speech_threshold=0.95,
                    initial_prompt="汉语听力练习，请用简体中文听写：一、二、三、",
                )
                wtext = " ".join(s.text.strip() for s in segs2).strip()
        sil_ok = (0.04 <= lead <= 0.45) and (0.14 <= trail <= 0.70)
        txt_ok = (not do_transcribe) or (len(wtext) >= 1)
        ok = sil_ok and txt_ok
        if not ok:
            master["allOk"] = False
            print(f"  [FAIL] {lesson_key} {sid}: {st}-{en} lead={lead} trail={trail} txt='{wtext}'")
        master["totalSlices"] += 1
        return {
            "id": sid,
            "label": label,
            "trackMatch": track_match,
            "mp3": os.path.basename(mp3_path),
            "startSec": st,
            "endSec": en,
            "durationSec": wdur,
            "leadSilenceSec": lead,
            "trailSilenceSec": trail,
            "whisperText": wtext,
            "ok": ok,
        }

    # 1. HSK 1 L01..L15
    for lnum in range(1, 16):
        lkey = f"hsk1-l{lnum:02d}"
        entries = []
        if lnum in HSK1_F1_SPECS:
            spec = HSK1_F1_SPECS[lnum]
            mp3 = spec["mp3"]
            s = decode_pcm(mp3)
            dur = len(s) / 16000.0
            isl = find_islands(s)
            master["totalFiles"] += 1
            for sid, label, (lo, hi), do_tr in spec["items"]:
                st, en = snap_window(isl, dur, lo, hi)
                entries.append(process_clip(lkey, mp3, spec["trackMatch"], sid, label, st, en, do_tr))

        if lnum >= 4:
            mp3 = os.path.join(ROOT, "hsk1", "audio", "sbt", f"第{lnum:02d}课", "模拟测练.mp3")
            s = decode_pcm(mp3)
            dur = len(s) / 16000.0
            isl = find_islands(s)
            master["totalFiles"] += 1
            for sid, label, st, en, do_tr in build_hsk1_f2_slices(lnum, isl, dur):
                entries.append(process_clip(lkey, mp3, "模拟测练", sid, label, st, en, do_tr))

        master["lessons"][lkey] = entries
        print(f"[PASS] {lkey}: {len(entries)} slices audited")

    # 2. HSK 2 L01..L15
    for lnum in range(1, 16):
        lkey = f"hsk2-l{lnum:02d}"
        tmatch = f"第{lnum:02d}课"
        mp3 = os.path.join(ROOT, "hsk2", "audio", "sbt", f"{tmatch}.mp3")
        s = decode_pcm(mp3)
        dur = len(s) / 16000.0
        isl = find_islands(s)
        master["totalFiles"] += 1
        entries = []
        for sid, label, st, en, do_tr in build_hsk2_slices(lnum, isl, dur):
            entries.append(process_clip(lkey, mp3, tmatch, sid, label, st, en, do_tr))
        master["lessons"][lkey] = entries
        print(f"[PASS] {lkey}: {len(entries)} slices audited")

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(master, f, ensure_ascii=False, indent=2)

    print(f"[AUDIT ALL] DONE: {master['totalFiles']} MP3 files, {master['totalSlices']} WAV slices, allOk={master['allOk']} -> {REPORT_PATH}")
    if not master["allOk"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
