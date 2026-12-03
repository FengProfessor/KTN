"""Level 1 OSS TTS & 25fps Lip-Sync Amplitude Envelope Engine."""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

from .config import settings
from .models import TtsMode, TtsResult

HANZI_RE = re.compile(r"[\u4e00-\u9fff]")


class TtsEngine:
    """
    OSS TTS cascade with SHA-256 disk caching and 25fps normalized RMS envelope:
    - mode == 'edge': edge-tts (vi-VN-HoaiMyNeural / zh-CN-XiaoxiaoNeural) -> offline fallback
    - mode == 'offline': kokoro-onnx (if weights exist) -> pyttsx3 SAPI5 -> numpy/soundfile cadence WAV
    """

    def __init__(self, cache_dir: Path | None = None) -> None:
        self.cache_dir = cache_dir or settings.tts_cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._sapi_lock = asyncio.Lock()
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ktn-tts")
        self._kokoro_instance: Any = None
        self._pyttsx3_checked: bool | None = None

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)

    def _has_kokoro_weights(self) -> bool:
        return (
            Path(settings.kokoro_model_path).is_file()
            and Path(settings.kokoro_voices_path).is_file()
        )

    def _is_pyttsx3_available(self) -> bool:
        if self._pyttsx3_checked is not None:
            return self._pyttsx3_checked
        try:
            import pyttsx3  # noqa: F401

            self._pyttsx3_checked = True
        except Exception:
            self._pyttsx3_checked = False
        return self._pyttsx3_checked

    def detect_active_engine(self, tts_mode: TtsMode = "offline") -> str:
        if tts_mode == "edge":
            return "edge-tts"
        if self._has_kokoro_weights():
            return "kokoro-onnx"
        if self._is_pyttsx3_available():
            return "pyttsx3"
        return "synthetic_fallback"

    @staticmethod
    def _pick_edge_voice(text: str) -> str:
        hanzi_count = len(HANZI_RE.findall(text))
        non_space = max(1, len(re.sub(r"\s+", "", text)))
        if (hanzi_count / non_space) > 0.45:
            return "zh-CN-XiaoxiaoNeural"
        return "vi-VN-HoaiMyNeural"

    @staticmethod
    def compute_envelope_from_samples(samples: np.ndarray, sample_rate: int) -> list[float]:
        if samples.ndim > 1:
            samples = np.mean(samples, axis=1)
        if len(samples) == 0:
            return [0.0]
        win = max(1, sample_rate // 25)  # 25fps lip-sync frames
        rms_values: list[float] = []
        for start in range(0, len(samples), win):
            chunk = samples[start : start + win]
            if len(chunk) == 0:
                continue
            rms = float(np.sqrt(np.mean(np.square(chunk, dtype=np.float64))))
            rms_values.append(rms)
        if not rms_values:
            return [0.0]
        peak = max(max(rms_values), 1e-5)
        normalized = [round(min(1.0, max(0.0, val / peak)), 3) for val in rms_values]
        return normalized

    @classmethod
    def compute_envelope(cls, audio_path: Path) -> list[float]:
        suffix = audio_path.suffix.lower()
        if suffix == ".wav":
            samples, sr = sf.read(str(audio_path), dtype="float32")
            return cls.compute_envelope_from_samples(np.asarray(samples), int(sr))

        # For .mp3, try soundfile first, else decode via ffmpeg pipe to 16kHz mono s16le
        try:
            samples, sr = sf.read(str(audio_path), dtype="float32")
            return cls.compute_envelope_from_samples(np.asarray(samples), int(sr))
        except Exception:
            pass

        try:
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-i",
                    str(audio_path),
                    "-f",
                    "s16le",
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "pipe:1",
                ],
                capture_output=True,
                check=True,
                timeout=8,
            )
            pcm = np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0
            return cls.compute_envelope_from_samples(pcm, 16000)
        except Exception:
            return [0.15, 0.55, 0.85, 0.65, 0.35, 0.1]

    @staticmethod
    def _synthesize_synthetic_wav(text: str, out_path: Path) -> None:
        sample_rate = 16000
        word_count = max(2, len(text.split()))
        duration_sec = min(4.0, max(0.8, word_count * 0.14))
        total_samples = int(sample_rate * duration_sec)
        t = np.linspace(0.0, duration_sec, total_samples, endpoint=False)

        # Natural speech-like syllable cadence modulation (~4.5 syllables/sec)
        cadence = np.abs(np.sin(2.0 * np.pi * 2.25 * t)) ** 0.75
        fade = np.minimum(1.0, np.minimum(t / 0.05, (duration_sec - t) / 0.08))
        fade = np.clip(fade, 0.0, 1.0)
        carrier = 0.55 * np.sin(2.0 * np.pi * 210.0 * t) + 0.25 * np.sin(
            2.0 * np.pi * 420.0 * t
        )
        wave = (0.28 * cadence * fade * carrier).astype(np.float32)
        sf.write(str(out_path), wave, sample_rate, subtype="PCM_16")

    @staticmethod
    def _run_pyttsx3_sync(text: str, out_path: str) -> None:
        pythoncom = None
        try:
            import pythoncom as _pythoncom

            pythoncom = _pythoncom
            pythoncom.CoInitialize()
        except Exception:
            pythoncom = None

        try:
            import pyttsx3

            engine = pyttsx3.init()
            try:
                engine.setProperty("rate", 175)
                engine.save_to_file(text, out_path)
                engine.runAndWait()
            finally:
                try:
                    engine.stop()
                except Exception:
                    pass
        finally:
            if pythoncom is not None:
                try:
                    pythoncom.CoUninitialize()
                except Exception:
                    pass

    def _run_kokoro_sync(self, text: str, out_path: Path) -> None:
        from kokoro_onnx import Kokoro

        if self._kokoro_instance is None:
            self._kokoro_instance = Kokoro(
                settings.kokoro_model_path, settings.kokoro_voices_path
            )
        lang = "cmn" if len(HANZI_RE.findall(text)) > 0 else "en-us"
        voice = "zf_xiaobei" if lang == "cmn" else "af_heart"
        samples, sample_rate = self._kokoro_instance.create(
            text, voice=voice, speed=1.0, lang=lang
        )
        sf.write(str(out_path), np.asarray(samples, dtype=np.float32), int(sample_rate))

    async def _synthesize_edge(self, text: str, mp3_path: Path) -> str | None:
        try:
            import edge_tts

            voice = self._pick_edge_voice(text)
            communicate = edge_tts.Communicate(text, voice)
            await asyncio.wait_for(
                communicate.save(str(mp3_path)),
                timeout=settings.edge_tts_timeout_sec,
            )
            if mp3_path.is_file() and mp3_path.stat().st_size > 200:
                return "edge-tts"
        except Exception:
            if mp3_path.exists():
                try:
                    mp3_path.unlink()
                except OSError:
                    pass
        return None

    async def _synthesize_offline(self, text: str, wav_path: Path) -> str:
        loop = asyncio.get_running_loop()

        # Tier 1: kokoro-onnx if local weights exist
        if self._has_kokoro_weights():
            try:
                async with self._sapi_lock:
                    await loop.run_in_executor(
                        self._executor, self._run_kokoro_sync, text, wav_path
                    )
                if wav_path.is_file() and wav_path.stat().st_size > 200:
                    return "kokoro-onnx"
            except Exception:
                pass

        # Tier 2: pyttsx3 SAPI5 (Windows) serialized via Lock + single-worker executor
        if self._is_pyttsx3_available():
            try:
                async with self._sapi_lock:
                    await loop.run_in_executor(
                        self._executor, self._run_pyttsx3_sync, text, str(wav_path)
                    )
                if wav_path.is_file() and wav_path.stat().st_size > 200:
                    return "pyttsx3"
            except Exception:
                pass

        # Tier 3: Pure numpy + soundfile cadence WAV fallback
        self._synthesize_synthetic_wav(text, wav_path)
        return "synthetic_fallback"

    def _read_cached(self, sig: str) -> TtsResult | None:
        meta_path = self.cache_dir / f"{sig}.json"
        if not meta_path.is_file():
            return None
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            filename = meta.get("filename", "")
            audio_path = self.cache_dir / filename
            if (
                filename
                and audio_path.is_file()
                and audio_path.stat().st_size > 200
                and isinstance(meta.get("envelope"), list)
            ):
                return TtsResult(
                    filename=filename,
                    audio_url=f"/api/tts/audio/{filename}",
                    tts_engine=meta.get("tts_engine", "cached"),
                    envelope=[float(x) for x in meta["envelope"]],
                    cached=True,
                )
        except Exception:
            return None
        return None

    def _write_cache_meta(
        self, sig: str, filename: str, tts_engine: str, envelope: list[float]
    ) -> None:
        meta_path = self.cache_dir / f"{sig}.json"
        meta_path.write_text(
            json.dumps(
                {
                    "filename": filename,
                    "tts_engine": tts_engine,
                    "envelope": envelope,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    async def synthesize(self, text: str, tts_mode: TtsMode = "offline") -> TtsResult:
        clean_text = (text or "").strip() or "Xin chào quý phụ huynh."
        voice_tag = self._pick_edge_voice(clean_text) if tts_mode == "edge" else "offline"
        sig = hashlib.sha256(
            f"{tts_mode}|{voice_tag}|175|{clean_text}".encode("utf-8")
        ).hexdigest()[:16]

        cached = self._read_cached(sig)
        if cached is not None:
            return cached

        filename = f"{sig}.wav"
        engine_used = "synthetic_fallback"

        if tts_mode == "edge":
            mp3_name = f"{sig}.mp3"
            mp3_path = self.cache_dir / mp3_name
            edge_engine = await self._synthesize_edge(clean_text, mp3_path)
            if edge_engine is not None:
                filename = mp3_name
                engine_used = edge_engine
                envelope = self.compute_envelope(mp3_path)
                self._write_cache_meta(sig, filename, engine_used, envelope)
                return TtsResult(
                    filename=filename,
                    audio_url=f"/api/tts/audio/{filename}",
                    tts_engine=engine_used,
                    envelope=envelope,
                    cached=False,
                )

        wav_path = self.cache_dir / filename
        engine_used = await self._synthesize_offline(clean_text, wav_path)
        envelope = self.compute_envelope(wav_path)
        self._write_cache_meta(sig, filename, engine_used, envelope)

        return TtsResult(
            filename=filename,
            audio_url=f"/api/tts/audio/{filename}",
            tts_engine=engine_used,
            envelope=envelope,
            cached=False,
        )
