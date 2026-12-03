import asyncio
import hashlib
import json
import math
import random
import struct
import subprocess
import wave
from pathlib import Path

import edge_tts

STUDIO_ROOT = Path(__file__).resolve().parent.parent
PROMO_SCRIPTS = STUDIO_ROOT / "src" / "data" / "promo-scripts.json"
AUDIO_CACHE_DIR = STUDIO_ROOT / ".cache" / "promo-audio"
OUT_DIR = STUDIO_ROOT / "public" / "audio" / "promo"
MANIFEST_OUT = STUDIO_ROOT / "src" / "data" / "promo-audio-manifest.json"

FPS = 30
PRE_PAD_FRAMES = 9     # 0.30s crisp intro pop
POST_PAD_FRAMES = 12   # 0.40s settle before scene switch
VOICE = "vi-VN-HoaiMyNeural"
RATE = "+4%"
PITCH = "+1Hz"
MAX_RETRIES = 20


def probe_duration_ms(audio_path: Path) -> int:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return max(300, int(round(float(out) * 1000)))


def normalize_voice_mp3(raw_mp3: Path, final_mp3: Path) -> None:
    final_mp3.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y", "-v", "error",
        "-i", str(raw_mp3),
        "-af", "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar", "44100",
        "-ac", "2",
        "-b:a", "192k",
        str(final_mp3),
    ]
    subprocess.check_call(cmd)


