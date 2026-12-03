import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { RADICAL_WORLDS, RADICAL_BY_ID, RADICALS_60 } from '@/features/radicals/data/radicals60';
import { RADICALS_ALL_201, ALL_RADICAL_BY_ID } from '@/features/radicals/data/radicals214';
import {
  ALCHEMY_FORMULAS,
  ALCHEMY_TRIPLE_FORMULAS,
  findFormulaByIngredients,
  findTripleFormulaByIngredients,
} from '@/features/radicals/data/alchemyFormulas';
import {
  HANZI_ANATOMY_LIST,
  getHanziAnatomy,
} from '@/features/radicals/data/hanziAnatomy';
import { getHanziPartName } from '@/features/radicals/data/radicalPartNames';
import { RadicalPictographSvg } from '@/features/radicals/data/radicalPictographs';
import { MultiColorHanzi } from '@/features/radicals/components/MultiColorHanzi';
import {
  getRadicalIdsForChar,
  getUniqueRadicalIdsForWord,
} from '@/features/radicals/data/hanziRadicalMap';
import {
  getRadicalsStorageKey,
  loadRadicalsProgress,
} from '@/features/radicals/services/radicalsStorage';
import { RadicalsPage } from '@/features/radicals/components/RadicalsPage';
import { FlashcardCard } from '@/features/flashcards/components/FlashcardCard';
import { StudentHome } from '@/features/dashboard/components/StudentHome';
import { resolveHeaderTitle } from '@/app/navigation/roleRoutes';

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="test-location">{`${loc.pathname}${loc.search}`}</div>;
}

function renderRadicalsPage(initialEntry = '/radicals') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <RadicalsPage />
      <LocationEcho />
    </MemoryRouter>
  );
}

