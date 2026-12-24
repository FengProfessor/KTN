import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  HANZI_STORY_CARDS,
  HANZI_STORY_BY_CHAR,
  STORY_MASCOT_META,
  findStoryCardForWord,
  type StoryMascotId,
  type StoryStageId,
} from '../../src/features/radicals/data/hanziStoryCards';
import {
  RadicalStoryIllustration,
  STORY_CARD_AI_IMAGE_CHARS,
  getStoryCardImageUrl,
} from '../../src/features/radicals/components/RadicalStoryIllustration';
import {
  HanziStoryRowCard,
  splitStoryByKeyword,
} from '../../src/features/radicals/components/HanziStoryRowCard';
import {
  RadicalStoryBookView,
  STORY_FILTER_CHIPS,
  normalizeForSearch,
  chunkCardsForPrint,
} from '../../src/features/radicals/components/RadicalStoryBookView';
import * as fsrs6 from '../../src/features/flashcards/services/fsrs6Engine';

const ALL_MASCOTS: StoryMascotId[] = [
  'be_khong',
  'me_hien',
  'be_thanh',
  'banh_bao',
  'ong_ba',
  'ngua_ma',
  'anh_kha',
  'ban_phuong',
  'co_moi',
];

const ALL_STAGES: StoryStageId[] = [
  'tree_shade',
  'sun_moon_sky',
  'cozy_home',
  'sunny_hill',
  'crystal_stream',
  'rice_field',
  'wood_forest',
  'doorway',
  'campfire',
  'tea_garden',
  'bamboo_desk',
  'dining_table',
  'rain_snow',
  'school_yard',
  'park_track',
  'heart_glow',
  'speech_stage',
  'body_health',
];

describe('FSRS-6 Engine math & post-lapse rebound', () => {
  it('exposes core scheduling functions and keeps intervals finite & positive', () => {
    const createCard =
      (fsrs6 as Record<string, any>).createEmptyFsrs6Card ??
      (fsrs6 as Record<string, any>).createInitialCard ??
      (fsrs6 as Record<string, any>).createEmptyCard;
    const schedule =
      (fsrs6 as Record<string, any>).scheduleFsrs6Review ??
      (fsrs6 as Record<string, any>).reviewCard ??
      (fsrs6 as Record<string, any>).nextFsrs6State;

    expect(typeof createCard).toBe('function');
    expect(typeof schedule).toBe('function');

    const now = new Date('2026-12-23T08:00:00Z');
    const c0 = createCard(now);

    const afterGood1 = schedule(c0, 3, now);
    const s1 = afterGood1.stability ?? afterGood1.card?.stability;
    expect(Number.isFinite(s1)).toBe(true);
    expect(s1).toBeGreaterThan(0);

    const t2 = new Date(now.getTime() + 3 * 86_400_000);
    const afterGood2 = schedule(afterGood1.card ?? afterGood1, 3, t2);
    const s2 = afterGood2.stability ?? afterGood2.card?.stability;
    expect(s2).toBeGreaterThan(s1);

    const t3 = new Date(t2.getTime() + 7 * 86_400_000);
    const afterLapse = schedule(afterGood2.card ?? afterGood2, 1, t3);
    const sLapse = afterLapse.stability ?? afterLapse.card?.stability;
    expect(Number.isFinite(sLapse)).toBe(true);
    expect(sLapse).toBeGreaterThan(0);
    expect(sLapse).toBeLessThan(s2);

    const t4 = new Date(t3.getTime() + 86_400_000);
    const afterRebound = schedule(afterLapse.card ?? afterLapse, 3, t4);
    const sRebound = afterRebound.stability ?? afterRebound.card?.stability;
    expect(Number.isFinite(sRebound)).toBe(true);
    expect(sRebound).toBeGreaterThan(sLapse);
  });
});

describe('108 Story Cards Rubric Integrity', () => {
  it('contains exactly 108 unique cards with valid mascots, stages, parts, and keywords', () => {
    expect(HANZI_STORY_CARDS.length).toBe(108);

    const ids = new Set<string>();
    const chars = new Set<string>();

    for (const card of HANZI_STORY_CARDS) {
      expect(ids.has(card.id)).toBe(false);
      ids.add(card.id);

      expect(chars.has(card.char)).toBe(false);
      chars.add(card.char);

      expect(ALL_MASCOTS).toContain(card.mascotId);
      expect(ALL_STAGES).toContain(card.stageId);
      expect(STORY_MASCOT_META[card.mascotId]).toBeDefined();

      expect(card.parts.length).toBeGreaterThan(0);
      expect(card.storyVi.length).toBeGreaterThan(0);
      expect(card.boldKeywordVi.length).toBeGreaterThan(0);

      for (const p of card.parts) {
        expect(p.labelVi.toLowerCase()).not.toContain('phần âm');
        expect(p.labelVi.toLowerCase()).not.toContain('chữ ');
      }

      expect(splitStoryByKeyword(card.storyVi, card.boldKeywordVi)).not.toBeNull();
    }
  });

  it('indexes cards by char and prevents false-positive compound matches', () => {
    expect(HANZI_STORY_BY_CHAR['休']).toBeDefined();
    expect(HANZI_STORY_BY_CHAR['明']).toBeDefined();
    expect(findStoryCardForWord('休息')?.char).toBe('休');
    expect(findStoryCardForWord('明天')?.char).toBe('明');
    // False-positive compounds must NOT trigger misleading stories
    expect(findStoryCardForWord('卡片')).toBeNull();
    expect(findStoryCardForWord('爱好')).toBeNull();
    expect(findStoryCardForWord('大家')).toBeNull();
    expect(findStoryCardForWord('问题')).toBeNull();
  });
});

