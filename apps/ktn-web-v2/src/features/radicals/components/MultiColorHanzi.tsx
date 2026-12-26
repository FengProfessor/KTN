import React, { useEffect, useMemo, useState } from 'react';
import {
  createHanziCharDataLoader,
  getOfflineCharacterStrokes,
  type HanziStrokeCharData,
} from '@/features/flashcards/services/hanziStrokeLoader';
import { getHanziAnatomy, type HanziAnatomyEntry } from '../data/hanziAnatomy';

export interface MultiColorHanziProps {
  /** Single Chinese character to render with multi-color stroke decomposition */
  char: string;
  /** Render box size in pixels (square) */
  size?: number;
  /** Optional active radical ID to subtly accentuate its strokes */
  highlightRadicalId?: string;
  /** Optional 0-based part index inside anatomy.parts to isolate on hover/click */
  activePartIndex?: number | null;
  /** Optional explicit anatomy override */
  anatomyOverride?: HanziAnatomyEntry | null;
  /** Optional fallback color for monochrome fallback */
  fallbackColor?: string;
  className?: string;
}

let sharedCdnLoader:
  | ((ch: string, onComplete: (data: HanziStrokeCharData) => void) => void)
  | null = null;

function getSharedCdnLoader() {
  if (!sharedCdnLoader) {
    sharedCdnLoader = createHanziCharDataLoader();
  }
  return sharedCdnLoader;
}

export const MultiColorHanzi: React.FC<MultiColorHanziProps> = React.memo(({
  char,
  size = 40,
  highlightRadicalId,
  activePartIndex = null,
  anatomyOverride,
  fallbackColor = '#1C1917',
  className = '',
}) => {
  const [strokeData, setStrokeData] = useState<HanziStrokeCharData | null>(() =>
    getOfflineCharacterStrokes(char)
  );

  useEffect(() => {
    const offline = getOfflineCharacterStrokes(char);
    setStrokeData(offline);
    if (offline) return;
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    // Skip remote CDN lookups in jsdom/vitest environments
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;

    let cancelled = false;
    try {
      const loader = getSharedCdnLoader();
      loader(char, (loaded) => {
        if (!cancelled && loaded && Array.isArray(loaded.strokes) && loaded.strokes.length > 0) {
          setStrokeData(loaded);
        }
      });
    } catch {
      // Fall back quietly to font rendering
    }
    return () => {
      cancelled = true;
    };
  }, [char]);

  const anatomy = useMemo(
    () => anatomyOverride ?? getHanziAnatomy(char),
    [anatomyOverride, char]
  );

  const strokeStyles = useMemo(() => {
    if (!strokeData) return null;
    const total = strokeData.strokes.length;
    const result: Array<{
      color: string;
      opacity: number;
      emphasized: boolean;
      partIdx: number;
    }> = Array.from({ length: total }, () => ({
      color: fallbackColor,
      opacity: activePartIndex !== null && activePartIndex !== undefined ? 0.24 : 1,
      emphasized: false,
      partIdx: -1,
    }));

    if (anatomy) {
      anatomy.parts.forEach((part, partIdx) => {
        const isMatchedRadical = Boolean(
          highlightRadicalId && part.radicalId === highlightRadicalId
        );
        const isFocused =
          activePartIndex === null || activePartIndex === undefined || activePartIndex === partIdx;
        const opacity = isFocused ? 1 : 0.22;

        for (const sIdx of part.strokeIndices) {
          if (sIdx >= 0 && sIdx < total) {
            result[sIdx] = {
              color: part.color,
              opacity,
              emphasized: isMatchedRadical || (activePartIndex === partIdx),
              partIdx,
            };
          }
        }
      });
    }

    return result;
  }, [strokeData, anatomy, highlightRadicalId, activePartIndex, fallbackColor]);

  if (!strokeData || !strokeStyles) {
    const fallbackPrimaryColor = anatomy?.parts[0]?.color ?? fallbackColor;
    return (
      <span
        data-testid={`hanzi-fallback-${char}`}
        data-multi-color={anatomy ? 'true' : 'false'}
        className={`font-hanzi inline-flex shrink-0 items-center justify-center leading-none select-none ${className}`}
        style={{
          width: size,
          height: size,
          fontSize: Math.round(size * 0.8),
          color: fallbackPrimaryColor,
        }}
        aria-label={char}
      >
        {char}
      </span>
    );
  }

  return (
    <svg
      viewBox="0 0 1024 1024"
      width={size}
      height={size}
      role="img"
      aria-label={char}
      data-testid={`multicolor-hanzi-${char}`}
      data-multi-color={anatomy && anatomy.parts.length > 1 ? 'true' : 'false'}
      data-parts-count={anatomy?.parts.length ?? 0}
      className={`inline-block shrink-0 select-none ${className}`}
    >
      <g transform="scale(1, -1) translate(0, -900)">
        {strokeData.strokes.map((pathD, idx) => {
          const st = strokeStyles[idx];
          return (
            <path
              key={`${char}-s-${idx}`}
              d={pathD}
              fill={st.color}
              fillOpacity={st.opacity}
              stroke={st.emphasized ? st.color : 'none'}
              strokeWidth={st.emphasized ? 14 : 0}
              strokeLinejoin="round"
              data-stroke-idx={idx}
              data-part-idx={st.partIdx}
              data-stroke-color={st.color}
            />
          );
        })}
      </g>
    </svg>
  );
});

MultiColorHanzi.displayName = 'MultiColorHanzi';
