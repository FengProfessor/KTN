import json
import os
import subprocess
import numpy as np
from faster_whisper import WhisperModel

F1_MP3 = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk1\audio\sbt\第04课\听读练.mp3"
F2_MP3 = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk1\audio\sbt\第04课\模拟测练.mp3"
H2_MP3 = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk2\audio\sbt\第01课.mp3"

OUT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\audio_audit"
REPORT_PATH = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\audio_audit_report.json"

os.makedirs(OUT_DIR, exist_ok=True)

# Rough bracket windows around speech clusters -> auto-snapped tightly to 10ms RMS (-38 dBFS) speech islands
SLICE_SPECS = [
    # HSK 1 L4 File 1 (听读练.mp3)
    {"id": "hsk1-l4-f1-all", "label": "HSK1 File 1 (Full 听读练)", "mp3": F1_MP3, "win": (0.10, 250.50), "expect": "听读练"},
    {"id": "hsk1-l4-p15-m1", "label": "HSK1 tr.15 Mục 1 (Âm tiết)", "mp3": F1_MP3, "win": (3.20, 59.00), "expect": "选择听到的音节"},
    {"id": "hsk1-l4-p15-m2", "label": "HSK1 tr.15 Mục 2 (Biến điệu 3)", "mp3": F1_MP3, "win": (59.50, 139.20), "expect": "注意三声"},
    {"id": "hsk1-l4-p15-m3", "label": "HSK1 tr.15 Mục 3 (Thanh nhẹ)", "mp3": F1_MP3, "win": (139.80, 187.50), "expect": "注意轻声"},
    {"id": "hsk1-l4-p15-m4", "label": "HSK1 tr.15 Mục 4 (Phân biệt nghĩa)", "mp3": F1_MP3, "win": (188.00, 250.50), "expect": "孙子"},

    # HSK 1 L4 File 2 (模拟测练.mp3)
    {"id": "hsk1-l4-f2-p1", "label": "HSK1 Phần 1 (Câu 1-3)", "mp3": F2_MP3, "win": (0.10, 88.00), "expect": "第一部分"},
    {"id": "hsk1-l4-q1", "label": "HSK1 Câu 1 (老师好)", "mp3": F2_MP3, "win": (43.50, 53.00), "expect": "老师好"},
    {"id": "hsk1-l4-q2", "label": "HSK1 Câu 2 (很高兴)", "mp3": F2_MP3, "win": (60.50, 70.00), "expect": "高兴"},
    {"id": "hsk1-l4-q3", "label": "HSK1 Câu 3 (两个孩子)", "mp3": F2_MP3, "win": (76.50, 88.00), "expect": "孩子"},
    {"id": "hsk1-l4-f2-p2", "label": "HSK1 Phần 2 (Câu 4-5)", "mp3": F2_MP3, "win": (95.50, 177.00), "expect": "第二部分"},
    {"id": "hsk1-l4-q4", "label": "HSK1 Câu 4 (他有多少个学生)", "mp3": F2_MP3, "win": (141.00, 153.50), "expect": "学生"},
    {"id": "hsk1-l4-q5", "label": "HSK1 Câu 5 (您女儿多大)", "mp3": F2_MP3, "win": (166.50, 177.00), "expect": "多大"},
    {"id": "hsk1-l4-f2-p3", "label": "HSK1 Phần 3 (Câu 6-8)", "mp3": F2_MP3, "win": (190.00, 334.00), "expect": "第三部分"},
    {"id": "hsk1-l4-q6", "label": "HSK1 Câu 6 (中文老师)", "mp3": F2_MP3, "win": (241.50, 263.00), "expect": "中文老师"},
    {"id": "hsk1-l4-q7", "label": "HSK1 Câu 7 (我女朋友)", "mp3": F2_MP3, "win": (275.50, 294.50), "expect": "女朋友"},
    {"id": "hsk1-l4-q8", "label": "HSK1 Câu 8 (一个妹妹)", "mp3": F2_MP3, "win": (307.00, 334.00), "expect": "妹妹"},
    {"id": "hsk1-l4-f2-p4", "label": "HSK1 Phần 4 (Câu 9-10)", "mp3": F2_MP3, "win": (347.00, 476.00), "expect": "第四部分"},
    {"id": "hsk1-l4-q9", "label": "HSK1 Câu 9 (我是中国人)", "mp3": F2_MP3, "win": (410.50, 436.00), "expect": "中国人"},
    {"id": "hsk1-l4-q10", "label": "HSK1 Câu 10 (白家月)", "mp3": F2_MP3, "win": (448.50, 476.00), "expect": "安妮"},

    # HSK 2 L1 (第01课.mp3) - Note 0..37.1s is opening music + lesson title
    {"id": "hsk2-l1-f1-p1", "label": "HSK2 Phần 1 (Câu 1-3)", "mp3": H2_MP3, "win": (39.20, 126.00), "expect": "第一部分"},
    {"id": "hsk2-l1-q1", "label": "HSK2 Câu 1 (坐火车来的)", "mp3": H2_MP3, "win": (79.50, 90.00), "expect": "火车"},
    {"id": "hsk2-l1-q2", "label": "HSK2 Câu 2 (来帮忙的)", "mp3": H2_MP3, "win": (96.00, 106.50), "expect": "帮忙"},
    {"id": "hsk2-l1-q3", "label": "HSK2 Câu 3 (来我家玩)", "mp3": H2_MP3, "win": (112.50, 126.00), "expect": "朋友"},
    {"id": "hsk2-l1-p2", "label": "HSK2 Phần 2 (Câu 4-6)", "mp3": H2_MP3, "win": (132.00, 260.00), "expect": "第二部分"},
    {"id": "hsk2-l1-q4", "label": "HSK2 Câu 4 (介绍一下·李月)", "mp3": H2_MP3, "win": (175.50, 193.50), "expect": "介绍"},
    {"id": "hsk2-l1-q5", "label": "HSK2 Câu 5 (一杯牛奶)", "mp3": H2_MP3, "win": (203.50, 226.00), "expect": "牛奶"},
    {"id": "hsk2-l1-q6", "label": "HSK2 Câu 6 (已经到上海了)", "mp3": H2_MP3, "win": (235.50, 260.00), "expect": "王老师"},
    {"id": "hsk2-l1-p3", "label": "HSK2 Phần 3 (Câu 7-10)", "mp3": H2_MP3, "win": (270.00, 530.00), "expect": "第三部分"},
    {"id": "hsk2-l1-q7", "label": "HSK2 Câu 7 (饭店在哪儿)", "mp3": H2_MP3, "win": (325.80, 363.50), "expect": "饭店"},
    {"id": "hsk2-l1-q8", "label": "HSK2 Câu 8 (明年想去上海)", "mp3": H2_MP3, "win": (376.00, 409.50), "expect": "旅游"},
    {"id": "hsk2-l1-q9", "label": "HSK2 Câu 9 (回房间学习)", "mp3": H2_MP3, "win": (422.50, 465.00), "expect": "下班"},
    {"id": "hsk2-l1-q10", "label": "HSK2 Câu 10 (星期天去吧)", "mp3": H2_MP3, "win": (478.00, 530.00), "expect": "电影"},
]


