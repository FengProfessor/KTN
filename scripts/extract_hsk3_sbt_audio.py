import concurrent.futures
import json
import os
import re
import av
import numpy as np
from faster_whisper import WhisperModel
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
SBT_AUDIO_DIR = os.path.join(ROOT, "assets", "hsk3", "audio", "sbt")
OUT_CACHE = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sbt_audio_cache.json"

_WORKER_MODEL = None


def get_model():
    global _WORKER_MODEL
    if _WORKER_MODEL is None:
        _WORKER_MODEL = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=3)
    return _WORKER_MODEL


def to_pinyin(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def find_long_gaps(s16k: np.ndarray, sr: int = 16000):
    dur = len(s16k) / float(sr)
    hop = int(sr * 0.05)
    trimmed = s16k[: (len(s16k) // hop) * hop].reshape(-1, hop).astype(np.float32) / 32768.0
    rms = np.sqrt(np.mean(trimmed ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms)
    sil = db < -38.0
    gaps = []
    ins, st = False, 0
    for i, v in enumerate(sil):
        if v and not ins:
            ins, st = True, i
        elif not v and ins:
            ins = False
            g_dur = (i - st) * 0.05
            if g_dur >= 4.8 and st * 0.05 > 35.0 and i * 0.05 < dur - 1.0:
                gaps.append((round(st * 0.05, 2), round(i * 0.05, 2)))
    return gaps, round(dur, 2)


def transcribe_slice(s16k: np.ndarray, sr: int, t0: float, t1: float) -> str:
    a = max(0, int(t0 * sr))
    b = min(len(s16k), int(t1 * sr))
    if b <= a + sr * 0.2:
        return ""
    chunk = s16k[a:b].astype(np.float32) / 32768.0
    model = get_model()
    segs, _ = model.transcribe(
        chunk,
        language="zh",
        vad_filter=False,
        initial_prompt="以下是新HSK三级听力材料简体中文录音，请使用规范简体字记录对话和问题。",
    )
    txt = " ".join(s.text.strip() for s in segs if s.text.strip())
    return re.sub(r"\s+", " ", txt).strip()


def process_lesson(lesson_num: int):
    fp = os.path.join(SBT_AUDIO_DIR, f"hsk3-sbt-{lesson_num:02d}.mp3")
    with av.open(fp) as c:
        sr = 16000
        rs = av.AudioResampler(format="s16", layout="mono", rate=sr)
        chunks = [r.to_ndarray().ravel() for f in c.decode(audio=0) for r in rs.resample(f)]
        s16k = np.concatenate(chunks)
    gaps, dur = find_long_gaps(s16k, sr)
    assert len(gaps) == 14, f"L{lesson_num:02d}: expected 14 long gaps, got {len(gaps)}: {gaps}"

    # 14 studio gaps layout:
    # g0: Ex1 | g1..g3: Q1..Q3 | g4: Ex2 | g5..g7: Q4..Q6 | g8: Ex3 | g9..g10: Q7..Q8 | g11: Q9p1 | g12: Q10p1 | g13: Q9p2 -> end: Q10p2
    ex1_s, ex1_e = round(max(45.0, gaps[0][0] - 20.0), 2), round(gaps[0][0] + 0.3, 2)
    ex2_s, ex2_e = round(gaps[3][1] + 13.0, 2), round(gaps[4][0] + 0.3, 2)
    ex3_s, ex3_e = round(gaps[7][1] + 11.0, 2), round(gaps[8][0] + 0.3, 2)

    slices = {
        "p1StartSec": round(max(32.0, gaps[0][0] - 32.0), 2),
        "p2StartSec": round(gaps[3][1] + 0.2, 2),
        "p3StartSec": round(gaps[7][1] + 0.2, 2),
        "ex1": {"startSec": ex1_s, "endSec": ex1_e, "textZh": transcribe_slice(s16k, sr, ex1_s + 2.0, ex1_e)},
        "ex2": {"startSec": ex2_s, "endSec": ex2_e, "textZh": transcribe_slice(s16k, sr, ex2_s, ex2_e)},
        "ex3": {"startSec": ex3_s, "endSec": ex3_e, "textZh": transcribe_slice(s16k, sr, ex3_s, ex3_e)},
        "questions": {},
        "durationSec": dur,
    }

    q_ranges = [
        (1, gaps[0][1] + 0.2, gaps[1][0] + 0.4),
        (2, gaps[1][1] + 0.2, gaps[2][0] + 0.4),
        (3, gaps[2][1] + 0.2, gaps[3][0] + 0.4),
        (4, gaps[4][1] + 0.2, gaps[5][0] + 0.4),
        (5, gaps[5][1] + 0.2, gaps[6][0] + 0.4),
        (6, gaps[6][1] + 0.2, gaps[7][0] + 0.4),
        (7, gaps[8][1] + 0.2, gaps[9][0] + 0.4),
        (8, gaps[9][1] + 0.2, gaps[10][0] + 0.4),
        (9, gaps[10][1] + 0.2, gaps[11][0] + 0.4),
        (10, gaps[11][1] + 0.2, dur),
    ]
    for qn, a, b in q_ranges:
        t_start = round(a, 2)
        t_end = round(b, 2)
        # For Q10 transcribe Pass 2 (contains passage + Q10) trimmed nicely after gap[12]
        tr_start = gaps[12][1] + 0.2 if qn == 10 else t_start
        tr_end = min(t_end, tr_start + 55.0)
        zh = transcribe_slice(s16k, sr, tr_start, tr_end)
        py = to_pinyin(zh)
        slices["questions"][str(qn)] = {
            "startSec": t_start,
            "endSec": t_end,
            "transcriptZh": zh,
            "transcriptPinyin": py,
        }
    return lesson_num, slices


def main():
    results = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=4) as ex:
        for lnum, data in ex.map(process_lesson, range(2, 19)):
            results[str(lnum)] = data
            print(
                f"[SBT Audio L{lnum:02d}] dur={data['durationSec']}s "
                f"q1=({data['questions']['1']['startSec']}..{data['questions']['1']['endSec']}) "
                f"zh1={data['questions']['1']['transcriptZh'][:32]}"
            )
    os.makedirs(os.path.dirname(OUT_CACHE), exist_ok=True)
    with open(OUT_CACHE, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"Saved {OUT_CACHE} for {len(results)} lessons.")


if __name__ == "__main__":
    main()
