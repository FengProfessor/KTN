import concurrent.futures
import json
import os
import av
import numpy as np
from faster_whisper import WhisperModel
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
SBT_DIR = os.path.join(ROOT, "assets", "hsk1", "audio", "sbt")
OUT_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk1_extra_audio_cache.json"

_MODEL = None


def get_model():
    global _MODEL
    if _MODEL is None:
        _MODEL = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=4)
    return _MODEL


def to_pinyin(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def decode_16k(mp3_path: str):
    container = av.open(mp3_path)
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks = []
    for frame in container.decode(audio=0):
        for r in resampler.resample(frame):
            arr = r.to_ndarray().reshape(-1)
            chunks.append(arr)
    container.close()
    if not chunks:
        return np.zeros(0, dtype=np.int16), 0.0
    s16k = np.concatenate(chunks)
    return s16k, round(len(s16k) / 16000.0, 2)


def find_gaps(s16k: np.ndarray, min_gap_sec: float = 0.75):
    hop = int(16000 * 0.05)
    n = (len(s16k) // hop) * hop
    if n == 0:
        return []
    rms = np.sqrt(np.mean((s16k[:n].reshape(-1, hop).astype(np.float32) / 32768.0) ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms)
    sil = db < -40.0
    gaps = []
    in_s = False
    st = 0
    for i, flag in enumerate(sil):
        if flag and not in_s:
            in_s = True
            st = i
        elif not flag and in_s:
            in_s = False
            dur = (i - st) * 0.05
            if dur >= min_gap_sec:
                gaps.append((round(st * 0.05, 2), round(i * 0.05, 2), round(dur, 2)))
    if in_s:
        dur = (len(sil) - st) * 0.05
        if dur >= min_gap_sec:
            gaps.append((round(st * 0.05, 2), round(len(sil) * 0.05, 2), round(dur, 2)))
    return gaps


def process_one(task):
    key, path = task
    s16k, dur = decode_16k(path)
    gaps = find_gaps(s16k, 0.75)
    audio_f32 = s16k.astype(np.float32) / 32768.0
    model = get_model()
    segs_iter, _ = model.transcribe(
        audio_f32,
        language="zh",
        beam_size=1,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400},
    )
    segs = []
    for seg in segs_iter:
        txt = (seg.text or "").strip()
        if not txt:
            continue
        segs.append({
            "start": round(float(seg.start), 2),
            "end": round(float(seg.end), 2),
            "text": txt,
            "pinyin": to_pinyin(txt),
        })
    print(f"[AUDIO] {key}: {dur:.1f}s, {len(segs)} segs, {len(gaps)} gaps", flush=True)
    return key, {"duration": dur, "segments": segs, "gaps": gaps}


def main():
    os.makedirs(os.path.dirname(OUT_CACHE), exist_ok=True)
    tasks = []
    for lnum in range(8, 16):
        p = os.path.join(SBT_DIR, f"第{lnum:02d}课", "语音.mp3")
        if os.path.exists(p):
            tasks.append((f"l{lnum:02d}_yuyin", p))
    mock_p = os.path.join(SBT_DIR, "模拟测试——HSK(一级）模拟试卷 听力.mp3")
    if os.path.exists(mock_p):
        tasks.append(("mock_listening", mock_p))

    out = {}
    # Sequential on CPU model instance reuses weights without multiplying RAM
    for t in tasks:
        k, v = process_one(t)
        out[k] = v

    with open(OUT_CACHE, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(f"Wrote {OUT_CACHE} ({len(out)} tracks)")


if __name__ == "__main__":
    main()
