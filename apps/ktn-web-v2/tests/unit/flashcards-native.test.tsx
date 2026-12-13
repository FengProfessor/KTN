import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { FlashcardsPage } from '@/features/flashcards/components/FlashcardsPage';
import { FlashcardWriteModal } from '@/features/flashcards/components/FlashcardWriteModal';
import {
  FLASHCARD_LEVELS,
  TOTAL_FLASHCARDS_COUNT,
  loadFlashcardLevel,
} from '@/features/flashcards/data';
import { playFlashcardAudio, stopFlashcardAudio } from '@/features/flashcards/services/flashcardsAudio';
import {
  advanceQueueOnRemember,
  getFlashcardsStorageKey,
  inferDefaultLevelFromUser,
  loadFlashcardsStore,
  markCardForgot,
  markCardRemembered,
  requeueOnForgot,
  saveFlashcardsStore,
} from '@/features/flashcards/services/flashcardsSrs';

function renderFlashcardsPage() {
  return render(
    <MemoryRouter initialEntries={['/flashcards']}>
      <FlashcardsPage />
    </MemoryRouter>
  );
}

describe('Native React Flashcards Feature', () => {
  const originalSpeechSynthesis = (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
  const originalSpeechUtterance = (globalThis as unknown as { SpeechSynthesisUtterance?: unknown })
    .SpeechSynthesisUtterance;
  const originalAudio = globalThis.Audio;

  let speakMock: ReturnType<typeof vi.fn>;
  let cancelMock: ReturnType<typeof vi.fn>;
  let audioInstances: Array<{ src: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }>;
  let audioPlayBehavior: 'resolve' | 'reject';

  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.getState().setLang('vi');
    useAuthStore.setState({ user: { ...DEMO_USERS.student }, isRestoring: false });

    speakMock = vi.fn();
    cancelMock = vi.fn();
    audioInstances = [];
    audioPlayBehavior = 'resolve';

    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      class MockUtterance {
        text: string;
        lang = '';
        rate = 1;
        pitch = 1;
        voice: unknown = null;
        constructor(text: string) {
          this.text = text;
        }
      };

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        speak: speakMock,
        cancel: cancelMock,
        getVoices: () => [{ lang: 'zh-CN', name: 'Mandarin' }],
      },
    });

    (globalThis as unknown as { Audio: unknown }).Audio = class MockAudio {
      src: string;
      playbackRate = 1;
      currentTime = 0;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn(() =>
        audioPlayBehavior === 'resolve' ? Promise.resolve() : Promise.reject(new Error('Audio failed'))
      );
      pause = vi.fn();
      constructor(src: string) {
        this.src = src;
        audioInstances.push(this);
      }
    };
  });

  afterEach(() => {
    stopFlashcardAudio();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: originalSpeechSynthesis,
    });
    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      originalSpeechUtterance;
    globalThis.Audio = originalAudio;
  });

  it('1. renders native flashcards UI with colorful WebP illustrations, flips card #1 你, and falls back on image error', async () => {
    renderFlashcardsPage();

    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.queryByTestId('flashcards-iframe')).toBeNull();
    expect(screen.queryByTestId('flashcards-list-drawer')).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent('你');
    });

    const frontImg = screen.getByTestId('flashcard-front-img') as HTMLImageElement;
    expect(frontImg.getAttribute('src')).toBe('/flashcards/assets/images/cards/lo1/card_1_front.webp');

    const backImg = screen.getByTestId('flashcard-back-img') as HTMLImageElement;
    expect(backImg.getAttribute('src')).toBe('/flashcards/assets/images/cards/lo1/card_1_back.webp');

    const surface = screen.getByTestId('flashcard-flip-surface');
    expect(surface).toHaveAttribute('data-flipped', 'false');

    fireEvent.click(screen.getByTestId('flashcards-reveal-btn'));

    expect(surface).toHaveAttribute('data-flipped', 'true');
    expect(screen.getByTestId('flashcard-back-pinyin')).toHaveTextContent('nǐ');
    expect(screen.getByTestId('flashcard-back-meaning')).toHaveTextContent('Bạn / Cậu');
    expect(screen.getByTestId('flashcard-example-box')).toHaveTextContent('你好');
    expect(screen.getByTestId('flashcard-example-box')).toHaveTextContent('nǐ hǎo');
    expect(screen.getByTestId('flashcard-example-box')).toHaveTextContent('Xin chào');

    // Graceful image load error falls back to text card cleanly
    fireEvent.click(surface);
    fireEvent.error(screen.getByTestId('flashcard-front-img'));
    expect(screen.queryByTestId('flashcard-front-img')).toBeNull();
    expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent('你');
    expect(screen.getByTestId('flashcard-front-word').className).not.toContain('sr-only');
  });

  it('2. verifies clean deduplicated data, preserved WebP image paths, and repaired cards across all 7 tracks', async () => {
    const countsSum = FLASHCARD_LEVELS.reduce((sum, l) => sum + l.count, 0);
    expect(TOTAL_FLASHCARDS_COUNT).toBe(596);
    expect(countsSum).toBe(596);

    const levels = await Promise.all(FLASHCARD_LEVELS.map((l) => loadFlashcardLevel(l.id)));

    expect(levels[0][0]).toMatchObject({
      frontImg: 'assets/images/cards/lo1/card_1_front.webp',
      backImg: 'assets/images/cards/lo1/card_1_back.webp',
      thumbImg: 'assets/images/cards/lo1/thumb_1.webp',
    });

    // Strip check: no internal audit bloat anywhere while keeping clean WebP asset paths
    for (const cards of levels) {
      for (const card of cards) {
        const rawObj = card as unknown as Record<string, unknown>;
        expect(rawObj.audio_note).toBeUndefined();
        expect(rawObj.audio_sources).toBeUndefined();
        expect(card.frontImg).toBeTruthy();
        expect(card.backImg).toBeTruthy();
        expect(card.thumbImg).toBeTruthy();
      }
    }

    const lo3 = levels[2];
    expect(lo3.filter((c) => c.word === '表演')).toHaveLength(1);

    const lo4 = levels[3];
    const lo4Card24 = lo4.find((c) => c.id === 24);
    expect(lo4Card24).toMatchObject({
      word: '进去',
      pinyin: 'jìn qù',
      audioFile: 'assets/audio/cmn-进去.mp3',
      audioApproved: true,
      preferTextCard: true,
    });

    const lo5 = levels[4];
    expect(lo5.filter((c) => c.word === '青菜')).toHaveLength(1);
    expect(lo5.filter((c) => c.word === '汽车')).toHaveLength(1);
    expect(lo5.filter((c) => c.word === '电影')).toHaveLength(1);

    const lo5Card55 = lo5.find((c) => c.id === 55);
    expect(lo5Card55).toMatchObject({
      word: '左边',
      pinyin: 'zuǒ biān',
      meaningVi: 'Bên trái',
      meaningEn: 'Left side',
      example: '在左边',
      audioFile: 'assets/audio/cmn-左边.mp3',
      audioApproved: true,
      preferTextCard: true,
    });

    const lo6 = levels[5];
    expect(lo6.filter((c) => c.word === '坐着')).toHaveLength(1);
    expect(lo6.filter((c) => c.word === '流汗')).toHaveLength(1);
    expect(lo6.filter((c) => c.word === '办法')).toHaveLength(1);
    expect(lo6.filter((c) => c.word === '饮料')).toHaveLength(1);
    expect(lo6.filter((c) => c.word === '简单')).toHaveLength(1);

    const lo6Card16 = lo6.find((c) => c.id === 16);
    expect(lo6Card16).toMatchObject({
      word: '突然',
      pinyin: 'tū rán',
      audioFile: 'assets/audio/cmn-突然.mp3',
      audioApproved: true,
      preferTextCard: true,
    });
  });

  it('3. plays approved MP3 audio first, uses Chinese TTS fallback for non-MP3 cards & MP3 errors', async () => {
    const lo1 = await loadFlashcardLevel('lo1');
    const lo5 = await loadFlashcardLevel('lo5');
    const cardNi = lo1.find((c) => c.id === 1)!;
    const cardNiHao = lo1.find((c) => c.id === 3)!;
    const cardHyphenFallback = lo5.find((c) => !c.audioApproved)!;

    // Approved card plays MP3 natively
    const res1 = await playFlashcardAudio(cardNi);
    expect(res1).toBe('native');
    expect(audioInstances[0]?.src).toBe('/flashcards/assets/audio/cmn-你.mp3');
    expect(audioInstances[0]?.play).toHaveBeenCalledTimes(1);
    expect(speakMock).not.toHaveBeenCalled();

    // #3 你好 now has verified native MP3 too!
    expect(cardNiHao.audioApproved).toBe(true);
    const res2 = await playFlashcardAudio(cardNiHao);
    expect(res2).toBe('native');
    expect(audioInstances[1]?.src).toBe('/flashcards/assets/audio/cmn-你好.mp3');
    expect(speakMock).not.toHaveBeenCalled();

    // Hyphenated multi-word card without MP3 uses Chinese TTS gracefully
    expect(cardHyphenFallback).toBeTruthy();
    const resTts = await playFlashcardAudio(cardHyphenFallback);
    expect(resTts).toBe('tts');
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0][0].text).toBe(cardHyphenFallback.word);
    expect(speakMock.mock.calls[0][0].lang).toBe('zh-CN');

    // Playback failure on an approved MP3 gracefully falls back to Chinese TTS
    audioPlayBehavior = 'reject';
    const res3 = await playFlashcardAudio(cardNi);
    expect(res3).toBe('tts');
    expect(speakMock).toHaveBeenCalledTimes(2);
    expect(speakMock.mock.calls[1][0].text).toBe('你');

    // UI shows #3 你好 natively without TTS fallback badge
    renderFlashcardsPage();
    await waitFor(() => {
      expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent('你');
    });
    fireEvent.click(screen.getByTestId('flashcards-next-btn'));
    fireEvent.click(screen.getByTestId('flashcards-next-btn'));
    expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent('你好');
    expect(screen.queryByTestId('flashcard-tts-badge')).not.toBeInTheDocument();
  });

  it('4. enforces bug-free SRS rules, prevents same-day spam inflation, avoids infinite loops & shows completion', async () => {
    const t0 = new Date('2026-11-23T10:00:00Z').getTime();
    let progress = markCardRemembered({}, 'lo1:1', t0);
    expect(progress['lo1:1'].box).toBe(1);
    expect(progress['lo1:1'].dueAt).toBe(t0 + 86_400_000);
    expect(progress['lo1:1'].needsRelearn).toBe(false);

    // Same-day repeat Nhớ rồi must not inflate box or dueAt
    const progressAfterSpam = markCardRemembered(progress, 'lo1:1', t0 + 5000);
    expect(progressAfterSpam['lo1:1'].box).toBe(1);
    expect(progressAfterSpam['lo1:1'].dueAt).toBe(t0 + 86_400_000);

    // Next day graduates cleanly to box 2
    const nextDay = markCardRemembered(progressAfterSpam, 'lo1:1', t0 + 86_400_000 + 1000);
    expect(nextDay['lo1:1'].box).toBe(2);

    // Forgot resets box to 0 and marks needsRelearn
    const forgotState = markCardForgot(nextDay, 'lo1:1', t0 + 86_400_000 + 2000);
    expect(forgotState['lo1:1'].box).toBe(0);
    expect(forgotState['lo1:1'].needsRelearn).toBe(true);

    // Requeue never duplicates cards and handles 1-card queue without infinite growth
    const multiRequeue = requeueOnForgot(['a', 'b', 'c', 'd'], 0);
    expect(multiRequeue.wasSingleCard).toBe(false);
    expect(multiRequeue.nextQueue).toEqual(['b', 'c', 'd', 'a']);
    expect(new Set(multiRequeue.nextQueue).size).toBe(4);

    const singleRequeue = requeueOnForgot(['only-card'], 0);
    expect(singleRequeue.wasSingleCard).toBe(true);
    expect(singleRequeue.nextQueue).toEqual(['only-card']);

    const doneQueue = advanceQueueOnRemember(['only-card'], 0);
    expect(doneQueue.completed).toBe(true);
    expect(doneQueue.nextQueue).toEqual([]);

    // Interactive completion screen on Lộ 7 (after narrowing via Mastered/Relearn to 1 remaining card)
    const lo7 = await loadFlashcardLevel('lo7');
    const store = loadFlashcardsStore(DEMO_USERS.student);
    const allButLastMastered: Record<string, (typeof store.progress)[string]> = {};
    for (let i = 0; i < lo7.length - 1; i++) {
      allButLastMastered[lo7[i].key] = {
        box: 1,
        dueAt: Date.now() + 86_400_000,
        lastReviewedDay: '2026-11-23',
        needsRelearn: false,
        correctCount: 1,
        forgotCount: 0,
      };
    }
    store.progress = allButLastMastered;
    saveFlashcardsStore(DEMO_USERS.student, store);

    renderFlashcardsPage();
    fireEvent.click(screen.getByTestId('flashcards-level-lo7'));
    await waitFor(() => {
      expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent(lo7[0].word);
    });

    fireEvent.click(screen.getByTestId('flashcards-filter-due'));
    expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent(lo7[lo7.length - 1].word);

    // Forgot on last single card shows notice without infinite duplication
    fireEvent.click(screen.getByTestId('flashcards-reveal-btn'));
    fireEvent.click(screen.getByTestId('flashcards-forgot-btn'));
    expect(screen.getByTestId('flashcards-single-card-notice')).toBeInTheDocument();

    // Remembering the last card completes session cleanly
    fireEvent.click(screen.getByTestId('flashcards-reveal-btn'));
    fireEvent.click(screen.getByTestId('flashcards-remember-btn'));
    expect(screen.getByTestId('flashcards-session-complete')).toBeInTheDocument();
  });

  it('5. isolates localStorage per student, handles storage failures gracefully, and infers default Lộ', () => {
    const studentA = { ...DEMO_USERS.student, email: 'a@ktn.vn', code: 'A1' };
    const studentB = { ...DEMO_USERS.student, email: 'b@ktn.vn', code: 'B1' };

    expect(getFlashcardsStorageKey(studentA)).toBe('ktn_flashcards_v2:a@ktn.vn');
    expect(getFlashcardsStorageKey(studentB)).toBe('ktn_flashcards_v2:b@ktn.vn');
    expect(getFlashcardsStorageKey(null)).toBe('ktn_flashcards_v2:guest');

    const storeA = loadFlashcardsStore(studentA);
    storeA.progress = markCardRemembered({}, 'lo1:1', Date.now());
    storeA.lastLevel = 'lo3';
    expect(saveFlashcardsStore(studentA, storeA)).toBe(true);

    expect(loadFlashcardsStore(studentB).progress).toEqual({});
    expect(loadFlashcardsStore(null).progress).toEqual({});
    expect(loadFlashcardsStore(studentA).lastLevel).toBe('lo3');

    // Exception resilience (Private Mode / Storage Disabled)
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => loadFlashcardsStore(studentA)).not.toThrow();
    expect(saveFlashcardsStore(studentA, storeA)).toBe(false);
    getSpy.mockRestore();
    setSpy.mockRestore();

    // Default Lộ inference
    expect(inferDefaultLevelFromUser({ classCode: 'LO3-N01', onlineCourses: [] })).toBe('lo3');
    expect(
      inferDefaultLevelFromUser({
        classCode: null,
        onlineCourses: [{ id: '1', title: 'Tiếng Trung Lộ 5 Thiếu Nhi' }],
      })
    ).toBe('lo5');
    expect(inferDefaultLevelFromUser({ classCode: 'LOMINI23-N02', onlineCourses: [] })).toBe('lo1');
    expect(inferDefaultLevelFromUser({ classCode: 'YCT2-04', onlineCourses: [] })).toBe('lo1');
  });

  it('6. opens Writing Modal for 4-char word 公共汽车 cleanly, switches chars, and closes on Escape', () => {
    const busCard = {
      id: 99,
      key: 'lo2:99',
      level: 'lo2' as const,
      word: '公共汽车',
      pinyin: 'gōng gòng qì chē',
      meaningVi: 'Xe buýt',
      meaningEn: 'Bus',
      category: 'Phương tiện',
      lesson: 'Lộ 2 • Thẻ 99',
      hanziChars: ['公', '共', '汽', '车'],
      audioApproved: false,
    };

    const onClose = vi.fn();
    render(
      <FlashcardWriteModal
        open={true}
        card={busCard}
        soundEffects={false}
        onClose={onClose}
        onSpeak={vi.fn()}
      />
    );

    expect(screen.getByTestId('flashcard-write-modal')).toBeInTheDocument();
    const strip = screen.getByTestId('write-modal-char-strip');
    expect(strip.className).toContain('flex-wrap');
    expect(screen.getByTestId('write-char-btn-0')).toHaveTextContent('公');
    expect(screen.getByTestId('write-char-btn-1')).toHaveTextContent('共');
    expect(screen.getByTestId('write-char-btn-2')).toHaveTextContent('汽');
    expect(screen.getByTestId('write-char-btn-3')).toHaveTextContent('车');

    fireEvent.click(screen.getByTestId('write-char-btn-2'));
    expect(screen.getByTestId('write-char-btn-2').className).toContain('bg-red-800');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('7. switches VI and EN labels live in native flashcards UI', async () => {
    useUiStore.getState().setLang('en');
    renderFlashcardsPage();

    await waitFor(() => {
      expect(screen.getByTestId('flashcard-front-word')).toHaveTextContent('你');
    });

    expect(screen.getByTestId('flashcards-back-home-btn')).toHaveTextContent('Back');
    expect(screen.getByTestId('flashcards-level-lo1')).toHaveTextContent('Track 1');
    expect(screen.getByTestId('flashcards-filter-all')).toHaveTextContent('All');
    expect(screen.getByTestId('flashcards-reveal-btn')).toHaveTextContent('Show answer');

    act(() => {
      useUiStore.getState().setLang('vi');
    });
    await waitFor(() => {
      expect(screen.getByTestId('flashcards-back-home-btn')).toHaveTextContent('Quay lại');
    });
    expect(screen.getByTestId('flashcards-level-lo1')).toHaveTextContent('Lộ 1');
    expect(screen.getByTestId('flashcards-reveal-btn')).toHaveTextContent('Xem đáp án');
  });
});
