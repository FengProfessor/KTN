import { playSfx } from '@/lib/audioService';
import {
  resolveNativeAssetBase,
  resolveNativeChineseAudioUrl,
} from '@/lib/nativeAudioResolver';
import type { FlashcardItem } from '../data/types';

export type FlashcardAudioSource = 'native' | 'tts' | 'unavailable';

let activeAudio: HTMLAudioElement | null = null;
let sharedAudio: HTMLAudioElement | null = null;
let audioPlaySeq = 0;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

export function resolveFlashcardAssetBase(): string {
  return resolveNativeAssetBase();
}

export function stopFlashcardAudio(): void {
  audioPlaySeq += 1;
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
  card: Pick<FlashcardItem, 'word' | 'audioApproved' | 'audioFile'> & { pinyin?: string }
): 'native' | 'tts' {
  const resolved = resolveNativeChineseAudioUrl(card.word, {
    pinyin: card.pinyin,
    explicitAudioFile: card.audioFile,
    audioApproved: card.audioApproved,
  });
  return resolved ? 'native' : 'tts';
}

export async function playNativeChineseWord(
  text: string,
  options?: {
    rate?: number;
    pinyin?: string;
    explicitAudioFile?: string;
    audioApproved?: boolean;
  }
): Promise<FlashcardAudioSource> {
  stopFlashcardAudio();
  const mySeq = ++audioPlaySeq;

  const ttsRate = options?.rate ?? 0.88;
  const audioUrl = resolveNativeChineseAudioUrl(text, {
    pinyin: options?.pinyin,
    explicitAudioFile: options?.explicitAudioFile,
    audioApproved: options?.audioApproved,
  });

  if (audioUrl && typeof Audio !== 'undefined') {
    const audio = getSharedAudio();
    if (!audio) {
      if (mySeq !== audioPlaySeq) return 'unavailable';
      return speakChineseTts(text, ttsRate);
    }

    let didFallback = false;

    const fallbackToTts = (): 'tts' | 'unavailable' => {
      if (mySeq !== audioPlaySeq) return 'unavailable';
      if (didFallback) return 'tts';
      didFallback = true;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      return speakChineseTts(text, ttsRate);
    };

    try {
      audio.pause();
      audio.src = audioUrl;
      audio.playbackRate = options?.rate ?? 1;
      activeAudio = audio;

      audio.onended = () => {
        if (mySeq === audioPlaySeq && activeAudio === audio) {
          activeAudio = null;
        }
      };

      audio.onerror = () => {
        if (mySeq === audioPlaySeq && activeAudio === audio) {
          fallbackToTts();
        }
      };

      await audio.play();
      if (mySeq !== audioPlaySeq) {
        return 'unavailable';
      }
      if (didFallback) {
        return 'tts';
      }
      return 'native';
    } catch (err) {
      if (
        mySeq !== audioPlaySeq ||
        (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError')
      ) {
        return 'unavailable';
      }
      return fallbackToTts();
    }
  }

  if (mySeq !== audioPlaySeq) {
    return 'unavailable';
  }
  return speakChineseTts(text, ttsRate);
}

export async function playFlashcardAudio(
  card: Pick<FlashcardItem, 'word' | 'audioApproved' | 'audioFile'> & { pinyin?: string },
  options?: { rate?: number }
): Promise<FlashcardAudioSource> {
  return playNativeChineseWord(card.word, {
    rate: options?.rate,
    pinyin: card.pinyin,
    explicitAudioFile: card.audioFile,
    audioApproved: card.audioApproved,
  });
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
