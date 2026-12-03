import asyncio
import hashlib
import json
import math
import random
import subprocess
import sys
from pathlib import Path

import edge_tts

STUDIO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_JSON = STUDIO_ROOT / "src" / "data" / "video-scripts.json"
AUDIO_CACHE_DIR = STUDIO_ROOT / ".cache" / "audio"
MANIFEST_OUT = STUDIO_ROOT / "src" / "data" / "audio-manifest.json"

FPS = 30
PRE_PAD_FRAMES = 12   # 0.40s smooth entrance before speaking
GAP_FRAMES = 10       # 0.33s natural breath between segments
POST_PAD_FRAMES = 18  # 0.60s hold before scene transition
MAX_RETRIES = 20
CONCURRENCY = 5

VOICE_PROFILES = {
    "narrator":        {"voice": "vi-VN-HoaiMyNeural",  "rate": "+4%", "pitch": "+0Hz"},
    "advisor":         {"voice": "vi-VN-HoaiMyNeural",  "rate": "+5%", "pitch": "+2Hz"},
    "advisor_male":    {"voice": "vi-VN-NamMinhNeural", "rate": "+5%", "pitch": "+1Hz"},
    "bot":             {"voice": "vi-VN-HoaiMyNeural",  "rate": "+8%", "pitch": "-1Hz"},
    "customer":        {"voice": "vi-VN-NamMinhNeural", "rate": "+4%", "pitch": "+0Hz"},
    "customer_female": {"voice": "vi-VN-HoaiMyNeural",  "rate": "+3%", "pitch": "+2Hz"},
}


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


def normalize_audio(raw_mp3: Path, final_mp3: Path) -> None:
    final_mp3.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-v", "error",
        "-i", str(raw_mp3),
        "-af", "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar", "44100",
        "-ac", "2",
        "-b:a", "192k",
        str(final_mp3),
    ]
    subprocess.check_call(cmd)


async def synthesize_segment(
    sem: asyncio.Semaphore,
    label: str,
    spoken: str,
    voice_key: str,
    out_mp3: Path,
) -> int:
    profile = VOICE_PROFILES.get(voice_key, VOICE_PROFILES["narrator"])
    sig = hashlib.sha256(
        f"{profile['voice']}|{profile['rate']}|{profile['pitch']}|{spoken}".encode("utf-8")
    ).hexdigest()[:16]

    AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cached_final = AUDIO_CACHE_DIR / f"{sig}.mp3"

    if not cached_final.exists() or cached_final.stat().st_size < 1000:
        async with sem:
            if not cached_final.exists() or cached_final.stat().st_size < 1000:
                raw_mp3 = AUDIO_CACHE_DIR / f"{sig}.raw.mp3"
                last_err: Exception | None = None
                for attempt in range(1, MAX_RETRIES + 1):
                    try:
                        comm = edge_tts.Communicate(
                            text=spoken,
                            voice=profile["voice"],
                            rate=profile["rate"],
                            pitch=profile["pitch"],
                        )
                        await comm.save(str(raw_mp3))
                        if raw_mp3.exists() and raw_mp3.stat().st_size > 1000:
                            last_err = None
                            break
                    except Exception as exc:
                        last_err = exc
                    delay = min(2.0, 0.25 + attempt * 0.12) + random.uniform(0.05, 0.35)
                    await asyncio.sleep(delay)

                if last_err is not None or not raw_mp3.exists() or raw_mp3.stat().st_size <= 1000:
                    raise RuntimeError(
                        f"Edge-TTS failed for {label} after {MAX_RETRIES} tries: {last_err}"
                    )

                normalize_audio(raw_mp3, cached_final)
                try:
                    raw_mp3.unlink(missing_ok=True)
                except OSError:
                    pass
                print(f"  [TTS OK] {label} ({profile['voice']})", flush=True)
    else:
        print(f"  [CACHE]  {label}", flush=True)

    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    out_mp3.write_bytes(cached_final.read_bytes())
    return probe_duration_ms(out_mp3)


async def run_all() -> None:
    data = json.loads(SCRIPTS_JSON.read_text(encoding="utf-8"))
    sem = asyncio.Semaphore(CONCURRENCY)

    # First synthesize all unique segments concurrently
    jobs = []
    for video in data["videos"]:
        vid_id = video["id"]
        for scene in video["scenes"]:
            scene_id = scene["id"]
            for idx, seg in enumerate(scene["segments"]):
                rel_path = f"audio/{vid_id}/{scene_id}__seg{idx}.mp3"
                abs_path = STUDIO_ROOT / "public" / rel_path
                label = f"{vid_id}/{scene_id}#s{idx}"
                jobs.append((
                    vid_id,
                    scene_id,
                    idx,
                    rel_path,
                    seg,
                    asyncio.create_task(
                        synthesize_segment(sem, label, seg["spoken"], seg.get("voice", "narrator"), abs_path)
                    ),
                ))

    print(f"[Audio] Bắt đầu tổng hợp {len(jobs)} đoạn thoại tiếng Việt (Edge-TTS Neural + FFmpeg loudnorm)...", flush=True)
    durations: dict[tuple[str, str, int], int] = {}
    for vid_id, scene_id, idx, _, _, task in jobs:
        durations[(vid_id, scene_id, idx)] = await task

    # Assemble deterministic frame-accurate timeline manifest
    manifest = {"fps": FPS, "videos": {}}
    for video in data["videos"]:
        vid_id = video["id"]
        scene_entries = []
        video_cursor_frame = 0

        for scene in video["scenes"]:
            scene_id = scene["id"]
            seg_entries = []
            seg_cursor = PRE_PAD_FRAMES

            for idx, seg in enumerate(scene["segments"]):
                rel_path = f"audio/{vid_id}/{scene_id}__seg{idx}.mp3"
                dur_ms = durations[(vid_id, scene_id, idx)]
                dur_frames = max(15, int(math.ceil((dur_ms / 1000.0) * FPS)))

                seg_entries.append({
                    "index": idx,
                    "voice": seg.get("voice", "narrator"),
                    "file": rel_path,
                    "durationMs": dur_ms,
                    "startFrame": seg_cursor,
                    "durationFrames": dur_frames,
                    "subtitle": seg["subtitle"],
                    "turnIndex": seg.get("turnIndex"),
                    "focusStep": seg.get("focusStep"),
                })
                seg_cursor += dur_frames + GAP_FRAMES

            scene_duration = seg_cursor - GAP_FRAMES + POST_PAD_FRAMES
            scene_entries.append({
                "id": scene_id,
                "startFrame": video_cursor_frame,
                "durationFrames": scene_duration,
                "segments": seg_entries,
            })
            video_cursor_frame += scene_duration

        manifest["videos"][vid_id] = {
            "id": vid_id,
            "compositionId": video["compositionId"],
            "outputFile": video["outputFile"],
            "totalFrames": video_cursor_frame,
            "totalSeconds": round(video_cursor_frame / FPS, 2),
            "scenes": scene_entries,
        }
        print(
            f"[Audio] Hoàn tất '{vid_id}' -> {video['outputFile']}: "
            f"{video_cursor_frame} frames ({video_cursor_frame / FPS:.1f}s)",
            flush=True,
        )

    MANIFEST_OUT.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[Audio] Đã xuất manifest: {MANIFEST_OUT}", flush=True)


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(run_all())
