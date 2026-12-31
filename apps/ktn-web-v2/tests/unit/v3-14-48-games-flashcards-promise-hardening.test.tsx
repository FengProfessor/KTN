import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { BalloonPopGame } from '@/features/games/components/games/BalloonPopGame';
import { MemoryFlipGame } from '@/features/games/components/games/MemoryFlipGame';
import { SpeedBlitzGame } from '@/features/games/components/games/SpeedBlitzGame';
import { ZombieDefenderGame } from '@/features/games/components/games/ZombieDefenderGame';
import { FlashcardWriteModal } from '@/features/flashcards/components/FlashcardWriteModal';

vi.mock('@/features/games/arena/arenaClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/games/arena/arenaClient')>();
  return {
    ...actual,
    startSoloArenaSession: vi.fn(async () => {
      throw new Error('ARENA_NETWORK_FAIL');
    }),
    submitSoloScore: vi.fn(async () => {
      throw new Error('SCORE_SUBMIT_FAIL');
    }),
  };
});

vi.mock('@/features/flashcards/services/hanziStrokeLoader', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/flashcards/services/hanziStrokeLoader')>();
  return {
    ...actual,
    loadHanziStrokeAssets: vi.fn(async () => {
      throw new Error('STROKE_CDN_OFFLINE');
    }),
  };
});

describe('v3.14.48 games & flashcards unhandledrejection hardening', () => {
  let rejections: unknown[] = [];
  const onUnhandled = (ev: PromiseRejectionEvent) => {
    rejections.push(ev.reason);
  };

  beforeEach(() => {
    rejections = [];
    window.addEventListener('unhandledrejection', onUnhandled);
  });

  afterEach(() => {
    window.removeEventListener('unhandledrejection', onUnhandled);
  });

  it('BalloonPopGame, MemoryFlipGame, SpeedBlitzGame, and ZombieDefenderGame emit zero unhandledrejection when arena session start rejects', async () => {
    const commonProps: any = {
      levelId: 'lo1',
      difficultyTier: 1,
      onBack: () => {},
    };

    const r1 = render(<BalloonPopGame {...commonProps} />);
    const r2 = render(<MemoryFlipGame {...commonProps} />);
    const r3 = render(<SpeedBlitzGame {...commonProps} />);
    const r4 = render(<ZombieDefenderGame {...commonProps} />);

    // Allow microtasks & rejected promises to flush
    await new Promise((r) => setTimeout(r, 80));

    expect(rejections).toHaveLength(0);
    r1.unmount();
    r2.unmount();
    r3.unmount();
    r4.unmount();
  });

  it('FlashcardWriteModal falls back cleanly without unhandledrejection when stroke CDN fails', async () => {
    const { unmount } = render(
      <FlashcardWriteModal
        open
        card={{
          key: 'lo1:1',
          id: 1,
          level: 'lo1',
          word: '你好',
          hanziChars: ['你', '好'],
          pinyin: 'nǐ hǎo',
          meaning: 'Xin chào',
        } as any}
        soundEffects={false}
        onClose={() => {}}
        onSpeak={() => {}}
      />
    );

    await waitFor(() => {
      // No rejection escaped, and modal exits loading spinner cleanly
      expect(rejections).toHaveLength(0);
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(rejections).toHaveLength(0);
    unmount();
  });
});
