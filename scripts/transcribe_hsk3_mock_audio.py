#!/usr/bin/env python3
"""
Transcribe HSK 3 Mock Test audio (hsk3-sbt-mock.mp3) using Whisper + silence gap boundaries,
producing scratch/hsk3_mock_audio_cache.json with clean Zh, Pinyin, and exact audio slices
for all 30 listening questions (Q1-Q30) and examples (Ex1-Ex3).
"""
from __future__ import annotations

import json
import os
import re
import av
import numpy as np
from faster_whisper import WhisperModel
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
MP3_PATH = os.path.join(ROOT, "assets", "hsk3", "audio", "sbt", "hsk3-sbt-mock.mp3")
OUT_CACHE = (
    r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2"
    r"\scratch\hsk3_mock_audio_cache.json"
)


def to_pinyin(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def decode_16k(mp3_path: str):
    container = av.open(mp3_path)
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks = []
    for frame in container.decode(audio=0):
        for r in resampler.resample(frame):
            chunks.append(r.to_ndarray().reshape(-1))
    container.close()
    s16k = np.concatenate(chunks)
    return s16k, round(len(s16k) / 16000.0, 2)


def find_gaps(s16k: np.ndarray, db_thresh: float = -38.0, min_gap_sec: float = 0.85):
    hop = int(16000 * 0.05)
    n = (len(s16k) // hop) * hop
    rms = np.sqrt(
        np.mean((s16k[:n].reshape(-1, hop).astype(np.float32) / 32768.0) ** 2, axis=1)
        + 1e-12
    )
    db = 20.0 * np.log10(rms)
    sil = db < db_thresh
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


def main():
    os.makedirs(os.path.dirname(OUT_CACHE), exist_ok=True)
    s16k, dur = decode_16k(MP3_PATH)
    gaps_short = find_gaps(s16k, db_thresh=-38.0, min_gap_sec=0.85)
    gaps_long = find_gaps(s16k, db_thresh=-38.0, min_gap_sec=4.5)
    audio_f32 = s16k.astype(np.float32) / 32768.0
    model = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=4)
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
        segs.append(
            {
                "start": round(float(seg.start), 2),
                "end": round(float(seg.end), 2),
                "text": txt,
                "pinyin": to_pinyin(txt),
            }
        )

    # Split non-silent speech intervals separated by long pause gaps (>= 4.5s)
    blocks = []
    cur_t = 0.0
    for g0, g1, gdur in gaps_long:
        if g0 - cur_t > 1.5:
            blk_segs = [s for s in segs if s["end"] > cur_t and s["start"] < g0]
            blocks.append(
                {
                    "startSec": round(cur_t, 2),
                    "endSec": round(g0, 2),
                    "gapAfterSec": gdur,
                    "segs": blk_segs,
                    "rawText": "".join(s["text"] for s in blk_segs),
                }
            )
        cur_t = g1
    if dur - cur_t > 1.5:
        blk_segs = [s for s in segs if s["end"] > cur_t and s["start"] < dur]
        blocks.append(
            {
                "startSec": round(cur_t, 2),
                "endSec": round(dur, 2),
                "gapAfterSec": 0.0,
                "segs": blk_segs,
                "rawText": "".join(s["text"] for s in blk_segs),
            }
        )

    out = {
        "filename": os.path.basename(MP3_PATH),
        "duration": dur,
        "segments": segs,
        "gaps_short": gaps_short,
        "gaps_long": gaps_long,
        "blocks": blocks,
    }
    with open(OUT_CACHE, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(
        f"[HSK3 MOCK AUDIO] duration={dur}s, segs={len(segs)}, "
        f"gaps_long={len(gaps_long)}, blocks={len(blocks)}"
    )
    for i, b in enumerate(blocks):
        print(f"  blk[{i:02d}] {b['startSec']:7.2f}-{b['endSec']:7.2f}s (gap={b['gapAfterSec']:4.1f}s): {b['rawText'][:75]}")


if __name__ == "__main__":
    main()
