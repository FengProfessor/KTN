import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RADICALS_60 } from '@/features/radicals/data/radicals60';
import { RADICALS_ALL_201 } from '@/features/radicals/data/radicals214';
import { loadFlashcardLevel } from '@/features/flashcards/data';
import { resolveNativeChineseAudioUrl } from '@/lib/nativeAudioResolver';
import { playNativeChineseWord, stopFlashcardAudio } from '@/features/flashcards/services/flashcardsAudio';
import { setSoundMuted, speakChinese } from '@/lib/audioService';

describe('Native Mandarin Audio Coverage (Flashcards + 60/214 Radicals + Games)', () => {
  const createdAudios: Array<{ src: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }> = [];
  const origAudio = globalThis.Audio;
  const origSpeech = window.speechSynthesis;
  const origUtterance = (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
  let shouldRejectPlay = false;

  beforeEach(() => {
    createdAudios.length = 0;
    shouldRejectPlay = false;
    setSoundMuted(false);

    class MockAudio {
      src = '';
      currentTime = 0;
      playbackRate = 1;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      pause = vi.fn();
      play = vi.fn(() => (shouldRejectPlay ? Promise.reject(new Error('No audio')) : Promise.resolve()));
      constructor(src = '') {
        this.src = src;
        createdAudios.push(this);
      }
    }
    globalThis.Audio = MockAudio as unknown as typeof Audio;

    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      text: string;
      lang = '';
      constructor(text = '') {
        this.text = text;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: vi.fn(),
        cancel: vi.fn(),
        getVoices: vi.fn(() => []),
      },
    });
  });

  afterEach(() => {
    stopFlashcardAudio();
    globalThis.Audio = origAudio;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: origSpeech,
    });
    if (origUtterance !== undefined) {
      (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = origUtterance;
    }
  });

  it('covers 100% of RADICALS_60 and RADICALS_ALL_201 (including variants) with native Mandarin MP3 URLs', () => {
    for (const r of [...RADICALS_60, ...RADICALS_ALL_201]) {
      const url = resolveNativeChineseAudioUrl(r.char, { pinyin: r.pinyin });
      expect(url, `Missing native MP3 for radical ${r.char} (${r.pinyin})`).toBeTruthy();
      expect(url).toMatch(/^\/flashcards\/assets\/audio\/(syllabs\/)?cmn-.+\.mp3$/);
    }
    expect(resolveNativeChineseAudioUrl('宀')).toBe('/flashcards/assets/audio/syllabs/cmn-mian2.mp3');
    expect(resolveNativeChineseAudioUrl('氵')).toBe('/flashcards/assets/audio/syllabs/cmn-shui3.mp3');
    expect(resolveNativeChineseAudioUrl('辶')).toBe('/flashcards/assets/audio/syllabs/cmn-chuo4.mp3');
  });

  it('covers 590/596 Flashcards (Lộ 1–7) with verified native MP3s', async () => {
    const levels = await Promise.all(
      (['lo1', 'lo2', 'lo3', 'lo4', 'lo5', 'lo6', 'lo7'] as const).map((lvl) =>
        loadFlashcardLevel(lvl)
      )
    );
    const allCards = levels.flat();
    expect(allCards).toHaveLength(596);
    const nativeCount = allCards.filter(
      (c) => Boolean(resolveNativeChineseAudioUrl(c.word, { pinyin: c.pinyin, explicitAudioFile: c.audioFile, audioApproved: c.audioApproved }))
    ).length;
    expect(nativeCount).toBeGreaterThanOrEqual(590);
  });

  it('routes playNativeChineseWord & game speakChinese through native MP3 first and falls back to TTS on error', async () => {
    const radRes = await playNativeChineseWord('宀');
    expect(radRes).toBe('native');
    expect(createdAudios[0]?.src).toBe('/flashcards/assets/audio/syllabs/cmn-mian2.mp3');

    speakChinese('你好');
    expect(createdAudios.some((a) => a.src === '/flashcards/assets/audio/cmn-你好.mp3')).toBe(true);

    shouldRejectPlay = true;
    const fallbackRes = await playNativeChineseWord('人');
    expect(fallbackRes).toBe('tts');
    expect(window.speechSynthesis.speak).toHaveBeenCalled();
  });
});
