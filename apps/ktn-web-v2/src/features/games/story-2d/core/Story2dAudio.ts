import {
  isSoundMuted,
  playSfx,
  speakChinese,
  toggleSound,
} from '@/lib/audioService';

function isE2eQuietMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.location.search.includes('e2e=1');
  } catch {
    return false;
  }
}

function playTone(
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType,
  volume: number,
  delaySec = 0
): void {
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
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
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

export const Story2dAudio = {
  isMuted: isSoundMuted,
  toggleMute: toggleSound,

  playJump(): void {
    playTone(290, 520, 0.12, 'sine', 0.08);
  },

  playLilyBounce(): void {
    playTone(320, 740, 0.18, 'triangle', 0.1);
    playTone(540, 880, 0.14, 'sine', 0.07, 0.04);
  },

  playRustlePear(): void {
    playTone(523.25, 659.25, 0.12, 'triangle', 0.09);
    playTone(783.99, 987.77, 0.14, 'sine', 0.08, 0.06);
  },

  playCoinChime(): void {
    playTone(987.77, 1318.51, 0.16, 'triangle', 0.1);
    playTone(1318.51, 1760.0, 0.22, 'sine', 0.08, 0.06);
  },

  playDialoguePop(): void {
    playSfx('flip');
  },

  playGoodChoice(): void {
    playSfx('ok');
  },

  playFunnyBoing(): void {
    playTone(380, 220, 0.15, 'triangle', 0.09);
    playTone(220, 320, 0.14, 'sine', 0.08, 0.1);
  },

  playWaterSplash(): void {
    playTone(420, 140, 0.18, 'sine', 0.09);
    playTone(260, 110, 0.16, 'triangle', 0.07, 0.05);
  },

  playVatSmash(): void {
    playSfx('hit');
    playTone(180, 52, 0.26, 'sawtooth', 0.14);
    playTone(620, 1180, 0.24, 'triangle', 0.1, 0.08);
  },

  playEpisodeWin(): void {
    playSfx('win');
  },

  speakLine(hanzi: string, manualTrigger = false): void {
    if (!hanzi) return;
    if (!manualTrigger && isE2eQuietMode()) return;
    speakChinese(hanzi, 0.86);
  },

  stopSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech stop errors
    }
  },
};
