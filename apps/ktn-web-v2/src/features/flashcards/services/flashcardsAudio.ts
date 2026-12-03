import { playSfx } from '@/lib/audioService';
import type { FlashcardItem } from '../data/types';

export type FlashcardAudioSource = 'native' | 'tts' | 'unavailable';

let activeAudio: HTMLAudioElement | null = null;

export function resolveFlashcardAssetBase(): string {
  if (typeof window !== 'undefined') {
    const winBase = (window as unknown as { __KTN_FLASHCARD_ASSET_BASE__?: string })
      .__KTN_FLASHCARD_ASSET_BASE__;
    if (
      typeof winBase === 'string' &&
      winBase.trim().length > 0 &&
      !winBase.includes('github.io')
    ) {
      return winBase.trim().replace(/\/+$/, '');
    }
  }
  return '/flashcards';
}

export function stopFlashcardAudio(): void {
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore media teardown errors
    }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech synthesis cancel errors
    }
  }
}

export function speakChineseTts(text: string, rate = 0.88): 'tts' | 'unavailable' {
  const cleanText = String(text || '').trim();
  if (!cleanText || typeof window === 'undefined') {
    return 'unavailable';
  }
  const hasSpeechSynthesis =
    'speechSynthesis' in window &&
    typeof window.speechSynthesis?.speak === 'function' &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  if (!hasSpeechSynthesis) {
    return 'unavailable';
  }

  try {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore cancel errors before speak
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'zh-CN';
    utterance.rate = rate;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const zhVoice =
      voices.find((v) => String(v.lang || '').toLowerCase() === 'zh-cn') ||
      voices.find((v) => String(v.lang || '').toLowerCase().startsWith('zh')) ||
      voices.find((v) => String(v.lang || '').toLowerCase().includes('cmn'));

    if (zhVoice) {
      utterance.voice = zhVoice;
    }

    window.speechSynthesis.speak(utterance);
    return 'tts';
  } catch {
    return 'unavailable';
  }
}

export function getPreferredAudioSource(
  card: Pick<FlashcardItem, 'audioApproved' | 'audioFile'>
): 'native' | 'tts' {
  return card.audioApproved && Boolean(card.audioFile) ? 'native' : 'tts';
}

export async function playFlashcardAudio(
  card: Pick<FlashcardItem, 'word' | 'audioApproved' | 'audioFile'>,
  options?: { rate?: number }
): Promise<FlashcardAudioSource> {
  stopFlashcardAudio();

  const ttsRate = options?.rate ?? 0.88;

  if (card.audioApproved && card.audioFile && typeof Audio !== 'undefined') {
    const cleanRel = card.audioFile.replace(/^\/+/, '');
    const audioUrl = `${resolveFlashcardAssetBase()}/${cleanRel}`;
    let didFallback = false;

    const fallbackToTts = (): 'tts' | 'unavailable' => {
      if (didFallback) return 'tts';
      didFallback = true;
      if (activeAudio) {
        activeAudio = null;
      }
      return speakChineseTts(card.word, ttsRate);
    };

    try {
      const audio = new Audio(audioUrl);
      audio.playbackRate = options?.rate ?? 1;
      activeAudio = audio;

      audio.onended = () => {
        if (activeAudio === audio) {
          activeAudio = null;
        }
      };

      audio.onerror = () => {
        if (activeAudio === audio) {
          fallbackToTts();
        }
      };

      await audio.play();
      if (didFallback) {
        return 'tts';
      }
      return 'native';
    } catch {
      return fallbackToTts();
    }
  }

  return speakChineseTts(card.word, ttsRate);
}

export function playFlashcardSfx(
  kind: 'flip' | 'ok' | 'err' | 'win',
  enabled = true
): void {
  if (!enabled) return;
  try {
    playSfx(kind);
  } catch {
    // ignore Web Audio errors
  }
}
