import asyncio
import hashlib
import json
import math
import random
import subprocess
from pathlib import Path

import edge_tts

STUDIO_ROOT = Path(__file__).resolve().parent.parent
PROMO_SCRIPTS = STUDIO_ROOT / "src" / "data" / "promo-scripts-en.json"
AUDIO_CACHE_DIR = STUDIO_ROOT / ".cache" / "promo-audio-en"
OUT_DIR = STUDIO_ROOT / "public" / "audio" / "promo-en"
PROMO_AUDIO_DIR = STUDIO_ROOT / "public" / "audio" / "promo"
MANIFEST_OUT = STUDIO_ROOT / "src" / "data" / "promo-audio-en-manifest.json"

FPS = 30
PRE_PAD_FRAMES = 9
POST_PAD_FRAMES = 12
VOICE = "en-US-AvaNeural"
RATE = "+2%"
PITCH = "+0Hz"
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


def ensure_sfx_assets() -> dict[str, str]:
    needed = ["bgm_cheerful.mp3", "sfx_pop.mp3", "sfx_sparkle.mp3"]
    if not all((PROMO_AUDIO_DIR / name).exists() for name in needed):
        from generate_promo_audio import synthesize_cheerful_bgm_and_sfx
        return synthesize_cheerful_bgm_and_sfx()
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
                await asyncio.wait_for(comm.save(str(raw_mp3)), timeout=25.0)
                if raw_mp3.exists() and raw_mp3.stat().st_size > 1000:
                    last_err = None
                    break
            except Exception as exc:
                last_err = exc
                print(f"  [TTS RETRY {attempt}/{MAX_RETRIES}] {scene_id}: {exc}", flush=True)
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
    return f"audio/promo-en/{scene_id}.mp3", probe_duration_ms(out_mp3)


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
    sfx_assets = ensure_sfx_assets()

    desktop_list = list(data["scenes"]) + list(data.get("desktopTail", []))
    mobile_list = list(data["scenes"]) + list(data.get("mobileTail", []))

    print(f"[PromoAudioEN] Synthesizing EN Desktop ({len(desktop_list)} scenes) & Mobile ({len(mobile_list)} scenes)...")
    desktop_tl = await build_timeline(desktop_list)
    mobile_tl = await build_timeline(mobile_list)

    manifest = {
        "fps": FPS,
        "lang": "en",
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
        f"[PromoAudioEN] Done! Desktop={desktop_tl['totalSeconds']}s ({desktop_tl['totalFrames']}f) | Mobile={mobile_tl['totalSeconds']}s ({mobile_tl['totalFrames']}f)"
    )


if __name__ == "__main__":
    asyncio.run(main())