describe('60 Radicals & Etymology Lab (Xưởng Chiết Tự)', () => {
  const originalSpeechSynthesis = (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
  const originalSpeechUtterance = (globalThis as unknown as { SpeechSynthesisUtterance?: unknown })
    .SpeechSynthesisUtterance;

  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.getState().setLang('vi');
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({ user: { ...DEMO_USERS.student }, isRestoring: false });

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
      value: {
        speak: vi.fn(),
        cancel: vi.fn(),
        getVoices: () => [],
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalSpeechSynthesis !== undefined) {
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: originalSpeechSynthesis,
      });
    }
    if (originalSpeechUtterance !== undefined) {
      (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
        originalSpeechUtterance;
    }
  });

  it('1. validates 60 radicals dataset, 6 worlds, zero watermarks/typos, 60 SVG pictographs, and 48 unique alchemy formulas', () => {
    expect(RADICALS_60).toHaveLength(60);
    expect(RADICAL_WORLDS).toHaveLength(6);

    const uniqueIds = new Set(RADICALS_60.map((r) => r.id));
    expect(uniqueIds.size).toBe(60);

    for (const world of RADICAL_WORLDS) {
      const inWorld = RADICALS_60.filter((r) => r.world === world.id);
      expect(inWorld).toHaveLength(10);
    }

    const serializedData = JSON.stringify({ RADICALS_60, ALCHEMY_FORMULAS });
    expect(serializedData).not.toContain('becayhanngu20');
    expect(serializedData).not.toContain('tián jìng');
    expect(serializedData).not.toContain('Đ;ánh');
    expect(serializedData).not.toContain('Điền kinh');

    // Every radical has a dedicated custom SVG pictograph
    for (const item of RADICALS_60) {
      const { container } = render(
        <RadicalPictographSvg radicalId={item.id} char={item.char} morphProgress={0} />
      );
      expect(container.querySelector('svg')).not.toBeNull();
    }

    // Alchemy formulas integrity (48 unique unordered ingredient pairs, all IDs valid)
    expect(ALCHEMY_FORMULAS.length).toBeGreaterThanOrEqual(45);
    const pairKeys = new Set<string>();
    for (const f of ALCHEMY_FORMULAS) {
      const [a, b] = f.ingredients;
      expect(RADICAL_BY_ID[a]).toBeDefined();
      expect(RADICAL_BY_ID[b]).toBeDefined();
      const key = a <= b ? `${a}|${b}` : `${b}|${a}`;
      expect(pairKeys.has(key)).toBe(false);
      pairKeys.add(key);
    }

    // Radical decomposition map accuracy
    expect(getRadicalIdsForChar('好')).toEqual(['nv', 'zi']);
    expect(getRadicalIdsForChar('河')).toContain('shui');
    expect(getRadicalIdsForChar('妈')).toEqual(['nv', 'ma']);
    expect(getRadicalIdsForChar('休')).toEqual(['ren', 'mu_wood']);
    expect(getRadicalIdsForChar('看')).toEqual(['shou', 'mu_eye']);
    expect(getUniqueRadicalIdsForWord('你好')).toEqual(['ren', 'nv', 'zi']);
  });

  it('2. renders standalone Atlas, filters by world, searches accent-insensitively, morphs 0->100, toggles variant & opens Mi Zi Ge write modal', () => {
    renderRadicalsPage('/radicals');

    expect(screen.getByTestId('radicals-page')).toBeInTheDocument();
    const grid = screen.getByTestId('radicals-grid');
    expect(grid.querySelectorAll('button')).toHaveLength(60);

    // Accent-insensitive search "nuoc" finds Thủy (水)
    const searchInput = screen.getByTestId('radicals-search-input');
    fireEvent.change(searchInput, { target: { value: 'nuoc' } });
    expect(screen.getByTestId('radical-card-shui')).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: '' } });

    // World filter
    fireEvent.click(screen.getByTestId('world-filter-nature'));
    expect(screen.getByTestId('radicals-grid').querySelectorAll('button')).toHaveLength(10);
    fireEvent.click(screen.getByTestId('world-filter-all'));

    // Select 人 and toggle variant 人 -> 亻, adjust morph slider to 100%
    fireEvent.click(screen.getByTestId('radical-card-ren'));
    const slider = screen.getByTestId('radical-morph-slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '100' } });
    expect(slider.value).toBe('100');

    const variantToggle = screen.getByTestId('radical-variant-toggle');
    fireEvent.click(variantToggle.querySelectorAll('button')[1]);
    expect(screen.getByTestId('radical-hero-char').textContent).toBe('亻');

    // Open Mi Zi Ge write modal
    fireEvent.click(screen.getByTestId('radical-write-btn'));
    expect(screen.getByTestId('flashcard-write-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('write-modal-close-btn'));
    expect(screen.queryByTestId('flashcard-write-modal')).toBeNull();
  });

  it('3. supports deep-link ?radical=shui and surfaces matching KTN 596 flashcards in X-Ray section', async () => {
    renderRadicalsPage('/radicals?radical=shui');

    expect(screen.getByTestId('radical-stage-title').textContent).toContain('水');

    await waitFor(() => {
      expect(screen.getByTestId('radical-xray-count').textContent).toMatch(/\d+/);
    });

    const countText = screen.getByTestId('radical-xray-count').textContent || '';
    const num = Number((countText.match(/\d+/) || ['0'])[0]);
    expect(num).toBeGreaterThan(5);
  });

  it('4. combines 2 radicals in Alchemy Lab (order-insensitive), unlocks collection & isolates storage per student', () => {
    expect(findFormulaByIngredients('zi', 'nv')?.result).toBe('好');

    const studentA = { ...DEMO_USERS.student, email: 'a@ktn.vn', code: 'HSA' };
    const studentB = { ...DEMO_USERS.student, email: 'b@ktn.vn', code: 'HSB' };
    expect(getRadicalsStorageKey(studentA)).not.toBe(getRadicalsStorageKey(studentB));

    useAuthStore.setState({ user: studentA, isRestoring: false });
    renderRadicalsPage('/radicals');

    fireEvent.click(screen.getByTestId('radicals-tab-alchemy'));
    expect(screen.getByTestId('radical-alchemy-lab')).toBeInTheDocument();

    // Selecting 女 lights up compatible partners (子, 宀, 马) and dims incompatible radicals (水, 日)
    fireEvent.click(screen.getByTestId('alchemy-ing-nv'));
    expect(screen.getByTestId('alchemy-ing-zi').getAttribute('data-compatible')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-zi').getAttribute('data-dimmed')).toBe('false');
    expect(screen.getByTestId('alchemy-ing-mian').getAttribute('data-compatible')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-mian').getAttribute('data-dimmed')).toBe('false');
    expect(screen.getByTestId('alchemy-ing-ma').getAttribute('data-compatible')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-shui').getAttribute('data-compatible')).toBe('false');
    expect(screen.getByTestId('alchemy-ing-shui').getAttribute('data-dimmed')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-ri').getAttribute('data-compatible')).toBe('false');
    expect(screen.getByTestId('alchemy-ing-ri').getAttribute('data-dimmed')).toBe('true');

    // Clicking a dimmed radical (日) pivots Slot A to 日 and lights up 月 while dimming 女
    fireEvent.click(screen.getByTestId('alchemy-ing-ri'));
    expect(screen.getByTestId('alchemy-slot-a').textContent).toContain('日');
    expect(screen.getByTestId('alchemy-ing-yue').getAttribute('data-compatible')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-yue').getAttribute('data-dimmed')).toBe('false');
    expect(screen.getByTestId('alchemy-ing-nv').getAttribute('data-dimmed')).toBe('true');

    // Completing 日 + 月 = 明 restores all tiles (no dimming)
    fireEvent.click(screen.getByTestId('alchemy-ing-yue'));
    expect(screen.getByTestId('alchemy-result-card').textContent).toContain('明');
    expect(screen.getByTestId('alchemy-ing-nv').getAttribute('data-dimmed')).toBe('false');

    // Combine zi + nv (reverse order of 女 + 子) -> 好
    fireEvent.click(screen.getByTestId('alchemy-ing-zi'));
    fireEvent.click(screen.getByTestId('alchemy-ing-nv'));

    const resultCard = screen.getByTestId('alchemy-result-card');
    expect(resultCard.textContent).toContain('好');
    expect(resultCard.textContent).toContain('hǎo');

    const savedA = loadRadicalsProgress(studentA);
    expect(savedA.unlockedFormulaIds).toContain('hao');
    expect(loadRadicalsProgress(studentB).unlockedFormulaIds).not.toContain('hao');
  });

  it('5. plays all 3 modes of Radical Detective mini-game (meaning, assemble, confusable)', () => {
    renderRadicalsPage('/radicals?tab=detective');

    expect(screen.getByTestId('radical-detective-hub')).toBeInTheDocument();

    // Mode 1: Meaning
    fireEvent.click(screen.getByTestId('detective-start-meaning'));
    expect(screen.getByTestId('detective-prompt-char').textContent).toBe('泳');
    fireEvent.click(screen.getByTestId('detective-opt-shui'));
    expect(screen.getByTestId('detective-round-feedback')).toBeInTheDocument();
    expect(screen.getByTestId('detective-score-badge').textContent).toContain('10');

    // Switch to Assemble
    fireEvent.click(screen.getByText('Chọn lại'));
    fireEvent.click(screen.getByTestId('detective-start-assemble'));
    fireEvent.click(screen.getByTestId('detective-asm-nv'));
    fireEvent.click(screen.getByTestId('detective-asm-zi'));
    expect(screen.getByTestId('detective-round-feedback').textContent).toContain('好');

    // Switch to Confusable
    fireEvent.click(screen.getByText('Chọn lại'));
    fireEvent.click(screen.getByTestId('detective-start-confusable'));
    fireEvent.click(screen.getByTestId('detective-conf-囗'));
    expect(screen.getByTestId('detective-score-badge').textContent).toContain('10');
  });

  it('6. integrates cleanly with StudentHome discovery card, FlashcardCard back chips & roleRoutes', () => {
    expect(resolveHeaderTitle('/radicals', 'student', DEMO_USERS.student, 'vi').title).toContain(
      '60 Bộ Thủ'
    );
    expect(resolveHeaderTitle('/radicals', 'student', DEMO_USERS.student, 'en').title).toContain(
      '60 Radicals'
    );

    const onOpenRadical = vi.fn();
    render(
      <FlashcardCard
        card={{
          id: 1,
          key: 'lo1#1',
          level: 'lo1',
          category: 'Chào hỏi',
          lesson: 'Bài 1',
          word: '你好',
          pinyin: 'nǐ hǎo',
          meaningVi: 'Xin chào',
          meaningEn: 'Hello',
          hanziChars: ['你', '好'],
          audioApproved: false,
          preferTextCard: true,
        }}
        isFlipped
        reverseMode={false}
        cardIndex={0}
        totalInQueue={10}
        activeAudioSource={null}
        isPlayingAudio={false}
        onFlip={vi.fn()}
        onSpeakWord={vi.fn()}
        onSpeakExample={vi.fn()}
        onOpenWrite={vi.fn()}
        onOpenRadical={onOpenRadical}
      />
    );

    const chips = screen.getByTestId('flashcard-radical-chips');
    fireEvent.click(chips.querySelectorAll('button')[0]);
    expect(onOpenRadical).toHaveBeenCalledWith('ren');

    // StudentHome navigation card
    useUiStore.setState({ isDemoMode: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <StudentHome />
          <LocationEcho />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('discovery-card-radicals')).toBeInTheDocument();
    expect(screen.getByTestId('discovery-card-short-video')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('student-card-radicals-btn'));
    expect(screen.getByTestId('test-location').textContent).toBe('/radicals');
  });

  it('7. verifies calm UX & authentic SVG invariants: 0% initial pictograph, dual-layer SVGs for all 60, accurate Alchemy slot glyphs, compact X-Ray collapse/expand', async () => {
    // All 60 radicals render distinct dual-layer stroke-aligned SVG scenes (at least 2 <g> layers with paths/shapes)
    for (const item of RADICALS_60) {
      const { container, unmount } = render(
        <RadicalPictographSvg radicalId={item.id} char={item.char} morphProgress={0} />
      );
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      const groups = svg!.querySelectorAll('g');
      expect(groups.length).toBeGreaterThanOrEqual(2);
      // Stroke skeleton layer contains actual path/circle stroke primitives
      expect(groups[groups.length - 1].children.length).toBeGreaterThanOrEqual(2);
      unmount();
    }

    // Atlas starts cleanly at 0% (pure Chineasy pictograph, no muddy half-fade) and no empty "—" position placeholders
    renderRadicalsPage('/radicals?radical=shui');
    const slider = screen.getByTestId('radical-morph-slider') as HTMLInputElement;
    expect(slider.value).toBe('0');
    const posChips = screen.getByTestId('radical-position-chips');
    expect(posChips.textContent).not.toContain('—');
    expect(posChips.querySelectorAll('button')).toHaveLength(2);

    // X-Ray shows at most 6 compact cards inline and opens full searchable Pop-up Vault on "Xem thêm"
    await waitFor(() => {
      expect(screen.getByTestId('radical-xray-count')).toBeInTheDocument();
    });
    const xraySection = screen.getByTestId('radical-xray-section');
    expect(xraySection.querySelectorAll('[data-testid^="xray-card-"]')).toHaveLength(6);

    const openVaultBtn = screen.getByTestId('xray-open-vault-btn');
    fireEvent.click(openVaultBtn);

    // Inline list stays compact at 6 while the full Vault modal opens with all matching words
    expect(xraySection.querySelectorAll('[data-testid^="xray-card-"]')).toHaveLength(6);
    const vaultModal = screen.getByTestId('xray-vault-modal');
    expect(vaultModal).toBeInTheDocument();
    expect(vaultModal.innerHTML).not.toMatch(/font-bold|font-extrabold|font-black/);
    expect(xraySection.textContent).not.toMatch(/Lộ\s*\d|HSK\s*\d/i);
    expect(vaultModal.textContent).not.toMatch(/Lộ\s*\d|HSK\s*\d/i);
    const vaultCards = screen.getByTestId('xray-vault-grid').querySelectorAll('[data-testid^="xray-vault-card-"]');
    expect(vaultCards.length).toBeGreaterThan(18);

    // Filter inside vault by keyword, inspect card anatomy in-place, then close vault
    fireEvent.change(screen.getByTestId('xray-vault-search'), { target: { value: 'Hà Nội' } });
    const filteredCards = screen.getByTestId('xray-vault-grid').querySelectorAll('[data-testid^="xray-vault-card-"]');
    expect(filteredCards.length).toBeGreaterThanOrEqual(1);
    expect(filteredCards.length).toBeLessThan(vaultCards.length);
    const firstFilteredBtn = filteredCards[0].querySelector('button');
    expect(firstFilteredBtn).not.toBeNull();
    fireEvent.click(firstFilteredBtn!);
    expect(vaultModal.querySelector('[data-testid^="xray-vault-anatomy-"]')).not.toBeNull();

    fireEvent.click(screen.getByTestId('xray-vault-close-btn'));
    expect(screen.queryByTestId('xray-vault-modal')).not.toBeInTheDocument();

    // Alchemy Lab displays 子 (NOT 孑) in slot when combining 女 + 子 = 好, and hides 48-box locked wall by default
    fireEvent.click(screen.getByTestId('radicals-tab-alchemy'));
    expect(screen.queryAllByText('? + ?')).toHaveLength(0);

    fireEvent.click(screen.getByTestId('alchemy-ing-nv'));
    fireEvent.click(screen.getByTestId('alchemy-ing-zi'));
    expect(screen.getByTestId('alchemy-slot-a').textContent).toContain('女');
    expect(screen.getByTestId('alchemy-slot-b').textContent).toContain('子');
    expect(screen.getByTestId('alchemy-slot-b').textContent).not.toContain('孑');
    expect(screen.getByTestId('alchemy-result-card').textContent).toContain('好');
  });

  it('8. verifies factual Hanzi positions, clean variant reset (no ghost), and spoiler-free Detective Assemble quiz with undo', () => {
    // Verified Hanzi position examples (no inverted left/right/top/bottom errors)
    expect(RADICAL_BY_ID.shui.positionExamples.bottom?.char).toBe('泉');
    expect(RADICAL_BY_ID.ri.positionExamples.bottom?.char).toBe('春');
    expect(RADICAL_BY_ID.shan.positionExamples.bottom?.char).toBe('岁');
    expect(RADICAL_BY_ID.quan.positionExamples.bottom?.char).toBe('哭');
    expect(RADICAL_BY_ID.mi.positionExamples.top?.char).toBe('类');
    expect(RADICAL_BY_ID.bai.positionExamples.top?.char).toBe('泉');
    expect(RADICAL_BY_ID.bai.positionExamples.bottom?.char).toBe('百');

    // Chuo renders ONLY verified position chips (no bogus empty "Dưới 辵" fallback)
    const { unmount } = renderRadicalsPage('/radicals?radical=chuo');
    const chuoChips = screen.getByTestId('radical-position-chips');
    expect(chuoChips.querySelectorAll('button')).toHaveLength(1);
    expect(chuoChips.textContent).toContain('进');

    // Toggling to combining form (辶) and back to base (辵) resets morph cleanly to 0%
    const toggleBtns = screen.getByTestId('radical-variant-toggle').querySelectorAll('button');
    fireEvent.click(toggleBtns[1]);
    expect(screen.getByTestId('radical-hero-char').textContent).toBe('辶');
    expect((screen.getByTestId('radical-morph-slider') as HTMLInputElement).value).toBe('100');

    fireEvent.click(toggleBtns[0]);
    expect(screen.getByTestId('radical-hero-char').textContent).toBe('辵');
    expect((screen.getByTestId('radical-morph-slider') as HTMLInputElement).value).toBe('0');

    // Detective Mode 2 (Assemble) hides inline Hanzi spoilers before answer & allows undo after 1st pick
    fireEvent.click(screen.getByTestId('radicals-tab-detective'));
    fireEvent.click(screen.getByTestId('detective-start-assemble'));
    const clue = screen.getByTestId('detective-assemble-clue').textContent || '';
    expect(clue).not.toContain('女');
    expect(clue).not.toContain('子');

    fireEvent.click(screen.getByTestId('detective-asm-kou'));
    expect(screen.getByTestId('detective-assemble-undo')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('detective-assemble-undo'));
    expect(screen.queryByTestId('detective-assemble-undo')).toBeNull();
    unmount();
  });

  it('9. verifies 120+ Hanzi anatomy stroke mappings, multi-color SVG rendering, and interactive X-Ray inspector', async () => {
    expect(HANZI_ANATOMY_LIST.length).toBeGreaterThanOrEqual(120);

    const strokesPath = path.resolve(
      __dirname,
      '../../../../flashcards/assets/js/strokes-data.js'
    );
    const rawStrokes = fs.readFileSync(strokesPath, 'utf8');
    const win = window as unknown as {
      HANZI_STROKE_DATA?: Record<string, { strokes: string[]; medians: number[][][] }>;
    };
    const sandbox = { window: {} as typeof win };
    vm.runInNewContext(rawStrokes, sandbox);
    const strokeDb = sandbox.window.HANZI_STROKE_DATA || {};

    // Every offline-present character in HANZI_ANATOMY_LIST must cover 100% of strokes cleanly with distinct part colors
    let verifiedOfflineCount = 0;
    for (const entry of HANZI_ANATOMY_LIST) {
      if (entry.parts.length > 1) {
        const colors = new Set(entry.parts.map((p) => p.color));
        expect(colors.size, `${entry.char} should have distinct component colors`).toBe(
          entry.parts.length
        );
      }
      const data = strokeDb[entry.char];
      if (!data) continue;
      verifiedOfflineCount++;
      expect(entry.totalStrokes, `${entry.char} totalStrokes`).toBe(data.strokes.length);
      const flatIndices = entry.parts.flatMap((p) => p.strokeIndices);
      expect(new Set(flatIndices).size, `${entry.char} non-overlapping stroke indices`).toBe(
        flatIndices.length
      );
      const sorted = [...flatIndices].sort((a, b) => a - b);
      expect(sorted, `${entry.char} complete 0..N-1 stroke coverage`).toEqual(
        Array.from({ length: data.strokes.length }, (_, i) => i)
      );
    }
    expect(verifiedOfflineCount).toBeGreaterThanOrEqual(100);

    // Mount real MultiColorHanzi components with offline stroke data and verify multi-color stroke paths
    win.HANZI_STROKE_DATA = strokeDb;
    try {
      const sampleChars = ['好', '休', '河', '鲜', '茶', '国'];
      for (const ch of sampleChars) {
        const anatomy = getHanziAnatomy(ch);
        expect(anatomy).not.toBeNull();
        const { unmount: unmountGlyph } = render(
          <MultiColorHanzi char={ch} size={48} highlightRadicalId={anatomy?.parts[0]?.radicalId} />
        );
        const svg = screen.getByTestId(`multicolor-hanzi-${ch}`);
        expect(svg.getAttribute('data-multi-color')).toBe('true');
        const paths = Array.from(svg.querySelectorAll('path'));
        expect(paths.length).toBe(anatomy!.totalStrokes);
        const pathColors = new Set(paths.map((p) => p.getAttribute('fill')));
        expect(pathColors.size, `${ch} SVG strokes render multiple colors`).toBeGreaterThanOrEqual(2);
        unmountGlyph();
      }

      // Clicking a compound word card in X-Ray opens the interactive anatomy breakdown panel
      const { unmount } = renderRadicalsPage('/radicals?radical=shui');
      await waitFor(() => {
        expect(screen.getByTestId('radical-xray-count')).toBeInTheDocument();
      });
      const firstCardBtn = screen
        .getByTestId('radical-xray-section')
        .querySelector('[data-testid^="xray-card-"] button');
      expect(firstCardBtn).not.toBeNull();
      fireEvent.click(firstCardBtn!);
      expect(screen.getByTestId('xray-anatomy-panel')).toBeInTheDocument();
      unmount();
    } finally {
      delete win.HANZI_STROKE_DATA;
    }
  });

  it('10. supports all 201 Simplified (GF 0011-2009) radicals, 3-4 color multi-radical SVG paths, and 3-piece multi-color Alchemy mode', () => {
    expect(RADICALS_ALL_201).toHaveLength(201);
    const nums = new Set(RADICALS_ALL_201.map((r) => r.kangxiNumber));
    expect(nums.size).toBe(201);
    for (let k = 1; k <= 201; k++) {
      expect(nums.has(k), `Missing Simplified #${k}`).toBe(true);
    }
    // Includes the 2 official modern Simplified radicals (业, 龺) and drops the 15 Kangxi-only archaic ones
    expect(ALL_RADICAL_BY_ID['ye_work']?.char).toBe('业');
    expect(ALL_RADICAL_BY_ID['zhuo_dawn']?.char).toBe('龺');
    expect(ALL_RADICAL_BY_ID['chang_wine']).toBeUndefined();
    expect(ALL_RADICAL_BY_ID['yao_lines']).toBeUndefined();
    expect(ALL_RADICAL_BY_ID['yong']).toBeUndefined();

    // Validate all triple formulas have valid IDs and unique multisets
    expect(ALCHEMY_TRIPLE_FORMULAS.length).toBeGreaterThanOrEqual(15);
    expect(findTripleFormulaByIngredients('mu_wood', 'cao', 'ren')?.result).toBe('茶');
    for (const tri of ALCHEMY_TRIPLE_FORMULAS) {
      for (const ingId of tri.ingredients) {
        expect(ALL_RADICAL_BY_ID[ingId], `Invalid triple ingredient ${ingId}`).toBeDefined();
      }
    }

    // Verify 3-color (茶, 湖) & 4-color (照) MultiColorHanzi stroke rendering
    const strokesPath = path.resolve(
      __dirname,
      '../../../../flashcards/assets/js/strokes-data.js'
    );
    const sandbox = {
      window: {} as { HANZI_STROKE_DATA?: Record<string, { strokes: string[]; medians: number[][][] }> },
    };
    vm.runInNewContext(fs.readFileSync(strokesPath, 'utf8'), sandbox);
    const win = window as unknown as {
      HANZI_STROKE_DATA?: Record<string, { strokes: string[]; medians: number[][][] }>;
    };
    win.HANZI_STROKE_DATA = sandbox.window.HANZI_STROKE_DATA;
    try {
      for (const [ch, minColors] of [
        ['茶', 3],
        ['湖', 3],
        ['照', 4],
      ] as const) {
        const { unmount: unmountMulti } = render(<MultiColorHanzi char={ch} size={48} />);
        const svg = screen.getByTestId(`multicolor-hanzi-${ch}`);
        const uniqueColors = new Set(
          Array.from(svg.querySelectorAll('path')).map((p) => p.getAttribute('fill'))
        );
        expect(uniqueColors.size, `${ch} should have >= ${minColors} colors`).toBeGreaterThanOrEqual(
          minColors
        );
        unmountMulti();
      }
    } finally {
      delete win.HANZI_STROKE_DATA;
    }

    // UI: toggle 201 Giản thể, stroke filter, universal search across 201, and 3-piece Alchemy
    const { unmount } = renderRadicalsPage('/radicals');
    expect(screen.getByTestId('radicals-grid').querySelectorAll('button')).toHaveLength(60);

    fireEvent.click(screen.getByTestId('radicals-scope-all201'));
    expect(screen.getByTestId('radicals-grid').querySelectorAll('button')).toHaveLength(201);
    expect(screen.getByTestId('radicals-stroke-filter')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('stroke-filter-9+'));
    const highStrokeCount = screen.getByTestId('radicals-grid').querySelectorAll('button').length;
    expect(highStrokeCount).toBeGreaterThan(10);
    expect(highStrokeCount).toBeLessThan(40);

    // Search "nghiệp" finds 业 and "rồng" finds 龙 even when switching back to core60 scope
    fireEvent.click(screen.getByTestId('radicals-scope-core60'));
    fireEvent.change(screen.getByTestId('radicals-search-input'), { target: { value: 'nghiệp' } });
    expect(screen.getByTestId('radical-card-ye_work')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('radicals-search-input'), { target: { value: 'rồng' } });
    expect(screen.getByTestId('radical-card-long_dragon')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('radicals-search-input'), { target: { value: '' } });

    // Switch to 3-piece Alchemy: 艹 + 人 + 木 = 茶
    fireEvent.click(screen.getByTestId('radicals-tab-alchemy'));
    fireEvent.click(screen.getByTestId('alchemy-mode-3'));
    expect(screen.getByTestId('alchemy-slot-c')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('alchemy-ing-cao'));
    expect(screen.getByTestId('alchemy-ing-ren').getAttribute('data-compatible')).toBe('true');
    fireEvent.click(screen.getByTestId('alchemy-ing-ren'));
    expect(screen.getByTestId('alchemy-ing-mu_wood').getAttribute('data-compatible')).toBe('true');
    expect(screen.getByTestId('alchemy-ing-shui').getAttribute('data-dimmed')).toBe('true');
    fireEvent.click(screen.getByTestId('alchemy-ing-mu_wood'));
    expect(screen.getByTestId('alchemy-result-card').textContent).toContain('茶');
    const comboNames = screen.getByTestId('alchemy-result-combo-names').textContent || '';
    expect(comboNames).toContain('Thảo');
    expect(comboNames).toContain('Nhân');
    expect(comboNames).toContain('Mộc');
    unmount();
  });

  it('11. shows kid-friendly onboarding guide on first visit, persists "Đã hiểu" tick per user, and reopens via ? button', () => {
    // 1. First visit automatically shows the 4-step guide with checked "Đã hiểu" box
    const firstVisit = renderRadicalsPage('/radicals');
    const guide = screen.getByTestId('radicals-onboarding-guide');
    expect(guide).toBeInTheDocument();
    expect(guide.textContent).toContain('1. Bộ thủ & Biến hình');
    expect(guide.textContent).toContain('2. Soi từ nhiều màu');
    expect(guide.textContent).toContain('3. Ghép chữ 2–3 bộ');
    expect(guide.textContent).toContain('4. Thám tử & 201 Giản thể');

    // Enforce calm weight rule: zero font-bold / font-extrabold / font-black inside guide
    expect(guide.innerHTML).not.toMatch(/font-bold|font-extrabold|font-black/);

    const ackCheckbox = screen.getByTestId('radicals-guide-ack-checkbox');
    expect(ackCheckbox.getAttribute('aria-checked')).toBe('true');

    // 2. Untick checkbox + confirm -> closes now, does NOT persist permanent dismissal
    fireEvent.click(ackCheckbox);
    expect(ackCheckbox.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByTestId('radicals-guide-confirm-btn'));
    expect(screen.queryByTestId('radicals-onboarding-guide')).not.toBeInTheDocument();
    expect(loadRadicalsProgress(DEMO_USERS.student).guideDismissed).toBe(false);
    firstVisit.unmount();

    // 3. Revisit still opens guide; leaving tick checked + confirm persists dismissal
    const secondVisit = renderRadicalsPage('/radicals');
    expect(screen.getByTestId('radicals-onboarding-guide')).toBeInTheDocument();
    expect(screen.getByTestId('radicals-guide-ack-checkbox').getAttribute('aria-checked')).toBe(
      'true'
    );
    fireEvent.click(screen.getByTestId('radicals-guide-confirm-btn'));
    expect(screen.queryByTestId('radicals-onboarding-guide')).not.toBeInTheDocument();
    expect(loadRadicalsProgress(DEMO_USERS.student).guideDismissed).toBe(true);
    secondVisit.unmount();

    // 4. Subsequent visit stays clean (no popup), and ? button in topbar reopens it anytime
    const thirdVisit = renderRadicalsPage('/radicals');
    expect(screen.queryByTestId('radicals-onboarding-guide')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('radicals-guide-open-btn'));
    expect(screen.getByTestId('radicals-onboarding-guide')).toBeInTheDocument();
    thirdVisit.unmount();
  });

  it('12. covers 100% of unique flashcard Hanzi in multi-color anatomy (including 育) and removes duplicate char on extended cards', async () => {
    const fcDir = path.resolve(__dirname, '../../src/features/flashcards/data');
    const loFiles = fs.readdirSync(fcDir).filter((f) => /^lo\d+\.ts$/.test(f));
    const uniqueHanzi = new Set<string>();
    for (const file of loFiles) {
      const content = fs.readFileSync(path.join(fcDir, file), 'utf8');
      for (const m of content.matchAll(/word["']?\s*:\s*["']([^"']+)["']/g)) {
        for (const ch of Array.from(m[1])) {
          if (/[\u4e00-\u9fff]/.test(ch)) uniqueHanzi.add(ch);
        }
      }
    }
    expect(uniqueHanzi.size).toBeGreaterThanOrEqual(580);

    const strokesPath = path.resolve(
      __dirname,
      '../../../../flashcards/assets/js/strokes-data.js'
    );
    const sandbox = {
      window: {} as { HANZI_STROKE_DATA?: Record<string, { strokes: string[]; medians: number[][][] }> },
    };
    vm.runInNewContext(fs.readFileSync(strokesPath, 'utf8'), sandbox);
    const strokeData = sandbox.window.HANZI_STROKE_DATA!;

    for (const ch of uniqueHanzi) {
      const anat = getHanziAnatomy(ch);
      expect(anat, `Missing anatomy for flashcard Hanzi "${ch}"`).not.toBeNull();
      const expectedStrokes = strokeData[ch]?.strokes?.length ?? 0;
      expect(expectedStrokes, `Missing stroke data for "${ch}"`).toBeGreaterThan(0);

      const coveredIdx = new Set(anat!.parts.flatMap((p) => p.strokeIndices));
      for (let i = 0; i < expectedStrokes; i++) {
        expect(coveredIdx.has(i), `Missing stroke #${i} in "${ch}"`).toBe(true);
      }
    }

    // Verify 育 (previously black companion in 体育) renders 3 distinct colors in MultiColorHanzi
    const win = window as unknown as {
      HANZI_STROKE_DATA?: Record<string, { strokes: string[]; medians: number[][][] }>;
    };
    win.HANZI_STROKE_DATA = strokeData;
    try {
      const { unmount: unmountYu } = render(<MultiColorHanzi char="育" size={32} />);
      const svgYu = screen.getByTestId('multicolor-hanzi-育');
      const colorsYu = new Set(
        Array.from(svgYu.querySelectorAll('path')).map((p) => p.getAttribute('fill'))
      );
      expect(colorsYu.size).toBeGreaterThanOrEqual(3);
      unmountYu();
    } finally {
      delete win.HANZI_STROKE_DATA;
    }

    // Verify extended cards (e.g. 高) do not duplicate the Hanzi text beneath the calligraphic seal tile
    const { unmount } = renderRadicalsPage('/radicals');
    fireEvent.click(screen.getByTestId('radicals-guide-confirm-btn'));
    fireEvent.click(screen.getByTestId('radicals-scope-all201'));
    const gaoCard = screen.getByTestId('radical-card-gao_tall');
    const gaoMatches = gaoCard.textContent?.match(/高/g) ?? [];
    expect(gaoMatches.length).toBeLessThanOrEqual(1);
    expect(gaoCard.textContent).toContain('Cao');
    expect(gaoCard.textContent).toContain('Cao vút');

    // Core pictograph card (人) keeps its bottom Hanzi label beneath its art illustration
    const renCard = screen.getByTestId('radical-card-ren');
    expect(renCard.textContent).toContain('人');

    // Combination names ("Kết hợp: Thảo + Nhân + Mộc", "Đầu + Tư + Nhục") appear in preview & vault inspector
    await waitFor(() => {
      expect(screen.getByTestId('radical-xray-count')).toBeInTheDocument();
    });
    const xraySection = screen.getByTestId('radical-xray-section');
    expect(xraySection.textContent).toContain('Thảo');
    expect(xraySection.textContent).toContain('Nhân');
    expect(xraySection.textContent).toContain('Mộc');

    fireEvent.click(screen.getByTestId('xray-open-vault-btn'));
    fireEvent.change(screen.getByTestId('xray-vault-search'), { target: { value: 'Thể dục' } });
    const tiyuVaultBtn = screen
      .getByTestId('xray-vault-grid')
      .querySelector('[data-testid^="xray-vault-card-"] button');
    expect(tiyuVaultBtn).not.toBeNull();
    fireEvent.click(tiyuVaultBtn!);
    const yuComboText = screen.getByTestId('xray-combo-label-育').textContent || '';
    expect(yuComboText).toContain('Đầu');
    expect(yuComboText).toContain('Tư');
    expect(yuComboText).toContain('Nhục');
    unmount();
  });

  it('13. enforces Chinese-Vietnamese pedagogical accuracy (zero bộ phận fallbacks, accurate radicalIds, Yue vs Rou, clean glyphs, concise 201 labels)', async () => {
    const fcDir = path.resolve(__dirname, '../../src/features/flashcards/data');
    const loFiles = fs.readdirSync(fcDir).filter((f) => /^lo\d+\.ts$/.test(f));
    const uniqueHanzi = new Set<string>();
    for (const file of loFiles) {
      const content = fs.readFileSync(path.join(fcDir, file), 'utf8');
      for (const m of content.matchAll(/word["']?\s*:\s*["']([^"']+)["']/g)) {
        for (const ch of Array.from(m[1])) {
          if (/[\u4e00-\u9fff]/.test(ch)) uniqueHanzi.add(ch);
        }
      }
    }

    for (const ch of uniqueHanzi) {
      const anat = getHanziAnatomy(ch);
      expect(anat, `Missing anatomy for "${ch}"`).not.toBeNull();
      for (const part of anat!.parts) {
        expect(part.meaningVi, `Fallback "bộ phận" on ${ch}:${part.glyph}`).not.toContain(
          'bộ phận'
        );
        expect(part.glyph, `Non-Hanzi glyph "${part.glyph}" in ${ch}`).not.toMatch(
          /[a-zA-Z()+\s朩]/
        );
        if (part.isVariantForm) {
          expect(part.baseForm, `Redundant baseForm on ${ch}:${part.glyph}`).not.toBe(part.glyph);
        }
      }
    }

    // Wrong radicalId regression checks
    for (const ch of ['冰', '冷', '凉']) {
      const p0 = getHanziAnatomy(ch)!.parts[0];
      expect(p0.radicalId).toBe('bing_ice');
      expect(getHanziPartName(p0, false)).toBe('Băng');
    }
    for (const ch of ['湖', '做', '蝴']) {
      const guPart = getHanziAnatomy(ch)!.parts.find((p) => p.glyph === '古');
      expect(guPart, `Expected 古 part in ${ch}`).toBeDefined();
      expect(getHanziPartName(guPart!, false)).toBe('Cổ');
    }
    expect(getHanziPartName(getHanziAnatomy('椅')!.parts.find((p) => p.glyph === '可')!, false)).toBe('Khả');
    expect(getHanziPartName(getHanziAnatomy('澡')!.parts.find((p) => p.glyph === '品')!, false)).toBe('Phẩm');
    expect(getHanziPartName(getHanziAnatomy('爱')!.parts.find((p) => p.glyph === '友')!, false)).toBe('Hữu');

    for (const ch of ['视', '礼']) {
      expect(getHanziAnatomy(ch)!.parts[0].radicalId).toBe('shi_spirit');
    }

    // 月 (moon/time) vs ⺼/肉 (flesh/body)
    for (const ch of ['期', '服']) {
      const yuePart = getHanziAnatomy(ch)!.parts.find((p) => p.glyph === '月');
      expect(yuePart?.radicalId).toBe('yue');
    }
    for (const ch of ['育', '胜', '有']) {
      const rouPart = getHanziAnatomy(ch)!.parts.find((p) => p.glyph === '月');
      expect(rouPart?.radicalId).toBe('rou');
    }

    // Standalone pictograph & Tea 木 check
    expect(getHanziAnatomy('气')!.parts).toHaveLength(1);
    expect(getHanziAnatomy('气')!.parts[0].radicalId).toBe('qi_air');
    expect(getHanziAnatomy('茶')!.parts.map((p) => p.glyph)).toContain('木');

    // Concise 201 labels & Simplified examples
    for (const r of RADICALS_ALL_201) {
      const short = r.meaningVi.split(',')[0].trim();
      expect(short.length, `Long radical label on ${r.id}: "${short}"`).toBeLessThanOrEqual(12);
    }
    expect(ALL_RADICAL_BY_ID.dou_fight.variants).not.toContain('斗');
    expect(RADICAL_BY_ID.er.examples.map((e) => e.word)).not.toContain('听');
    expect(RADICAL_BY_ID.bei.examples.map((e) => e.word)).not.toContain('买');
    expect(RADICAL_BY_ID.chuo.variantNoteVi).toContain('Quai xước');
    expect(RADICAL_BY_ID.yi.variantNoteVi).not.toContain('Y bổ');
    expect(RADICAL_BY_ID.shi_spirit.variantNoteVi).not.toContain('Thị bổ');
    expect(RADICAL_BY_ID.yan.variantNoteVi).not.toContain('Ngôn gập');

    // Phonetic cue preserved in vault inspector ("âm ...") + Sino-Vietnamese shown on 201 core cards
    const { unmount } = renderRadicalsPage('/radicals?radical=nv');
    fireEvent.click(screen.getByTestId('radicals-guide-confirm-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('radical-xray-count')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('xray-open-vault-btn'));
    fireEvent.change(screen.getByTestId('xray-vault-search'), { target: { value: 'Cô ấy' } });
    const taBtn = screen
      .getByTestId('xray-vault-grid')
      .querySelector('[data-testid^="xray-vault-card-"] button');
    expect(taBtn).not.toBeNull();
    fireEvent.click(taBtn!);
    const taVaultInspector = screen
      .getByTestId('xray-vault-modal')
      .querySelector('[data-testid^="xray-vault-anatomy-"]');
    expect(taVaultInspector).not.toBeNull();
    expect(taVaultInspector!.textContent).toContain('âm tā');

    fireEvent.click(screen.getByTestId('xray-vault-close-btn'));
    fireEvent.click(screen.getByTestId('radicals-scope-all201'));
    expect(screen.getByTestId('radical-card-shi_food').textContent).toContain('Thực');
    unmount();
  });
});