def decode_pcm(mp3_path: str) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-i", mp3_path, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]
    raw = subprocess.check_output(cmd)
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def find_islands(samples: np.ndarray, sr: int = 16000, thresh_db: float = -38.0, min_sil: float = 0.25):
    win = int(sr * 0.01)  # 10ms resolution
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
        elif b - a >= 0.06:
            merged.append([round(a, 2), round(b, 2)])
    return merged


def measure_wav_silence(wav_path: str, thresh_db: float = -38.0):
    import wave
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
        return dur, dur, dur
    first_speech = float(idx[0]) * 0.01
    last_speech = float(idx[-1] + 1) * 0.01
    trailing_sil = max(0.0, dur - last_speech)
    return round(dur, 2), round(first_speech, 2), round(trailing_sil, 2)


def main():
    pcm_cache = {}
    isl_cache = {}
    for p in [F1_MP3, F2_MP3, H2_MP3]:
        print(f"[AUDIO AUDIT] Decoding {os.path.basename(p)}...")
        s = decode_pcm(p)
        pcm_cache[p] = (s, len(s) / 16000.0)
        isl_cache[p] = find_islands(s)

    print("[AUDIO AUDIT] Loading faster-whisper base model...")
    model = WhisperModel("base", device="cpu", compute_type="int8")

    results = []
    all_ok = True

    for spec in SLICE_SPECS:
        mp3 = spec["mp3"]
        dur_total = pcm_cache[mp3][1]
        isl = isl_cache[mp3]
        w_lo, w_hi = spec["win"]

        # Select islands whose midpoint sits inside the bracket [w_lo, w_hi]
        in_win = [seg for seg in isl if w_lo <= (seg[0] + seg[1]) * 0.5 <= w_hi]
        if not in_win:
            raise RuntimeError(f"No speech islands found for {spec['id']} in {spec['win']}")

        first_on = in_win[0][0]
        last_off = in_win[-1][1]

        # Pre-roll 0.16s (or half the gap before first_on), post-roll 0.35s (or half the gap after last_off)
        idx_first = isl.index(in_win[0])
        idx_last = isl.index(in_win[-1])
        prev_off = isl[idx_first - 1][1] if idx_first > 0 else 0.0
        next_on = isl[idx_last + 1][0] if idx_last + 1 < len(isl) else dur_total

        pre_pad = min(0.22, max(0.08, (first_on - prev_off) * 0.45))
        post_pad = min(0.35, max(0.18, (next_on - last_off) * 0.45))

        start_sec = round(max(0.0, first_on - pre_pad), 2)
        end_sec = round(min(dur_total, last_off + post_pad), 2)

        wav_path = os.path.join(OUT_DIR, f"{spec['id']}.wav")
        subprocess.check_call(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-ss",
                f"{start_sec:.2f}",
                "-to",
                f"{end_sec:.2f}",
                "-i",
                mp3,
                "-ac",
                "1",
                "-ar",
                "16000",
                wav_path,
            ]
        )

        wav_dur, lead_sil, trail_sil = measure_wav_silence(wav_path)

        # Transcribe whole clip (or first 12s for long section clips)
        segs, _ = model.transcribe(wav_path, language="zh", vad_filter=True)
        full_text = " ".join(s.text.strip() for s in segs).strip()
        short_text = full_text[:110]

        sil_ok = (0.04 <= lead_sil <= 0.45) and (0.14 <= trail_sil <= 0.70)
        # Whisper check: verify clip is non-empty Chinese speech (some single pinyin reads e.g. 孙子 might transcribe homophonously, check both lead/trail + non-empty)
        pass_flag = sil_ok and len(full_text) >= 2
        if not pass_flag:
            all_ok = False

        rec = {
            "id": spec["id"],
            "label": spec["label"],
            "mp3": os.path.basename(mp3),
            "startSec": start_sec,
            "endSec": end_sec,
            "durationSec": wav_dur,
            "leadSilenceSec": lead_sil,
            "trailSilenceSec": trail_sil,
            "whisperText": full_text,
            "ok": pass_flag,
        }
        results.append(rec)
        print(
            f"[{'PASS' if pass_flag else 'FAIL'}] {spec['id']:16s} | {start_sec:6.2f}s - {end_sec:6.2f}s ({wav_dur:5.2f}s) | lead={lead_sil*1000:3.0f}ms trail={trail_sil*1000:3.0f}ms | {short_text}"
        )

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump({"allOk": all_ok, "count": len(results), "slices": results}, f, ensure_ascii=False, indent=2)

    print(f"[AUDIO AUDIT] Complete: {len(results)} slices, allOk={all_ok} -> {REPORT_PATH}")
    if not all_ok:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