def write_wav_stereo(path: Path, sample_rate: int, samples_lr: list[tuple[float, float]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for l_val, r_val in samples_lr:
            li = max(-32767, min(32767, int(l_val * 32767.0)))
            ri = max(-32767, min(32767, int(r_val * 32767.0)))
            frames.extend(struct.pack("<hh", li, ri))
        wf.writeframes(bytes(frames))


def synthesize_cheerful_bgm_and_sfx() -> dict[str, str]:
    """Generate clean, warm major-key marimba loop + soft UI SFX without external copyright assets."""
    sr = 44100
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Cheerful Marimba / Kalimba Loop (16 seconds seamless bar loop at 112 BPM)
    bpm = 112.0
    beat_sec = 60.0 / bpm
    step_sec = beat_sec / 2.0  # 8th-note steps (~0.267857s)
    num_steps = 64  # 8 bars of 4/4 eighth notes (~17.14s seamless loop)
    total_sec = num_steps * step_sec
    total_samples = int(round(total_sec * sr))
    buf_l = [0.0] * total_samples
    buf_r = [0.0] * total_samples

    # C major bright pentatonic progression: C - G - Am - F (frequencies in Hz)
    # Using pure note Hz
    NOTE = {
        "C3": 130.81, "F3": 174.61, "G3": 196.00, "A3": 220.00,
        "C4": 261.63, "D4": 293.66, "E4": 329.63, "G4": 392.00, "A4": 440.00,
        "C5": 523.25, "D5": 587.33, "E5": 659.25, "G5": 783.99, "A5": 880.00,
    }
    chords = [
        ("C3", ["C4", "E4", "G4", "C5", "E5", "G4", "C5", "D5"]),
        ("G3", ["G4", "D5", "G5", "D5", "G4", "D5", "E5", "D5"]),
        ("A3", ["A4", "E5", "A5", "E5", "C5", "E5", "G5", "E5"]),
        ("F3", ["F3", "C4", "A4", "C5", "D5", "C5", "A4", "G4"]),
    ]

    def add_marimba(start_s: float, freq: float, amp: float, pan: float = 0.0, decay: float = 5.8) -> None:
        i0 = int(start_s * sr)
        dur_i = int(0.95 * sr)
        gain_l = amp * math.sqrt(0.5 * (1.0 - pan))
        gain_r = amp * math.sqrt(0.5 * (1.0 + pan))
        for k in range(dur_i):
            idx = (i0 + k) % total_samples
            t = k / sr
            env = (1.0 - math.exp(-t * 240.0)) * math.exp(-t * decay)
            # Warm wooden bar timbre: fundamental + soft 4x harmonic + subtle 2x
            sig = (
                0.78 * math.sin(2 * math.pi * freq * t)
                + 0.16 * math.sin(2 * math.pi * freq * 2.0 * t) * math.exp(-t * 9.0)
                + 0.06 * math.sin(2 * math.pi * freq * 3.98 * t) * math.exp(-t * 22.0)
            )
            sample = sig * env
            buf_l[idx] += sample * gain_l
            buf_r[idx] += sample * gain_r

    def add_soft_pad_bass(start_s: float, freq: float, amp: float) -> None:
        i0 = int(start_s * sr)
        dur_i = int(beat_sec * 3.8 * sr)
        for k in range(dur_i):
            idx = (i0 + k) % total_samples
            t = k / sr
            env = (1.0 - math.exp(-t * 35.0)) * math.exp(-t * 1.45)
            sig = 0.85 * math.sin(2 * math.pi * freq * t) + 0.15 * math.sin(2 * math.pi * freq * 2.0 * t)
            buf_l[idx] += sig * env * amp * 0.72
            buf_r[idx] += sig * env * amp * 0.72

    def add_shaker_tick(start_s: float, amp: float, accent: bool = False) -> None:
        i0 = int(start_s * sr)
        dur_i = int(0.055 * sr)
        f_base = 175.0 if accent else 2400.0
        for k in range(dur_i):
            idx = (i0 + k) % total_samples
            t = k / sr
            if accent:
                f = f_base * math.exp(-t * 22.0) + 55.0
                env = math.exp(-t * 28.0)
                v = math.sin(2 * math.pi * f * t) * env * amp
            else:
                env = math.exp(-t * 75.0)
                # deterministic crisp high metallic chime pulse
                v = (
                    0.5 * math.sin(2 * math.pi * f_base * t)
                    + 0.5 * math.sin(2 * math.pi * (f_base * 1.41) * t)
                ) * env * amp * 0.35
            buf_l[idx] += v
            buf_r[idx] += v

    for bar_idx in range(8):
        bass_name, arp = chords[bar_idx % 4]
        bar_start = bar_idx * 8 * step_sec
        add_soft_pad_bass(bar_start, NOTE[bass_name], 0.24)
        for step_idx in range(8):
            t_s = bar_start + step_idx * step_sec
            note_name = arp[step_idx]
            pan = -0.18 if step_idx % 2 == 0 else 0.18
            vel = 0.22 if step_idx % 2 == 0 else 0.16
            add_marimba(t_s, NOTE[note_name], vel, pan=pan, decay=5.5 if step_idx % 2 == 0 else 7.2)
            if step_idx in (0, 4):
                add_shaker_tick(t_s, 0.18, accent=True)
            elif step_idx in (2, 6):
                add_shaker_tick(t_s, 0.09, accent=False)

    bgm_wav = AUDIO_CACHE_DIR / "bgm_cheerful.wav"
    bgm_mp3 = OUT_DIR / "bgm_cheerful.mp3"
    write_wav_stereo(bgm_wav, sr, list(zip(buf_l, buf_r)))
    subprocess.check_call([
        "ffmpeg", "-y", "-v", "error", "-i", str(bgm_wav),
        "-af", "loudnorm=I=-19:TP=-2.0:LRA=8",
        "-ar", "44100", "-ac", "2", "-b:a", "192k", str(bgm_mp3),
    ])

    # 2. UI Pop SFX (~0.18s cheerful bubble pop)
    pop_n = int(0.18 * sr)
    pop_samples = []
    for k in range(pop_n):
        t = k / sr
        f = 460.0 + 520.0 * math.exp(-t * 28.0)
        env = (1.0 - math.exp(-t * 300.0)) * math.exp(-t * 26.0)
        v = 0.42 * math.sin(2 * math.pi * f * t) * env
        pop_samples.append((v, v))
    pop_wav = AUDIO_CACHE_DIR / "sfx_pop.wav"
    pop_mp3 = OUT_DIR / "sfx_pop.mp3"
    write_wav_stereo(pop_wav, sr, pop_samples)
    subprocess.check_call([
        "ffmpeg", "-y", "-v", "error", "-i", str(pop_wav),
        "-ar", "44100", "-ac", "2", "-b:a", "128k", str(pop_mp3),
    ])

    # 3. UI Sparkle / Ding SFX (~0.45s bright C5->G5 chime)
    ding_n = int(0.45 * sr)
    ding_samples = []
    for k in range(ding_n):
        t = k / sr
        v = 0.0
        if t >= 0.0:
            env1 = (1.0 - math.exp(-t * 260.0)) * math.exp(-t * 9.5)
            v += 0.25 * math.sin(2 * math.pi * 659.25 * t) * env1
        if t >= 0.075:
            t2 = t - 0.075
            env2 = (1.0 - math.exp(-t2 * 260.0)) * math.exp(-t2 * 7.5)
            v += 0.28 * math.sin(2 * math.pi * 987.77 * t2) * env2
        ding_samples.append((v * 0.9, v * 1.0))
    ding_wav = AUDIO_CACHE_DIR / "sfx_sparkle.wav"
    ding_mp3 = OUT_DIR / "sfx_sparkle.mp3"
    write_wav_stereo(ding_wav, sr, ding_samples)
    subprocess.check_call([
        "ffmpeg", "-y", "-v", "error", "-i", str(ding_wav),
        "-ar", "44100", "-ac", "2", "-b:a", "128k", str(ding_mp3),
    ])

    return {
        "bgm": "audio/promo/bgm_cheerful.mp3",
        "pop": "audio/promo/sfx_pop.mp3",
        "sparkle": "audio/promo/sfx_sparkle.mp3",
    }


async def synth_scene(scene: dict) -> tuple[str, int]:
    scene_id = scene["id"]
    spoken = scene["spoken"]
    sig = hashlib.sha256(f"{VOICE}|{RATE}|{PITCH}|{spoken}".encode("utf-8")).hexdigest()[:16]
    AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cached = AUDIO_CACHE_DIR / f"{sig}.mp3"
    out_mp3 = OUT_DIR / f"{scene_id}.mp3"

    if not cached.exists() or cached.stat().st_size < 1000:
        raw_mp3 = AUDIO_CACHE_DIR / f"{sig}.raw.mp3"
        last_err = None
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                comm = edge_tts.Communicate(text=spoken, voice=VOICE, rate=RATE, pitch=PITCH)
                await comm.save(str(raw_mp3))
                if raw_mp3.exists() and raw_mp3.stat().st_size > 1000:
                    last_err = None
                    break
            except Exception as exc:
                last_err = exc
            await asyncio.sleep(min(2.0, 0.25 + attempt * 0.12) + random.uniform(0.05, 0.3))
        if last_err is not None or not raw_mp3.exists():
            raise RuntimeError(f"Edge-TTS failed for {scene_id}: {last_err}")
        normalize_voice_mp3(raw_mp3, cached)
        raw_mp3.unlink(missing_ok=True)
        print(f"  [TTS OK] {scene_id}", flush=True)
    else:
        print(f"  [CACHE]  {scene_id}", flush=True)

    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    out_mp3.write_bytes(cached.read_bytes())
    return f"audio/promo/{scene_id}.mp3", probe_duration_ms(out_mp3)


async def build_timeline(scene_list: list[dict]) -> dict:
    scenes_manifest = []
    cursor = 0
    for idx, scene in enumerate(scene_list):
        rel_audio, dur_ms = await synth_scene(scene)
        dur_frames = max(15, math.ceil((dur_ms / 1000.0) * FPS))
        extra_post = 20 if idx == len(scene_list) - 1 else 0
        scene_frames = PRE_PAD_FRAMES + dur_frames + POST_PAD_FRAMES + extra_post
        scenes_manifest.append({
            "id": scene["id"],
            "audioFile": rel_audio,
            "audioDurationMs": dur_ms,
            "audioStartOffsetFrames": PRE_PAD_FRAMES,
            "audioDurationFrames": dur_frames,
            "fromFrame": cursor,
            "durationFrames": scene_frames,
        })
        cursor += scene_frames
    return {
        "totalFrames": cursor,
        "totalSeconds": round(cursor / FPS, 2),
        "scenes": scenes_manifest,
    }


async def main() -> None:
    data = json.loads(PROMO_SCRIPTS.read_text(encoding="utf-8"))
    print("[PromoAudio] Tạo nhạc nền vui tươi + hiệu ứng SFX sạch bản quyền...")
    sfx_assets = synthesize_cheerful_bgm_and_sfx()

    desktop_list = list(data["scenes"]) + list(data.get("desktopTail", []))
    mobile_list = list(data["scenes"]) + list(data.get("mobileTail", []))

    print(f"[PromoAudio] Tổng hợp bản Máy tính ({len(desktop_list)} cảnh) & Điện thoại ({len(mobile_list)} cảnh)...")
    desktop_tl = await build_timeline(desktop_list)
    mobile_tl = await build_timeline(mobile_list)

    manifest = {
        "fps": FPS,
        "totalFrames": desktop_tl["totalFrames"],
        "totalSeconds": desktop_tl["totalSeconds"],
        "sfx": sfx_assets,
        "scenes": desktop_tl["scenes"],
        "variants": {
            "desktop": desktop_tl,
            "mobile": mobile_tl,
        },
    }
    MANIFEST_OUT.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"[PromoAudio] Hoàn tất! Desktop={desktop_tl['totalSeconds']}s ({desktop_tl['totalFrames']}f) | Mobile={mobile_tl['totalSeconds']}s ({mobile_tl['totalFrames']}f)"
    )


if __name__ == "__main__":
    asyncio.run(main())