describe('RadicalStoryIllustration (AI WebP + Zero-SVG Fallback)', () => {
  it('resolves WebP AI illustrations for all 10 flagship characters with zero hand-coded SVG', () => {
    const flagship = ['休', '明', '好', '看', '泪', '林', '森', '清', '跑', '茶'];
    for (const ch of flagship) {
      expect(STORY_CARD_AI_IMAGE_CHARS.has(ch)).toBe(true);
      const url = getStoryCardImageUrl(ch);
      expect(url).toMatch(/^\/story-cards\/u[0-9a-f]{4}\.webp$/);

      const { container, unmount } = render(
        <RadicalStoryIllustration card={HANZI_STORY_BY_CHAR[ch]} />
      );
      const img = container.querySelector('img');
      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toBe(url);
      expect(img?.getAttribute('loading')).toBe('lazy');
      expect(container.querySelectorAll('svg').length).toBe(0);
      unmount();
    }
  });

  it('renders clean warm-paper fallback for all 18 stages x 9 mascots without throwing', () => {
    for (const stageId of ALL_STAGES) {
      for (const mascotId of ALL_MASCOTS) {
        const { container, unmount } = render(
          <RadicalStoryIllustration mascotId={mascotId} stageId={stageId} char="众" />
        );
        const root = container.querySelector('[data-testid="radical-story-illustration"]');
        expect(root?.getAttribute('data-stage')).toBe(stageId);
        expect(root?.getAttribute('data-mascot')).toBe(mascotId);
        expect(root?.getAttribute('data-has-ai-image')).toBe('false');
        expect(container.querySelectorAll('svg').length).toBe(0);
        unmount();
      }
    }
  });
});

describe('HanziStoryRowCard', () => {
  const sample = HANZI_STORY_BY_CHAR['休'] ?? HANZI_STORY_CARDS[0];

  it('renders row mode with equation target box, crimson keyword, and optional HV pill', () => {
    const onSpeak = vi.fn();
    const { rerender } = render(
      <HanziStoryRowCard card={sample} mode="row" showHanViet={false} onSpeak={onSpeak} />
    );

    expect(screen.getByTestId(`story-row-card-${sample.char}`)).toBeInTheDocument();
    expect(screen.getByTestId(`story-target-box-${sample.char}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`story-hanviet-pill-${sample.char}`)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Nghe phát âm ${sample.char}`) }));
    expect(onSpeak).toHaveBeenCalledWith(sample);

    rerender(<HanziStoryRowCard card={sample} mode="row" showHanViet={true} onSpeak={onSpeak} />);
    expect(screen.getByTestId(`story-hanviet-pill-${sample.char}`)).toHaveTextContent(
      `HV: ${sample.hanViet}`
    );
  });

  it('renders compact strip and opens/closes portal preview modal without bubbling click', () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <HanziStoryRowCard card={sample} mode="compact" />
      </div>
    );

    const strip = screen.getByTestId('flashcard-story-strip');
    expect(strip).toBeInTheDocument();
    expect(screen.queryByTestId('story-card-preview-modal')).not.toBeInTheDocument();

    fireEvent.click(strip);
    expect(parentClick).not.toHaveBeenCalled();
    expect(screen.getByTestId('story-card-preview-modal')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('story-card-preview-modal')).not.toBeInTheDocument();
  });
});

describe('RadicalStoryBookView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes Vietnamese accents and chunks cards into B5 pages of 3', () => {
    expect(normalizeForSearch('Nghỉ ngơi · Đẹp')).toBe('nghi ngoi · dep');
    expect(chunkCardsForPrint([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
  });

  it('renders paginated gallery, keeps Hán-Việt off by default, filters, searches, and triggers print', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<RadicalStoryBookView />);

    expect(screen.getByTestId('radical-story-book-view')).toBeInTheDocument();
    expect(STORY_FILTER_CHIPS.length).toBe(10);
    // Initial mobile-friendly pagination shows load-more button
    expect(screen.getByTestId('story-book-load-more')).toBeInTheDocument();

    const hvToggle = screen.getByTestId('toggle-hanviet') as HTMLInputElement;
    expect(hvToggle.checked).toBe(false);
    fireEvent.click(hvToggle);
    expect(hvToggle.checked).toBe(true);

    fireEvent.click(screen.getByTestId('story-filter-compound'));
    expect(screen.getByTestId('story-filter-compound')).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByTestId('story-filter-all'));
    fireEvent.change(screen.getByTestId('story-book-search'), { target: { value: 'nghi' } });
    expect(screen.getByTestId('story-book-result-count').textContent).toContain('Hiển thị');

    fireEvent.click(screen.getByTestId('btn-print-b5-book'));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});
