import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Snowflake, Bomb, Zap, Volume2, Sparkles, Check, Lightbulb } from 'lucide-react';
import { getDifficultyConfig } from '../../arena/difficultyEngine';
import { getLocalizedTierName } from '../../arena/arenaI18n';
import { useI18n } from '@/i18n';
import {
  buildStraightRayPath,
  findBoardHintCell,
  isAdjacentCell,
  isSameRayContinuation,
} from '../../arena/wordCrushEngine';
import { formatCueLabel } from '../../arena/wordVisuals';
import { playTileDragNote, playWordPronunciation } from '../../services/audioService';
import { WordCueArt } from '../common/WordCueArt';
import type { CrushTile, WordCrushBoardState } from '../../arena/types';

function getConciseCueMeaning(meaning: string): string {
  const normalized = formatCueLabel(meaning)
    .replace(/\s*\.{2,}\s*|\s*…\s*/g, ' ')
    .replace(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[,:;.\s]+$/, '')
    .trim();
  if (!normalized) return '';
  const firstClause =
    normalized.length <= 22
      ? normalized
      : normalized.split(/[,;–—(\/]/)[0]?.trim() || normalized;
  const cleaned = firstClause.replace(/[,:;.\s]+$/, '').trim();
  if (cleaned.length <= 22) return cleaned;

  const words = cleaned.split(/\s+/);
  let acc = '';
  for (const word of words) {
    const candidate = acc ? `${acc} ${word}` : word;
    if (candidate.length > 22) break;
    acc = candidate;
  }
  return (acc || cleaned.slice(0, 22)).replace(/[,:;.\s]+$/, '').trim();
}

interface WordCrushBoardProps {
  board: WordCrushBoardState;
  combo: number;
  disabled?: boolean;
  compactClues?: boolean;
  onSubmitPath: (path: Array<{ row: number; col: number }>) => void;
  onCursorCellChange?: (pos: { row: number; col: number }) => void;
  oppCursor?: { row: number; col: number } | null;
  sabotage?: { kind: 'mist' | 'freeze'; fromName: string; untilMs: number } | null;
  flashHint?: { ok: boolean; text: string } | null;
}

interface FlashOverlayState {
  seed: number;
  color: string;
  cells: Map<string, string>;
  path: Array<{ row: number; col: number }>;
  hanzi: string;
  pinyin: string;
  meaning: string;
}

export const WordCrushBoard: React.FC<WordCrushBoardProps> = ({
  board,
  combo,
  disabled = false,
  compactClues = false,
  onSubmitPath,
  onCursorCellChange,
  oppCursor,
  sabotage,
  flashHint,
}) => {
  const { lang, tr } = useI18n();
  const cfg = getDifficultyConfig(board.difficulty);
  const [activePath, setActivePath] = useState<Array<{ row: number; col: number }>>([]);
  const [dragOrigin, setDragOrigin] = useState<{ row: number; col: number } | null>(null);
  const [flashOverlay, setFlashOverlay] = useState<FlashOverlayState | null>(null);
  const [invalidDragFlash, setInvalidDragFlash] = useState(false);
  const [hintCharges, setHintCharges] = useState(1);
  const [hintCellKey, setHintCellKey] = useState<string | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invalidFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activePathRef = useRef<Array<{ row: number; col: number }>>([]);
  const didDragMoveRef = useRef<boolean>(false);
  const lastHoverCellRef = useRef<string>('');
  const lastFoundCountRef = useRef<number>(0);

  const updateActivePath = useCallback((next: Array<{ row: number; col: number }>) => {
    activePathRef.current = next;
    setActivePath(next);
  }, []);

  const solvedCellMap = useMemo(() => {
    const map = new Map<string, { tonedChar: string; color: string }>();
    for (const target of board.targets) {
      if (!target.found) continue;
      target.path.forEach((p, idx) => {
        map.set(`${p.row}:${p.col}`, {
          tonedChar: target.tonedChars[idx] || '',
          color: target.highlightColor,
        });
      });
    }
    return map;
  }, [board.targets]);

  const foundCount = useMemo(
    () => board.targets.filter((t) => t.found).length,
    [board.targets]
  );

  useEffect(() => {
    if (foundCount > lastFoundCountRef.current && foundCount % 2 === 0) {
      setHintCharges((c) => Math.min(3, c + 1));
    }
    lastFoundCountRef.current = foundCount;
  }, [foundCount]);

  useEffect(() => {
    updateActivePath([]);
    setDragOrigin(null);
    lastHoverCellRef.current = '';
    didDragMoveRef.current = false;
  }, [board.seed, updateActivePath]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      if (invalidFlashTimerRef.current) clearTimeout(invalidFlashTimerRef.current);
    };
  }, []);

  const triggerHintLantern = () => {
    if (disabled || hintCharges <= 0) return;
    const hint = findBoardHintCell(board);
    if (!hint) return;
    setHintCharges((c) => Math.max(0, c - 1));
    setHintCellKey(`${hint.row}:${hint.col}`);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHintCellKey(null), 3500);
  };

  const selectedKeys = useMemo(
    () => new Set(activePath.map((p) => `${p.row}:${p.col}`)),
    [activePath]
  );

  const formedPlain = useMemo(
    () => activePath.map((p) => board.tiles[p.row]?.[p.col]?.char || '').join('').toUpperCase(),
    [activePath, board.tiles]
  );

  const exactUnfoundTarget = useMemo(
    () => board.targets.find((t) => !t.found && t.plainKey === formedPlain) || null,
    [board.targets, formedPlain]
  );

  const triggerSubmit = useCallback(
    (pathToCommit: Array<{ row: number; col: number }>) => {
      if (disabled || pathToCommit.length < 2) {
        updateActivePath([]);
        setDragOrigin(null);
        return;
      }

      const formed = pathToCommit
        .map((p) => board.tiles[p.row]?.[p.col]?.char || '')
        .join('')
        .toUpperCase();
      const matched = board.targets.find((t) => !t.found && t.plainKey === formed) || null;

      if (matched) {
        const cellsMap = new Map<string, string>();
        pathToCommit.forEach((p, idx) => {
          const toned = matched.tonedChars[idx] || board.tiles[p.row]?.[p.col]?.tonedChar || '';
          cellsMap.set(`${p.row}:${p.col}`, toned);
        });
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        setFlashOverlay({
          seed: board.seed,
          color: matched.highlightColor,
          cells: cellsMap,
          path: pathToCommit,
          hanzi: matched.hanzi,
          pinyin: matched.pinyin,
          meaning: matched.meaning,
        });
        flashTimerRef.current = setTimeout(() => {
          setFlashOverlay(null);
        }, 920);
      }

      onSubmitPath(pathToCommit);
      updateActivePath([]);
      setDragOrigin(null);
    },
    [board.seed, board.targets, board.tiles, disabled, onSubmitPath, updateActivePath]
  );

  const handleTileTapOrStart = (row: number, col: number) => {
    if (disabled) return;
    const tile = board.tiles[row]?.[col];
    if (!tile || tile.hidden || solvedCellMap.has(`${row}:${col}`)) return;

    // 1. Start drag origin
    didDragMoveRef.current = false;
    lastHoverCellRef.current = `${row}:${col}`;
    setDragOrigin({ row, col });
    onCursorCellChange?.({ row, col });

    const cur = activePathRef.current;

    // 2. Support tap-each-tile along straight ray or winding 8-way chain
    if (cur.length === 0) {
      playTileDragNote(0);
      updateActivePath([{ row, col }]);
      return;
    }

    const idx = cur.findIndex((p) => p.row === row && p.col === col);
    if (idx >= 0) {
      // Tapping last tile again commits, tapping previous trims
      if (idx === cur.length - 1 && cur.length >= 2) {
        triggerSubmit(cur);
      } else if (idx === cur.length - 2) {
        updateActivePath(cur.slice(0, -1));
      }
      return;
    }

    const canChain = board.allowWinding
      ? isAdjacentCell(cur[cur.length - 1], { row, col }, board.allowDiagonal)
      : isSameRayContinuation(cur, { row, col }, board.allowDiagonal);

    if (canChain) {
      const next = [...cur, { row, col }];
      playTileDragNote(next.length - 1);
      const nextFormed = next
        .map((p) => board.tiles[p.row]?.[p.col]?.char || '')
        .join('')
        .toUpperCase();
      const autoMatch = board.targets.find((t) => !t.found && t.plainKey === nextFormed);
      if (autoMatch) {
        triggerSubmit(next);
      } else {
        updateActivePath(next);
      }
      return;
    }

    // Clicked elsewhere -> start fresh selection
    playTileDragNote(0);
    updateActivePath([{ row, col }]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrigin || disabled) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const cellBtn = el?.closest?.('[data-wc-cell]') as HTMLElement | null;
    if (!cellBtn) return;
    const row = Number(cellBtn.getAttribute('data-row'));
    const col = Number(cellBtn.getAttribute('data-col'));
    if (Number.isNaN(row) || Number.isNaN(col)) return;

    const hoverKey = `${row}:${col}`;
    if (board.allowDiagonal && board.size >= 7 && hoverKey !== lastHoverCellRef.current) {
      const rect = cellBtn.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const normX = Math.abs(e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        const normY = Math.abs(e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        if (normX > 0.84 && normY > 0.84) return;
      }
    }
    if (lastHoverCellRef.current === hoverKey) return; // 60fps mobile optimization: skip duplicate 120Hz sub-pixel events
    lastHoverCellRef.current = hoverKey;
    if (hoverKey !== `${dragOrigin.row}:${dragOrigin.col}`) {
      didDragMoveRef.current = true;
    }
    onCursorCellChange?.({ row, col });

    const cur = activePathRef.current;

    if (board.allowWinding && cur.length > 0) {
      const existingIdx = cur.findIndex((p) => p.row === row && p.col === col);
      if (existingIdx >= 0 && existingIdx === cur.length - 2) {
        updateActivePath(cur.slice(0, -1));
        return;
      }
      const last = cur[cur.length - 1];
      if (
        existingIdx < 0 &&
        !board.tiles[row]?.[col]?.hidden &&
        !solvedCellMap.has(hoverKey) &&
        isAdjacentCell(last, { row, col }, board.allowDiagonal)
      ) {
        const next = [...cur, { row, col }];
        playTileDragNote(next.length - 1);
        updateActivePath(next);
        return;
      }
      if (cur.length > 2) return;
    }

    const ray = buildStraightRayPath(dragOrigin, { row, col }, board.allowDiagonal);
    if (!ray) return;
    const cleanRay = ray.filter(
      (p) => !board.tiles[p.row]?.[p.col]?.hidden && !solvedCellMap.has(`${p.row}:${p.col}`)
    );
    if (cleanRay.length === ray.length) {
      if (ray.length > cur.length) {
        playTileDragNote(ray.length - 1);
      }
      updateActivePath(ray);
    }
  };

  const handlePointerEnd = useCallback(() => {
    if (!dragOrigin) return;
    const currentPath = activePathRef.current;
    const didDrag = didDragMoveRef.current;
    lastHoverCellRef.current = '';
    didDragMoveRef.current = false;
    setDragOrigin(null);

    if (currentPath.length >= 2) {
      const currentFormed = currentPath
        .map((p) => board.tiles[p.row]?.[p.col]?.char || '')
        .join('')
        .toUpperCase();
      const autoMatch = board.targets.find((t) => !t.found && t.plainKey === currentFormed);
      if (autoMatch) {
        triggerSubmit(currentPath);
        return;
      }
      if (didDrag) {
        updateActivePath([]);
        setInvalidDragFlash(true);
        if (invalidFlashTimerRef.current) clearTimeout(invalidFlashTimerRef.current);
        invalidFlashTimerRef.current = setTimeout(() => setInvalidDragFlash(false), 650);
      }
    } else if (didDrag) {
      updateActivePath([]);
    }
  }, [board.targets, board.tiles, dragOrigin, triggerSubmit, updateActivePath]);

  useEffect(() => {
    if (!dragOrigin) return;
    const onWindowPointerEnd = () => {
      handlePointerEnd();
    };
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    return () => {
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
    };
  }, [dragOrigin, handlePointerEnd]);

  const buildSvgLine = (path: Array<{ row: number; col: number }>) => {
    if (path.length === 0) return '';
    if (path.length === 1) {
      const x = ((path[0].col + 0.5) / board.size) * 100;
      const y = ((path[0].row + 0.5) / board.size) * 100;
      return `${x},${y} ${x + 0.01},${y + 0.01}`;
    }
    return path
      .map((p) => {
        const x = ((p.col + 0.5) / board.size) * 100;
        const y = ((p.row + 0.5) / board.size) * 100;
        return `${x},${y}`;
      })
      .join(' ');
  };

  const renderTileBadge = (tile: CrushTile) => {
    if (tile.special === 'ice' && tile.iceHits > 0) {
      return (
        <span className="absolute top-0.5 right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-sky-400 text-[7px] text-white shadow-xs sm:h-3.5 sm:w-3.5">
          <Snowflake className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
        </span>
      );
    }
    if (tile.special === 'bomb') {
      return (
        <span className="absolute top-0.5 right-0.5 flex h-3 min-w-[13px] items-center justify-center rounded-full bg-rose-500 px-0.5 text-[7.5px] font-black leading-none text-white shadow-xs sm:h-3.5 sm:min-w-[15px]">
          <Bomb className="mr-0.5 h-2 w-2" />
          {tile.bombFuse}
        </span>
      );
    }
    if (tile.special === 'lightning') {
      return (
        <span className="absolute top-0.5 right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow-xs sm:h-3.5 sm:w-3.5">
          <Zap className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
        </span>
      );
    }
    if (tile.special === 'gold') {
      return (
        <span className="absolute top-0.5 right-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-yellow-300 text-amber-950 shadow-xs sm:h-3.5 sm:w-3.5">
          <Sparkles className="h-2 w-2" />
        </span>
      );
    }
    return null;
  };

  const activeSvgPoints = buildSvgLine(activePath);
  const boardFlashOverlay =
    flashOverlay && flashOverlay.seed === board.seed ? flashOverlay : null;
  const flashSvgPoints = boardFlashOverlay ? buildSvgLine(boardFlashOverlay.path) : '';
  const pillStrokeWidth = Math.max(7.2, 74 / board.size);
  const hideMeaningUntilFound = board.difficulty >= 4;
  const obscureImageUntilFound = board.difficulty >= 4;
  const isFeverMode = combo >= 4;
  const sabotageActive = Boolean(sabotage && sabotage.untilMs > Date.now());

  return (
    <div
      data-fever={isFeverMode ? '1' : '0'}
      className={`mx-auto flex w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 bg-gradient-to-b from-[#0D5668] via-[#0B4959] to-[#083A48] transition-all duration-300 ${
        isFeverMode
          ? 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.55)] ring-2 ring-amber-300/80'
          : 'border-[#0F5E72] shadow-[0_12px_32px_rgba(8,56,70,0.38)]'
      }`}
    >
      {/* TOP ILLUSTRATION PANEL (WordCueArt Illustrations & Tier 4-5 Silhouettes) */}
      <div className="border-b-4 border-[#06323F] bg-[#FFFDF8] px-3 py-3 sm:px-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-black uppercase tracking-wide text-[#083846]">
              {tr(
                `Hình gợi ý (${board.targets.filter((t) => !t.found).length} từ còn lại)`,
                `Picture Clues (${board.targets.filter((t) => !t.found).length} left)`
              )}
            </span>
            {isFeverMode && (
              <span
                data-testid="wordcrush-fever-badge"
                className="animate-pulse rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-[10px] font-black text-red-950 shadow-xs"
              >
                {tr('🔥 HỎA LỰC ×1.5', '🔥 FEVER ×1.5')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="wordcrush-hint-btn"
              disabled={disabled || hintCharges <= 0}
              onClick={triggerHintLantern}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold transition-all ${
                hintCharges > 0
                  ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 shadow-2xs'
                  : 'border-stone-200 bg-stone-100 text-stone-400 cursor-not-allowed'
              }`}
            >
              <Lightbulb className="h-3 w-3 text-amber-500" />
              {tr(`Gợi ý (${hintCharges})`, `Hint (${hintCharges})`)}
            </button>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${cfg.chipColor}`}>
              {cfg.badgeEmoji} {getLocalizedTierName(cfg.tier, lang, cfg.nameVi)} · ×{cfg.multiplier}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {board.targets.map((target) => {
            const hideMeaning = hideMeaningUntilFound && !target.found;
            const silhouetteMode = obscureImageUntilFound && !target.found;
            return (
              <div
                key={target.id}
                data-testid={`wc-picture-card-${target.id}`}
                data-wc-found={target.found ? '1' : '0'}
                className={`relative flex flex-col items-center justify-between rounded-2xl border p-1.5 text-center transition-all duration-300 ${
                  target.found
                    ? `bg-gradient-to-b ${target.visualBgClass} scale-[0.98] ring-2 ring-emerald-400 shadow-xs`
                    : target.isSpangram
                    ? 'border-amber-300 bg-[#FEF3C7]/65 shadow-2xs hover:border-amber-400'
                    : 'border-[#E6D5B8] bg-[#FFFDF8] shadow-2xs hover:border-sky-300 hover:bg-sky-50/40'
                }`}
              >
                {target.found ? (
                  <span className="absolute top-1 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                ) : target.isSpangram ? (
                  <span className="absolute top-1 left-1 z-10 rounded-full bg-amber-400 px-1.5 py-0.5 text-[8px] font-black text-red-950 shadow-2xs">
                    {tr('👑 Chủ đề', '👑 Theme')}
                  </span>
                ) : target.isWeakSrs ? (
                  <span className="absolute top-1 left-1 z-10 rounded-full bg-rose-500 px-1.5 py-0.5 text-[8px] font-black text-white shadow-2xs">
                    🎯 +25%
                  </span>
                ) : null}

                <div className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-[#E6D5B8]/80 bg-[#FFFDF8] p-1 ${compactClues ? 'h-14 sm:h-24' : 'h-20 sm:h-24'}`}>
                  <WordCueArt
                    word={{
                      id: target.id,
                      hanzi: target.hanzi,
                      pinyin: target.pinyin,
                      meaning: target.meaning,
                      meaningEn: target.meaningEn,
                      imageUrl: target.imageUrl,
                      visualEmoji: target.visualEmoji,
                    }}
                    silhouette={silhouetteMode}
                    found={target.found}
                    size="md"
                    className={`h-full w-full ${compactClues ? 'max-h-[50px] max-w-[50px] sm:max-h-[84px] sm:max-w-[84px]' : 'max-h-[74px] max-w-[74px] sm:max-h-[84px] sm:max-w-[84px]'}`}
                  />
                </div>

                <div className="mt-1 w-full min-w-0">
                  <p className="line-clamp-2 text-[11px] font-extrabold leading-tight text-stone-800">
                    {hideMeaning
                      ? tr('Đoán bóng hình', 'Mystery silhouette')
                      : getConciseCueMeaning(
                          lang === 'en' ? target.meaningEn || target.meaning : target.meaning
                        )}
                  </p>
                  {target.found ? (
                    <>
                      <p className="font-mono text-[10px] font-black leading-tight text-emerald-700">
                        {target.pinyin}
                      </p>
                      <p className="font-hanzi text-xs font-bold leading-tight text-stone-800">
                        {target.hanzi}
                      </p>
                    </>
                  ) : cfg.tier === 1 ? (
                    <p className="font-mono text-[9.5px] font-bold leading-tight text-[#0E5A6D]">
                      {target.plainKey} ({target.plainChars.length})
                    </p>
                  ) : cfg.tier === 2 ? (
                    <p className="font-mono text-[9px] font-bold leading-tight text-stone-500">
                      {target.plainChars.length} {tr('chữ cái', 'letters')}
                    </p>
                  ) : (
                    <p className="font-mono text-[9px] font-bold leading-tight text-amber-700">
                      {board.allowWinding
                        ? tr('Uốn 8 hướng', '8-way curve')
                        : tr('Nối 8 hướng', '8-way line')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  data-watchdog-ignore-action="1"
                  onClick={() => playWordPronunciation(target.hanzi, target.audioUrl)}
                  aria-label={tr('Nghe phát âm', 'Play pronunciation')}
                  className="mt-1 flex h-7 w-7 items-center justify-center rounded-full bg-sky-100 text-[#0E5A6D] hover:bg-sky-200"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* LIVE SELECTION RIBBON + FLASH TONE BANNER */}
      <div className="px-3 pt-2.5 sm:px-4">
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 text-white backdrop-blur-xs transition-colors ${
            invalidDragFlash
              ? 'border-amber-300/60 bg-rose-500/25'
              : 'border-white/15 bg-white/10'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase text-cyan-200">
              {tr('Đang chọn:', 'Selected:')}
            </span>
            <span
              data-testid="wordcrush-formed-hanzi"
              className={`font-mono text-lg font-black tracking-widest ${
                exactUnfoundTarget ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {formedPlain || '—'}
            </span>
            {exactUnfoundTarget && (
              <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-black text-white">
                ✓ {exactUnfoundTarget.pinyin}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {combo > 1 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-black text-red-950">
                <Flame className="h-3.5 w-3.5" />×{combo}
              </span>
            )}
            {activePath.length > 0 && (
              <button
                type="button"
                onClick={() => updateActivePath([])}
                className="rounded-xl bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
              >
                {tr('Bỏ chọn', 'Clear')}
              </button>
            )}
          </div>
        </div>

        {/* Bright Toned Pinyin Flash Banner right upon match */}
        {flashOverlay && (
          <div
            data-testid="wordcrush-toned-flash-banner"
            className="animate-spring-pop mt-2 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 px-3 py-1.5 text-center text-xs font-black text-stone-950 shadow-md"
          >
            <span>{tr('✨ Đúng rồi!', '✨ Match!')}</span>
            <span className="font-mono text-sm uppercase tracking-wide text-red-900">
              {flashOverlay.pinyin}
            </span>
            <span className="font-hanzi text-base text-red-950">{flashOverlay.hanzi}</span>
            <span>({getConciseCueMeaning(flashOverlay.meaning)})</span>
          </div>
        )}

        {!flashOverlay && flashHint && (
          <div
            className={`mt-2 rounded-xl px-3 py-1 text-center text-xs font-extrabold ${
              flashHint.ok ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
            }`}
          >
            {flashHint.text}
          </div>
        )}

        {!flashOverlay && !flashHint && invalidDragFlash && (
          <div className="mt-2 rounded-xl bg-amber-400/20 px-3 py-1 text-center text-[11px] font-bold text-amber-100">
            {tr('Chưa khớp từ gợi ý — kéo thử đường khác nhé!', 'Not a target word — try another path!')}
          </div>
        )}
      </div>

      {/* BOTTOM UNTONED PINYIN ALPHABET GRID (Deep Teal Grid with Persistent Colored Capsule Pills) */}
      <div className="p-3 sm:p-4">
        <div
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="relative mx-auto aspect-square w-full max-w-[440px] select-none touch-none rounded-2xl border border-cyan-300/25 bg-[#0A4150]/85 p-1.5 shadow-inner"
        >
          {/* SVG Persistent Capsule Pills + Active/Flash Ray Overlay (z-10 behind z-20 crisp white letters) */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-1.5 z-10 h-[calc(100%-0.75rem)] w-[calc(100%-0.75rem)]"
          >
            {board.targets
              .filter((t) => t.found && t.path.length >= 2)
              .map((t) => {
                const pts = buildSvgLine(t.path);
                return (
                  <g key={`cap-${t.id}`}>
                    <polyline
                      data-wc-capsule="1"
                      data-testid={`wc-capsule-${t.id}`}
                      points={pts}
                      fill="none"
                      stroke={t.highlightColor}
                      strokeWidth={pillStrokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.88"
                    />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke="#073442"
                      strokeWidth={Math.max(3.6, pillStrokeWidth - 1.5)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.46"
                    />
                  </g>
                );
              })}
            {flashSvgPoints && boardFlashOverlay && (
              <polyline
                points={flashSvgPoints}
                fill="none"
                stroke={boardFlashOverlay.color}
                strokeWidth={pillStrokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.82"
              />
            )}
            {activeSvgPoints && (
              <polyline
                points={activeSvgPoints}
                fill="none"
                stroke={exactUnfoundTarget ? '#10B981' : '#F59E0B'}
                strokeWidth={pillStrokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.72"
              />
            )}
          </svg>

          <div
            className="relative z-20 grid h-full w-full gap-[2px]"
            style={{
              gridTemplateColumns: `repeat(${board.size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${board.size}, minmax(0, 1fr))`,
            }}
          >
            {board.tiles.flat().map((tile) => {
              const key = `${tile.row}:${tile.col}`;
              const tonedFlashChar = boardFlashOverlay?.cells.get(key);
              const isFlashing = Boolean(tonedFlashChar);
              const solvedInfo = solvedCellMap.get(key);
              const isSolved = Boolean(tile.hidden || solvedInfo);
              const isSelected = selectedKeys.has(key);
              const isHinted = hintCellKey === key && !isSolved;
              const isOppCursor =
                oppCursor && oppCursor.row === tile.row && oppCursor.col === tile.col && !isSolved;

              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={disabled || isSolved}
                  data-wc-cell="1"
                  data-row={tile.row}
                  data-col={tile.col}
                  data-hidden="0"
                  data-solved={isSolved ? '1' : '0'}
                  data-hint={isHinted ? '1' : undefined}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleTileTapOrStart(tile.row, tile.col);
                  }}
                  className={`relative flex items-center justify-center rounded-md border font-mono font-black transition-all duration-200 ${
                    board.size >= 9
                      ? 'text-sm sm:text-base'
                      : board.size === 8
                      ? 'text-base sm:text-lg'
                      : 'text-lg sm:text-xl'
                  } ${
                    isFlashing
                      ? 'animate-pinyin-flash border-amber-300 bg-amber-300/25 text-yellow-200 ring-2 ring-amber-300'
                      : isSolved
                      ? 'pointer-events-none border-cyan-200/10 bg-transparent text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]'
                      : isSelected
                      ? 'border-amber-200/80 bg-transparent text-white scale-[1.03] drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]'
                      : isHinted
                      ? 'animate-pulse border-amber-300 bg-amber-400/35 text-amber-100 ring-2 ring-amber-300'
                      : isOppCursor
                      ? 'border-sky-300 bg-sky-400/25 text-sky-100 ring-2 ring-sky-300/80'
                      : 'border-cyan-200/15 bg-[#0F5568]/65 text-white hover:bg-[#146B82]/80'
                  }`}
                >
                  {!isSolved && !isFlashing && renderTileBadge(tile)}
                  <span>{tonedFlashChar || solvedInfo?.tonedChar || (isSolved ? tile.tonedChar : tile.char)}</span>
                </button>
              );
            })}
          </div>
          {sabotageActive && sabotage && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-sky-900/35 backdrop-blur-[1.5px]">
              <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-black text-sky-900 shadow-lg">
                {sabotage.kind === 'freeze' ? tr('❄️ Đóng băng', '❄️ Frozen') : tr('🌫️ Mây mù', '🌫️ Mist')} {tr('từ', 'from')} {sabotage.fromName}!
              </span>
            </div>
          )}
        </div>

        <p className="mt-2 text-center text-[11px] font-semibold text-cyan-100/85">
          {tr(
            `Chạm từng chữ cái hoặc kéo ${board.allowWinding ? 'uốn khúc ' : 'thẳng '}(${
              board.allowDiagonal ? '8 hướng cả đường chéo' : 'ngang / dọc'
            }) để nối từ Pinyin không dấu — đúng sẽ hiện thanh điệu & giữ màu đánh dấu!`,
            `Tap letters or drag ${board.allowWinding ? 'a winding path ' : 'in a straight line '}(${
              board.allowDiagonal ? '8 ways incl. diagonals' : 'horizontal / vertical'
            }) to connect untoned Pinyin — matches reveal tones & highlight!`
          )}
        </p>
      </div>
    </div>
  );
};
