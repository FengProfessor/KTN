import {
  isSoundMuted,
  playSfx,
  playTileDragNote,
  speakChinese,
  toggleSound,
} from '@/lib/audioService';

const PENTATONIC_SEAL_NOTES = [261.63, 329.63, 392.0, 523.25];

function playTone(freq: number, durationSec: number, type: OscillatorType, volume: number, delaySec = 0): void {
  if (isSoundMuted() || typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
        void ctx.close();
      } catch {
        // ignore audio cleanup issues
      }
    };
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // ignore WebAudio failures
  }
}

export const ThienThuAudio = {
  isMuted: isSoundMuted,
  toggleMute: toggleSound,

  playRadicalPickup(cargoCount: number): void {
    playTileDragNote(Math.max(0, cargoCount));
  },

  playDaiAnChuSaStamp(): void {
    playSfx('ok');
    PENTATONIC_SEAL_NOTES.forEach((f, idx) => {
      playTone(f, 0.28, 'triangle', 0.08, idx * 0.05);
    });
  },

  playBridgeJump(): void {
    playTone(340, 0.14, 'sine', 0.08);
    playTone(510, 0.18, 'triangle', 0.07, 0.05);
  },

  playWindBoost(): void {
    playTone(587.33, 0.2, 'sine', 0.06);
    playTone(880.0, 0.25, 'sine', 0.05, 0.06);
  },

  playHintSoft(): void {
    playSfx('flip');
  },

  playVictoryFanfare(): void {
    playSfx('win');
  },

  speakHanzi(hanzi: string): void {
    speakChinese(hanzi, 0.85);
  },

  speakStoryVi(text: string): void {
    if (isSoundMuted() || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'vi-VN';
      utterance.rate = 0.96;
      utterance.pitch = 1.04;
      const voices = window.speechSynthesis.getVoices?.() || [];
      const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
      if (viVoice) utterance.voice = viVoice;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore speech synthesis failures on unsupported environments
    }
  },

  stopSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  },
};
