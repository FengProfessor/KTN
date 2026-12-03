import React, { useId } from 'react';
import {
  resolveWordVisual,
  type WordCueSvgKind,
} from '@/features/games/arena/wordVisuals';

export interface WordCueWordInput {
  id?: string;
  hanzi?: string;
  pinyin?: string;
  meaning: string;
  meaningEn?: string;
  imageUrl?: string;
  visualEmoji?: string;
  svgKind?: WordCueSvgKind;
  conceptKey?: string;
}

export interface WordCueArtProps {
  word: WordCueWordInput;
  silhouette?: boolean;
  found?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | number;
  className?: string;
}

const INK = '#3E2415';
const SIL = '#0F172A';
const CUTOUT = '#FFFDF8';

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'h-10 w-10',
  sm: 'h-14 w-14',
  md: 'h-[72px] w-[72px] sm:h-20 sm:w-20',
  lg: 'h-24 w-24',
};

function renderVectorArtwork(
  kind: WordCueSvgKind,
  uid: string,
  sil: boolean
): React.ReactNode {
  const ink = sil ? SIL : INK;
  const f = (color: string) => (sil ? SIL : color);
  const s = (color: string) => (sil ? SIL : color);

  switch (kind) {
    // ======================== ANIMALS (18) ========================
    case 'panda':
      return (
        <g>
          <circle cx="22" cy="22" r="9" fill={f('#29221E')} stroke={ink} strokeWidth="2.2" />
          <circle cx="58" cy="22" r="9" fill={f('#29221E')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="56" rx="18" ry="15" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" />
          <path d="M24 51 Q40 44 56 51 L54 59 Q40 53 26 59 Z" fill={f('#29221E')} />
          <circle cx="26" cy="66" r="6" fill={f('#29221E')} stroke={ink} strokeWidth="2" />
          <circle cx="54" cy="66" r="6" fill={f('#29221E')} stroke={ink} strokeWidth="2" />
          <ellipse cx="40" cy="36" rx="20" ry="17" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.3" />
          {!sil && (
            <>
              <ellipse cx="31" cy="35" rx="5.2" ry="6.2" transform="rotate(-14 31 35)" fill="#29221E" />
              <ellipse cx="49" cy="35" rx="5.2" ry="6.2" transform="rotate(14 49 35)" fill="#29221E" />
              <circle cx="31.5" cy="34" r="1.8" fill="#FFFFFF" />
              <circle cx="48.5" cy="34" r="1.8" fill="#FFFFFF" />
              <ellipse cx="40" cy="41" rx="3.4" ry="2.2" fill="#29221E" />
              <path d="M36 45 Q40 48 44 45" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
              <ellipse cx="24" cy="42" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
              <ellipse cx="56" cy="42" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
            </>
          )}
        </g>
      );

    case 'cat':
      return (
        <g>
          <path d="M55 56 C66 56 70 43 64 36" fill="none" stroke={s('#F59E0B')} strokeWidth="5.5" strokeLinecap="round" />
          <path d="M55 56 C66 56 70 43 64 36" fill="none" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <ellipse cx="39" cy="56" rx="16" ry="14" fill={f(`url(#${uid}_amber)`)} stroke={ink} strokeWidth="2.2" />
          <polygon points="22,30 20,13 34,23" fill={f('#FBBF24')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="56,30 58,13 44,23" fill={f('#FBBF24')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <ellipse cx="39" cy="35" rx="18" ry="15" fill={f(`url(#${uid}_amber)`)} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <polygon points="24,26 23,17 31,23" fill="#FDA4AF" />
              <polygon points="54,26 55,17 47,23" fill="#FDA4AF" />
              <circle cx="32" cy="34" r="2.8" fill={INK} />
              <circle cx="46" cy="34" r="2.8" fill={INK} />
              <circle cx="31" cy="33" r="1" fill="#FFFFFF" />
              <circle cx="45" cy="33" r="1" fill="#FFFFFF" />
              <polygon points="37,39 41,39 39,41.5" fill="#FB7185" />
              <path d="M35 42.5 Q39 45.5 43 42.5" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
              <path d="M16 36 L25 37 M16 40 L25 40 M53 37 L62 36 M53 40 L62 40" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'dog':
      return (
        <g>
          <path d="M54 57 C64 53 67 44 63 38" fill="none" stroke={s('#D97706')} strokeWidth="5.5" strokeLinecap="round" />
          <ellipse cx="39" cy="56" rx="16" ry="14" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="20" cy="35" rx="6.5" ry="13" transform="rotate(14 20 35)" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="58" cy="35" rx="6.5" ry="13" transform="rotate(-14 58 35)" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="39" cy="35" rx="18" ry="16" fill={f(`url(#${uid}_amber)`)} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <ellipse cx="39" cy="41" rx="9" ry="7" fill="#FEF3C7" />
              <circle cx="32" cy="32" r="2.9" fill={INK} />
              <circle cx="46" cy="32" r="2.9" fill={INK} />
              <circle cx="31" cy="31" r="1" fill="#FFFFFF" />
              <circle cx="45" cy="31" r="1" fill="#FFFFFF" />
              <ellipse cx="39" cy="38.5" rx="3.8" ry="2.6" fill={INK} />
              <path d="M37 44 Q39 48 41 44 Z" fill="#FB7185" stroke={INK} strokeWidth="1.2" />
            </>
          )}
        </g>
      );

    case 'rabbit':
      return (
        <g>
          <ellipse cx="31" cy="20" rx="5.5" ry="14" transform="rotate(-8 31 20)" fill={f('#FFFDF9')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="49" cy="20" rx="5.5" ry="14" transform="rotate(8 49 20)" fill={f('#FFFDF9')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="58" rx="14" ry="12" fill={f('#FFFDF9')} stroke={ink} strokeWidth="2.2" />
          <circle cx="55" cy="61" r="4.5" fill={f('#FFFDF9')} stroke={ink} strokeWidth="2" />
          <ellipse cx="40" cy="40" rx="17" ry="14.5" fill={f('#FFFDF9')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <ellipse cx="31" cy="20" rx="2.7" ry="9" transform="rotate(-8 31 20)" fill="#FDA4AF" />
              <ellipse cx="49" cy="20" rx="2.7" ry="9" transform="rotate(8 49 20)" fill="#FDA4AF" />
              <circle cx="33" cy="38" r="2.7" fill={INK} />
              <circle cx="47" cy="38" r="2.7" fill={INK} />
              <circle cx="32" cy="37" r="1" fill="#FFFFFF" />
              <circle cx="46" cy="37" r="1" fill="#FFFFFF" />
              <polygon points="38,42 42,42 40,44.5" fill="#FB7185" />
              <ellipse cx="27" cy="43" rx="3.2" ry="1.8" fill="#FDA4AF" opacity="0.85" />
              <ellipse cx="53" cy="43" rx="3.2" ry="1.8" fill="#FDA4AF" opacity="0.85" />
            </>
          )}
        </g>
      );

    case 'monkey':
      return (
        <g>
          <path d="M54 58 C67 57 70 41 61 36 C56 33 56 41 61 42" fill="none" stroke={s('#B45309')} strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="40" cy="56" rx="14" ry="14" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" />
          <circle cx="20" cy="35" r="7" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" />
          <circle cx="60" cy="35" r="7" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="35" rx="17" ry="15" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <circle cx="20" cy="35" r="3.8" fill="#FDE68A" />
              <circle cx="60" cy="35" r="3.8" fill="#FDE68A" />
              <ellipse cx="40" cy="39" rx="13" ry="10" fill="#FDE68A" />
              <circle cx="34" cy="33" r="2.6" fill={INK} />
              <circle cx="46" cy="33" r="2.6" fill={INK} />
              <circle cx="33" cy="32" r="0.9" fill="#FFFFFF" />
              <circle cx="45" cy="32" r="0.9" fill="#FFFFFF" />
              <path d="M35 42 Q40 46 45 42" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'elephant':
      return (
        <g>
          <ellipse cx="22" cy="35" rx="11" ry="15" fill={f('#93C5FD')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="58" cy="35" rx="11" ry="15" fill={f('#93C5FD')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="42" cy="57" rx="16" ry="13" fill={f('#BFDBFE')} stroke={ink} strokeWidth="2.2" />
          <circle cx="40" cy="36" r="17" fill={f(`url(#${uid}_sky)`)} stroke={ink} strokeWidth="2.2" />
          <path d="M36 42 C36 56 26 60 22 54 C20 51 24 48 27 51 C29 53 31 50 32 42 Z" fill={f('#93C5FD')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          {!sil && (
            <>
              <ellipse cx="21" cy="36" rx="6" ry="9" fill="#FBCFE8" opacity="0.7" />
              <ellipse cx="59" cy="36" rx="6" ry="9" fill="#FBCFE8" opacity="0.7" />
              <circle cx="33" cy="33" r="2.7" fill={INK} />
              <circle cx="47" cy="33" r="2.7" fill={INK} />
              <circle cx="32" cy="32" r="1" fill="#FFFFFF" />
              <circle cx="46" cy="32" r="1" fill="#FFFFFF" />
              <ellipse cx="29" cy="39" rx="3" ry="1.8" fill="#FDA4AF" opacity="0.8" />
              <ellipse cx="51" cy="39" rx="3" ry="1.8" fill="#FDA4AF" opacity="0.8" />
            </>
          )}
        </g>
      );

    case 'dragon':
      return (
        <g>
          <path d="M27 25 L20 11 L29 18 L32 11 L35 23 Z" fill={f('#FBBF24')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M53 25 L60 11 L51 18 L48 11 L45 23 Z" fill={f('#FBBF24')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M53 58 C65 57 69 44 63 36 L68 33 L62 45 Z" fill={f('#10B981')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="40" cy="57" rx="15" ry="13" fill={f('#059669')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="36" rx="18" ry="15" fill={f(`url(#${uid}_jade)`)} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <ellipse cx="40" cy="42" rx="11" ry="6.5" fill="#D1FAE5" />
              <circle cx="33" cy="33" r="2.8" fill={INK} />
              <circle cx="47" cy="33" r="2.8" fill={INK} />
              <circle cx="32" cy="32" r="1" fill="#FFFFFF" />
              <circle cx="46" cy="32" r="1" fill="#FFFFFF" />
              <circle cx="37" cy="40" r="1.2" fill={INK} />
              <circle cx="43" cy="40" r="1.2" fill={INK} />
              <path d="M35 45 Q40 48 45 45" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'tiger':
      return (
        <g>
          <path d="M54 57 C65 56 67 44 61 38" fill="none" stroke={s('#EA580C')} strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="40" cy="57" rx="15" ry="13" fill={f('#F97316')} stroke={ink} strokeWidth="2.2" />
          <circle cx="24" cy="24" r="6.5" fill={f('#EA580C')} stroke={ink} strokeWidth="2.2" />
          <circle cx="56" cy="24" r="6.5" fill={f('#EA580C')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="36" rx="19" ry="16" fill={f('#FB923C')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <path d="M34 24 L46 24 M36 28 L44 28 M40 21 L40 31" stroke={INK} strokeWidth="2" strokeLinecap="round" />
              <path d="M23 35 L29 36 M23 39 L28 39 M51 36 L57 35 M52 39 L57 39" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
              <ellipse cx="40" cy="42" rx="8.5" ry="6" fill="#FFFBEB" />
              <circle cx="33" cy="34" r="2.7" fill={INK} />
              <circle cx="47" cy="34" r="2.7" fill={INK} />
              <polygon points="38,39 42,39 40,42" fill="#E11D48" />
            </>
          )}
        </g>
      );

    case 'horse':
      return (
        <g>
          <path d="M25 26 C18 32 18 44 23 50 L28 45 Z" fill={f('#78350F')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="32,20 35,10 40,19" fill={f('#B45309')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="45,19 50,10 52,21" fill={f('#B45309')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M28 44 L25 69 L34 69 L36 58 L47 58 L49 69 L58 69 L55 44 Z" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M30 23 C30 16 52 16 54 27 L58 43 C58 49 51 52 45 50 L31 44 Z" fill={f('#D97706')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          {!sil && (
            <>
              <ellipse cx="52" cy="43" rx="6" ry="4.5" fill="#FDE68A" />
              <circle cx="41" cy="29" r="2.7" fill={INK} />
              <circle cx="40" cy="28" r="1" fill="#FFFFFF" />
              <circle cx="53" cy="42" r="1.2" fill={INK} />
            </>
          )}
        </g>
      );

    case 'fish':
      return (
        <g>
          <polygon points="53,40 69,25 66,40 69,55" fill={f('#F97316')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M34 25 Q42 15 49 26 Z" fill={f('#FBBF24')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="35" cy="40" rx="22" ry="15" fill={f(`url(#${uid}_coral)`)} stroke={ink} strokeWidth="2.3" />
          {!sil && (
            <>
              <path d="M39 30 Q43 40 39 50" fill="none" stroke="#FFFBEB" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="24" cy="37" r="3.2" fill="#FFFFFF" stroke={INK} strokeWidth="1.5" />
              <circle cx="23.5" cy="37" r="1.6" fill={INK} />
              <path d="M16 43 Q20 46 24 43" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
              <circle cx="11" cy="27" r="2.2" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.2" />
              <circle cx="8" cy="19" r="1.6" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.2" />
            </>
          )}
        </g>
      );

    case 'bird':
      return (
        <g>
          <polygon points="56,34 68,37 56,41" fill={f('#F59E0B')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="22,45 10,38 14,50 10,55" fill={f('#0284C7')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="38" cy="44" rx="18" ry="14" fill={f(`url(#${uid}_sky)`)} stroke={ink} strokeWidth="2.2" />
          <circle cx="48" cy="34" r="11" fill={f('#38BDF8')} stroke={ink} strokeWidth="2.2" />
          <path d="M27 42 Q38 34 45 45 Q36 52 27 42 Z" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2" />
          {!sil && (
            <>
              <circle cx="51" cy="32" r="2.5" fill={INK} />
              <circle cx="50.3" cy="31.3" r="0.9" fill="#FFFFFF" />
              <path d="M35 58 L35 66 M42 58 L42 66" stroke={INK} strokeWidth="2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'duck':
      return (
        <g>
          <path d="M53 33 L67 35 C68 38 64 41 53 40 Z" fill={f('#F97316')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="37" cy="51" rx="19" ry="13" fill={f('#FDE047')} stroke={ink} strokeWidth="2.2" />
          <polygon points="19,45 11,39 17,53" fill={f('#FACC15')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="47" cy="32" r="11" fill={f('#FDE047')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <path d="M28 50 Q38 45 45 52 Q36 58 28 50 Z" fill="#FACC15" stroke={INK} strokeWidth="1.6" />
              <circle cx="49" cy="30" r="2.5" fill={INK} />
              <circle cx="48.3" cy="29.3" r="0.9" fill="#FFFFFF" />
              <path d="M16 65 Q28 62 40 65 Q52 68 64 65" fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'chicken':
      return (
        <g>
          <path d="M34 19 C33 12 38 11 40 16 C42 11 47 12 46 19 Z" fill={f('#EF4444')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="56,31 66,34 56,37" fill={f('#F59E0B')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="38" cy="50" rx="18" ry="15" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.2" />
          <circle cx="46" cy="32" r="12" fill={f('#FFFBEB')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <ellipse cx="48" cy="40" rx="3" ry="4" fill="#EF4444" stroke={INK} strokeWidth="1.4" />
              <circle cx="49" cy="30" r="2.5" fill={INK} />
              <circle cx="48.3" cy="29.3" r="0.9" fill="#FFFFFF" />
              <path d="M33 65 L33 70 M43 65 L43 70" stroke="#D97706" strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'pig':
      return (
        <g>
          <polygon points="22,29 17,15 32,22" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="58,29 63,15 48,22" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <ellipse cx="40" cy="57" rx="16" ry="13" fill={f('#FECDD3')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="38" rx="20" ry="17" fill={f('#FECDD3')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <ellipse cx="40" cy="43" rx="8" ry="5.5" fill="#FB7185" stroke={INK} strokeWidth="1.8" />
              <circle cx="37" cy="43" r="1.4" fill={INK} />
              <circle cx="43" cy="43" r="1.4" fill={INK} />
              <circle cx="31" cy="34" r="2.6" fill={INK} />
              <circle cx="49" cy="34" r="2.6" fill={INK} />
              <circle cx="30" cy="33" r="0.9" fill="#FFFFFF" />
              <circle cx="48" cy="33" r="0.9" fill="#FFFFFF" />
            </>
          )}
        </g>
      );

    case 'cow':
      return (
        <g>
          <path d="M24 23 Q17 15 24 12 Q29 16 30 22" fill={f('#FDE68A')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M56 23 Q63 15 56 12 Q51 16 50 22" fill={f('#FDE68A')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="40" cy="57" rx="16" ry="13" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="37" rx="19" ry="17" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <path d="M24 28 Q32 28 31 37 Q23 39 22 33 Z" fill="#292524" />
              <ellipse cx="40" cy="45" rx="12" ry="7.5" fill="#FDA4AF" stroke={INK} strokeWidth="1.8" />
              <circle cx="36" cy="44" r="1.5" fill={INK} />
              <circle cx="44" cy="44" r="1.5" fill={INK} />
              <circle cx="33" cy="33" r="2.6" fill={INK} />
              <circle cx="47" cy="33" r="2.6" fill={INK} />
            </>
          )}
        </g>
      );

    case 'goat':
      return (
        <g>
          <path d="M27 24 C20 15 15 19 20 26" fill={f('#D6D3D1')} stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M53 24 C60 15 65 19 60 26" fill={f('#D6D3D1')} stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="40" cy="57" rx="15" ry="12" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="37" rx="17" ry="15" fill={f('#FFFBEB')} stroke={ink} strokeWidth="2.2" />
          <path d="M36 51 L40 58 L44 51 Z" fill={f('#E7E5E4')} stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
          {!sil && (
            <>
              <circle cx="33" cy="35" r="2.5" fill={INK} />
              <circle cx="47" cy="35" r="2.5" fill={INK} />
              <path d="M36 44 Q40 47 44 44" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'snake':
      return (
        <g>
          <path
            d="M17 58 C17 44 35 44 35 55 C35 65 55 65 55 50 C55 37 33 36 33 26 C33 17 47 15 54 22"
            fill="none"
            stroke={ink}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M17 58 C17 44 35 44 35 55 C35 65 55 65 55 50 C55 37 33 36 33 26 C33 17 47 15 54 22"
            fill="none"
            stroke={s('#22C55E')}
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <circle cx="53" cy="23" r="8" fill={f('#22C55E')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <path d="M60 24 L67 23 M64 23.5 L68 26" stroke="#EF4444" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="55" cy="21" r="2" fill={INK} />
            </>
          )}
        </g>
      );

    case 'mouse':
      return (
        <g>
          <path d="M55 58 C68 58 71 42 63 39" fill="none" stroke={s('#FDA4AF')} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="24" cy="25" r="9.5" fill={f('#CBD5E1')} stroke={ink} strokeWidth="2.2" />
          <circle cx="56" cy="25" r="9.5" fill={f('#CBD5E1')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="56" rx="15" ry="12" fill={f('#E2E8F0')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="40" cy="40" rx="17" ry="14" fill={f('#E2E8F0')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <circle cx="24" cy="25" r="5" fill="#FDA4AF" />
              <circle cx="56" cy="25" r="5" fill="#FDA4AF" />
              <circle cx="34" cy="37" r="2.5" fill={INK} />
              <circle cx="46" cy="37" r="2.5" fill={INK} />
              <circle cx="40" cy="43" r="2.4" fill="#FB7185" />
            </>
          )}
        </g>
      );

    // ======================== FOOD & DRINK (16) ========================
    case 'apple':
      return (
        <g>
          <path d="M40 23 Q41 14 46 11" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M41 18 Q53 12 56 20 Q48 25 41 18 Z" fill={f('#22C55E')} stroke={ink} strokeWidth="2" />
          <path
            d="M40 24 C29 20 17 28 19 45 C21 61 31 67 40 64 C49 67 59 61 61 45 C63 28 51 20 40 24 Z"
            fill={f(`url(#${uid}_coral)`)}
            stroke={ink}
            strokeWidth="2.3"
          />
          {!sil && <ellipse cx="30" cy="36" rx="3.5" ry="6.5" transform="rotate(-18 30 36)" fill="#FFFFFF" opacity="0.45" />}
        </g>
      );

    case 'watermelon':
      return (
        <g>
          <path d="M13 33 A28 28 0 0 0 67 33 Z" fill={f('#16A34A')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil ? (
            <>
              <path d="M18 33 A22 22 0 0 0 62 33 Z" fill="#ECFDF5" />
              <path d="M21 33 A19 19 0 0 0 59 33 Z" fill="#F43F5E" stroke={INK} strokeWidth="1.6" />
              <circle cx="32" cy="41" r="1.6" fill={INK} />
              <circle cx="40" cy="45" r="1.6" fill={INK} />
              <circle cx="48" cy="41" r="1.6" fill={INK} />
            </>
          ) : (
            <path d="M25 36 A15 15 0 0 0 55 36" fill="none" stroke={CUTOUT} strokeWidth="2.5" strokeLinecap="round" />
          )}
        </g>
      );

    case 'banana':
      return (
        <g>
          <path
            d="M18 55 C32 66 59 56 64 26 C65 21 60 16 57 19 C54 38 38 50 18 49 C14 49 14 53 18 55 Z"
            fill={f('#FACC15')}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          {!sil && <path d="M58 18 L61 13" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />}
        </g>
      );

    case 'fruit':
      return (
        <g>
          <path d="M40 20 L40 12 M40 16 Q50 11 53 18 Q45 21 40 16 Z" fill={f('#22C55E')} stroke={ink} strokeWidth="2" />
          <circle cx="40" cy="45" r="22" fill={f('#FB923C')} stroke={ink} strokeWidth="2.3" />
          {!sil && <ellipse cx="31" cy="37" rx="4" ry="6" transform="rotate(-20 31 37)" fill="#FEF3C7" opacity="0.55" />}
        </g>
      );

    case 'rice':
      return (
        <g>
          <path d="M21 40 C21 25 59 25 59 40 Z" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" />
          <path d="M16 40 L64 40 C62 58 52 65 40 65 C28 65 18 58 16 40 Z" fill={f('#E11D48')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <rect x="30" y="64" width="20" height="4.5" rx="2" fill={f('#FBBF24')} stroke={ink} strokeWidth="1.8" />
          {sil && <line x1="19" y1="40" x2="61" y2="40" stroke={CUTOUT} strokeWidth="2.5" />}
        </g>
      );

    case 'noodles':
      return (
        <g>
          <line x1="36" y1="15" x2="59" y2="27" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="38" y1="22" x2="62" y2="32" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M22 39 C26 27 54 27 58 39 Z" fill={f('#FDE047')} stroke={ink} strokeWidth="2" />
          <path d="M16 39 L64 39 C62 58 51 66 40 66 C29 66 18 58 16 39 Z" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil ? (
            <path d="M24 47 Q40 52 56 47" fill="none" stroke="#FEF08A" strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <line x1="18" y1="39" x2="62" y2="39" stroke={CUTOUT} strokeWidth="2.5" />
          )}
        </g>
      );

    case 'egg':
      return (
        <g>
          <path d="M40 16 C26 16 19 36 21 50 C23 62 31 66 40 66 C49 66 57 62 59 50 C61 36 54 16 40 16 Z" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          {!sil && <circle cx="40" cy="46" r="9" fill="#FBBF24" opacity="0.85" />}
        </g>
      );

    case 'cake_snack':
      return (
        <g>
          <circle cx="40" cy="18" r="5" fill={f('#EF4444')} stroke={ink} strokeWidth="2" />
          <path d="M22 36 C22 25 58 25 58 36 Z" fill={f('#FBCFE8')} stroke={ink} strokeWidth="2.2" />
          <rect x="20" y="36" width="40" height="24" rx="5" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" />
          {!sil ? (
            <path d="M20 43 Q30 48 40 43 Q50 48 60 43" fill="none" stroke="#FFFBEB" strokeWidth="3" strokeLinecap="round" />
          ) : (
            <line x1="22" y1="36" x2="58" y2="36" stroke={CUTOUT} strokeWidth="2.4" />
          )}
        </g>
      );

    case 'vegetable':
      return (
        <g>
          <path d="M26 28 Q40 14 54 28 Q62 44 48 60 Q40 66 32 60 Q18 44 26 28 Z" fill={f('#22C55E')} stroke={ink} strokeWidth="2.3" />
          <path d="M40 24 L40 61 M40 38 L31 32 M40 46 L49 39" fill="none" stroke={sil ? CUTOUT : '#BBF7D0'} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    case 'meat':
      return (
        <g>
          <rect x="48" y="34" width="16" height="10" rx="4" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.2" />
          <ellipse cx="34" cy="40" rx="20" ry="15" fill={f('#DC2626')} stroke={ink} strokeWidth="2.3" />
          <circle cx="30" cy="40" r="6" fill={sil ? CUTOUT : '#FECACA'} stroke={sil ? 'none' : INK} strokeWidth="1.6" />
        </g>
      );

    case 'tea':
      return (
        <g>
          <path d="M28 24 Q25 17 30 12 M40 23 Q37 16 42 11" fill="none" stroke={sil ? SIL : '#10B981'} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M55 34 C65 34 65 49 54 50" fill="none" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M20 30 L56 30 L52 57 C51 62 46 65 38 65 C30 65 25 62 24 57 Z" fill={f('#10B981')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil && <ellipse cx="38" cy="30" rx="17" ry="4" fill="#A7F3D0" stroke={INK} strokeWidth="1.8" />}
        </g>
      );

    case 'coffee':
      return (
        <g>
          <path d="M32 23 Q29 17 34 12 M44 23 Q41 17 46 12" fill="none" stroke={sil ? SIL : '#92400E'} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M55 34 C65 34 65 49 54 50" fill="none" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M20 30 L56 30 L52 57 C51 62 46 65 38 65 C30 65 25 62 24 57 Z" fill={f('#78350F')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <ellipse cx="38" cy="66" rx="24" ry="3.5" fill={f('#FDE68A')} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'milk':
      return (
        <g>
          <polygon points="27,26 40,14 53,26" fill={f('#BAE6FD')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="27" y="26" width="26" height="40" rx="3" fill={f('#FFFFFF')} stroke={ink} strokeWidth="2.3" />
          <rect x="27" y="38" width="26" height="14" fill={sil ? CUTOUT : '#38BDF8'} opacity={sil ? 0.9 : 1} />
        </g>
      );

    case 'juice_soda':
      return (
        <g>
          <path d="M43 26 L49 12 L57 12" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25 26 L55 26 L51 64 L29 64 Z" fill={f('#FB923C')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil && <circle cx="40" cy="45" r="7" fill="#FEF08A" />}
        </g>
      );

    case 'water':
      return (
        <g>
          <path d="M40 14 C25 33 21 44 21 51 C21 61 29.5 68 40 68 C50.5 68 59 61 59 51 C59 44 55 33 40 14 Z" fill={f(`url(#${uid}_sky)`)} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil && <path d="M31 48 C30 55 34 60 39 61" fill="none" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />}
        </g>
      );

    case 'eat_bowl':
      return (
        <g>
          <path d="M16 38 L64 38 C61 57 51 64 40 64 C29 64 19 57 16 38 Z" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <line x1="28" y1="16" x2="42" y2="38" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <line x1="52" y1="16" x2="38" y2="38" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </g>
      );

    // ======================== FAMILY & PEOPLE (7) ========================
    case 'family':
      return (
        <g>
          <circle cx="25" cy="29" r="9" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.1" />
          <path d="M14 58 C14 44 36 44 36 58 Z" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2.1" />
          <circle cx="55" cy="29" r="9" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.1" />
          <path d="M44 58 C44 44 66 44 66 58 Z" fill={f('#F43F5E')} stroke={ink} strokeWidth="2.1" />
          <circle cx="40" cy="40" r="7.5" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.1" />
          <path d="M30 64 C30 52 50 52 50 64 Z" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.1" />
        </g>
      );

    case 'parents':
      return (
        <g>
          <circle cx="28" cy="27" r="10.5" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.2" />
          <path d="M15 62 C15 45 41 45 41 62 Z" fill={f('#2563EB')} stroke={ink} strokeWidth="2.2" />
          <circle cx="52" cy="27" r="10.5" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.2" />
          <path d="M39 62 C39 45 65 45 65 62 Z" fill={f('#E11D48')} stroke={ink} strokeWidth="2.2" />
        </g>
      );

    case 'grandparents':
      return (
        <g>
          <circle cx="40" cy="31" r="15" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <path d="M25 27 C27 14 53 14 55 27 Z" fill={f('#E2E8F0')} stroke={ink} strokeWidth="2" />
          <path d="M22 65 C22 48 58 48 58 65 Z" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          {!sil && (
            <>
              <circle cx="34" cy="32" r="4" fill="none" stroke={INK} strokeWidth="1.6" />
              <circle cx="46" cy="32" r="4" fill="none" stroke={INK} strokeWidth="1.6" />
              <line x1="38" y1="32" x2="42" y2="32" stroke={INK} strokeWidth="1.6" />
            </>
          )}
        </g>
      );

    case 'boy_male':
      return (
        <g>
          <circle cx="40" cy="32" r="15" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.3" />
          <path d="M25 28 C27 16 53 16 55 28 L49 23 L38 25 Z" fill={f('#292524')} stroke={ink} strokeWidth="2" />
          <path d="M22 65 C22 48 58 48 58 65 Z" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2.3" />
          {!sil && (
            <>
              <circle cx="34" cy="33" r="2.2" fill={INK} />
              <circle cx="46" cy="33" r="2.2" fill={INK} />
              <path d="M35 39 Q40 43 45 39" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'girl_female':
      return (
        <g>
          <circle cx="22" cy="28" r="6.5" fill={f('#292524')} stroke={ink} strokeWidth="2" />
          <circle cx="58" cy="28" r="6.5" fill={f('#292524')} stroke={ink} strokeWidth="2" />
          <circle cx="40" cy="33" r="14.5" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <path d="M25 30 C27 17 53 17 55 30 Q40 23 25 30 Z" fill={f('#292524')} stroke={ink} strokeWidth="2" />
          <path d="M22 65 C22 48 58 48 58 65 Z" fill={f('#F43F5E')} stroke={ink} strokeWidth="2.3" />
          {!sil && (
            <>
              <circle cx="34" cy="34" r="2.2" fill={INK} />
              <circle cx="46" cy="34" r="2.2" fill={INK} />
              <path d="M35 40 Q40 43 45 40" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'child_kid':
      return (
        <g>
          <circle cx="40" cy="32" r="15" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <path d="M36 17 Q40 10 45 17" fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
          <path d="M23 65 C23 48 57 48 57 65 Z" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" />
          {!sil && (
            <>
              <circle cx="34" cy="33" r="2.3" fill={INK} />
              <circle cx="46" cy="33" r="2.3" fill={INK} />
              <ellipse cx="29" cy="38" rx="3" ry="1.8" fill="#FDA4AF" />
              <ellipse cx="51" cy="38" rx="3" ry="1.8" fill="#FDA4AF" />
              <path d="M36 40 Q40 43 44 40" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'friend':
      return (
        <g>
          <circle cx="27" cy="29" r="11" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.2" />
          <circle cx="53" cy="29" r="11" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.2" />
          <path d="M13 62 C13 46 41 46 41 62 Z" fill={f('#10B981')} stroke={ink} strokeWidth="2.2" />
          <path d="M39 62 C39 46 67 46 67 62 Z" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.2" />
        </g>
      );

    // ======================== GREETING, EMOTION & COMM (7) ========================
    case 'greeting_wave':
      return (
        <g>
          <path
            d="M27 42 L27 23 C27 20 32 20 32 23 L32 36 L35 18 C35 15 40 15 40 18 L40 35 L43 19 C43 16 48 16 48 19 L48 37 L52 25 C52 22 57 23 56 27 L54 50 C52 60 44 65 36 65 C27 65 21 57 21 47 L17 37 C16 33 21 31 23 35 Z"
            fill={f('#FDE68A')}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'thank_bow':
      return (
        <g>
          <path d="M40 18 C29 10 15 17 16 31 C17 44 40 60 40 60 C40 60 63 44 64 31 C65 17 51 10 40 18 Z" fill={f('#F43F5E')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M29 33 L40 43 L51 33" fill="none" stroke={sil ? CUTOUT : '#FFFDF8'} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );

    case 'heart_love':
      return (
        <g>
          <path
            d="M40 22 C30 11 14 17 15 33 C16 48 40 64 40 64 C40 64 64 48 65 33 C66 17 50 11 40 22 Z"
            fill={f(`url(#${uid}_coral)`)}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          {!sil && <ellipse cx="26" cy="28" rx="3.5" ry="5.5" transform="rotate(-25 26 28)" fill="#FFFFFF" opacity="0.45" />}
        </g>
      );

    case 'happy_smile':
      return (
        <g>
          <circle cx="40" cy="40" r="24" fill={f('#FDE047')} stroke={ink} strokeWidth="2.4" />
          <path d="M27 34 Q31 29 35 34" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M45 34 Q49 29 53 34" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M28 45 Q40 57 52 45 Z" fill={sil ? CUTOUT : '#E11D48'} stroke={sil ? CUTOUT : INK} strokeWidth="2" />
        </g>
      );

    case 'sad_cry':
      return (
        <g>
          <circle cx="40" cy="40" r="24" fill={f('#93C5FD')} stroke={ink} strokeWidth="2.4" />
          <circle cx="31" cy="35" r="2.6" fill={sil ? CUTOUT : INK} />
          <circle cx="49" cy="35" r="2.6" fill={sil ? CUTOUT : INK} />
          <path d="M30 51 Q40 43 50 51" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      );

    case 'speak_chat':
      return (
        <g>
          <path
            d="M15 24 C15 18 20 15 28 15 L52 15 C60 15 65 18 65 24 L65 44 C65 50 60 54 52 54 L34 54 L22 64 L25 54 C19 53 15 49 15 44 Z"
            fill={f('#38BDF8')}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="34" r="3" fill={sil ? CUTOUT : '#FFFFFF'} />
          <circle cx="40" cy="34" r="3" fill={sil ? CUTOUT : '#FFFFFF'} />
          <circle cx="50" cy="34" r="3" fill={sil ? CUTOUT : '#FFFFFF'} />
        </g>
      );

    case 'sleep_rest':
      return (
        <g>
          <path d="M45 16 C31 18 22 30 24 44 C26 57 38 64 51 60 C39 58 34 48 35 37 C36 27 40 20 45 16 Z" fill={f('#FDE047')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M51 22 L61 22 L51 31 L61 31" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );

    // ======================== SCHOOL, STUDY & LANGUAGE (7) ========================
    case 'teacher':
      return (
        <g>
          <rect x="13" y="16" width="54" height="32" rx="4" fill={f('#065F46')} stroke={ink} strokeWidth="2.3" />
          <circle cx="40" cy="40" r="10" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.1" />
          <path d="M24 66 C24 51 56 51 56 66 Z" fill={f('#B91C1C')} stroke={ink} strokeWidth="2.2" />
          {sil && <rect x="20" y="21" width="40" height="10" rx="2" fill={CUTOUT} />}
        </g>
      );

    case 'student_bag':
      return (
        <g>
          <path d="M31 23 C31 15 49 15 49 23" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <rect x="20" y="23" width="40" height="42" rx="10" fill={f('#DC2626')} stroke={ink} strokeWidth="2.3" />
          <rect x="26" y="42" width="28" height="16" rx="4" fill={f('#FBBF24')} stroke={ink} strokeWidth="2" />
          {sil && <line x1="25" y1="36" x2="55" y2="36" stroke={CUTOUT} strokeWidth="2.5" />}
        </g>
      );

    case 'book_read':
      return (
        <g>
          <path d="M14 23 Q27 18 40 24 L40 60 Q27 54 14 59 Z" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M66 23 Q53 18 40 24 L40 60 Q53 54 66 59 Z" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <line x1="40" y1="24" x2="40" y2="60" stroke={sil ? CUTOUT : INK} strokeWidth="2.5" />
          {!sil && (
            <>
              <line x1="20" y1="32" x2="34" y2="32" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
              <line x1="20" y1="40" x2="34" y2="40" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
              <line x1="46" y1="32" x2="60" y2="32" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'pen_write':
      return (
        <g>
          <g transform="rotate(-35 40 40)">
            <rect x="33" y="13" width="14" height="40" rx="2" fill={f('#FBBF24')} stroke={ink} strokeWidth="2.2" />
            <rect x="33" y="13" width="14" height="9" rx="2" fill={f('#FB7185')} stroke={ink} strokeWidth="2" />
            <polygon points="33,53 47,53 40,67" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
            <polygon points="38,62 42,62 40,67" fill={ink} />
          </g>
        </g>
      );

    case 'calligraphy':
      return (
        <g>
          <rect x="35" y="12" width="10" height="36" rx="3" fill={f('#B45309')} stroke={ink} strokeWidth="2.2" />
          <path d="M35 48 C33 57 38 66 40 67 C42 66 47 57 45 48 Z" fill={f('#1C1917')} stroke={ink} strokeWidth="2.1" />
        </g>
      );

    case 'math_exam':
      return (
        <g>
          <rect x="20" y="14" width="40" height="52" rx="5" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.3" />
          <path d="M28 29 L33 34 L42 24" fill="none" stroke={sil ? CUTOUT : '#16A34A'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="28" y1="45" x2="52" y2="45" stroke={sil ? CUTOUT : '#94A3B8'} strokeWidth="2.6" strokeLinecap="round" />
          <line x1="28" y1="54" x2="46" y2="54" stroke={sil ? CUTOUT : '#94A3B8'} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      );

    case 'language_globe':
      return (
        <g>
          <circle cx="40" cy="40" r="23" fill={f(`url(#${uid}_sky)`)} stroke={ink} strokeWidth="2.3" />
          <ellipse cx="40" cy="40" rx="10" ry="23" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="1.9" />
          <line x1="17" y1="40" x2="63" y2="40" stroke={sil ? CUTOUT : INK} strokeWidth="1.9" />
        </g>
      );

    // ======================== HOME & OBJECTS (10) ========================
    case 'house_home':
      return (
        <g>
          <polygon points="12,38 40,15 68,38" fill={f('#DC2626')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <rect x="20" y="38" width="40" height="27" rx="2" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <rect x="34" y="48" width="12" height="17" rx="2" fill={sil ? CUTOUT : '#92400E'} stroke={sil ? 'none' : INK} strokeWidth="1.8" />
          <rect x="24" y="44" width="7" height="7" rx="1" fill={sil ? CUTOUT : '#7DD3FC'} />
        </g>
      );

    case 'chair':
      return (
        <g>
          <rect x="25" y="16" width="30" height="24" rx="4" fill={f('#D97706')} stroke={ink} strokeWidth="2.3" />
          <rect x="21" y="40" width="38" height="8" rx="3" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" />
          <line x1="26" y1="48" x2="26" y2="66" stroke={ink} strokeWidth="4.2" strokeLinecap="round" />
          <line x1="54" y1="48" x2="54" y2="66" stroke={ink} strokeWidth="4.2" strokeLinecap="round" />
          {sil && <rect x="31" y="22" width="18" height="12" rx="2" fill={CUTOUT} />}
        </g>
      );

    case 'table':
      return (
        <g>
          <rect x="13" y="28" width="54" height="9" rx="3" fill={f('#D97706')} stroke={ink} strokeWidth="2.3" />
          <line x1="22" y1="37" x2="22" y2="64" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="58" y1="37" x2="58" y2="64" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="22" y1="45" x2="58" y2="45" stroke={ink} strokeWidth="2.6" />
        </g>
      );

    case 'bed':
      return (
        <g>
          <rect x="14" y="27" width="7" height="36" rx="2" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          <rect x="59" y="37" width="7" height="26" rx="2" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          <rect x="21" y="38" width="38" height="17" rx="3" fill={f('#38BDF8')} stroke={ink} strokeWidth="2.2" />
          <rect x="23" y="32" width="13" height="7" rx="3" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'lamp':
      return (
        <g>
          <polygon points="24,18 56,18 62,40 18,40" fill={f('#FDE047')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <line x1="40" y1="40" x2="40" y2="62" stroke={ink} strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="40" cy="63" rx="14" ry="4" fill={f('#D97706')} stroke={ink} strokeWidth="2.2" />
          {sil && <line x1="20" y1="40" x2="60" y2="40" stroke={CUTOUT} strokeWidth="2.4" />}
        </g>
      );

    case 'door_window':
      return (
        <g>
          <rect x="23" y="14" width="34" height="52" rx="3" fill={f('#B45309')} stroke={ink} strokeWidth="2.3" />
          <rect x="29" y="20" width="22" height="16" rx="2" fill={sil ? CUTOUT : '#BAE6FD'} stroke={sil ? 'none' : INK} strokeWidth="1.6" />
          <circle cx="51" cy="43" r="2.5" fill={sil ? CUTOUT : '#FBBF24'} />
        </g>
      );

    case 'cup_glass':
      return (
        <g>
          <path d="M54 31 C64 31 64 49 52 50" fill="none" stroke={ink} strokeWidth="3.6" strokeLinecap="round" />
          <path d="M22 25 L54 25 L50 61 C49 64 45 66 38 66 C31 66 27 64 26 61 Z" fill={f('#38BDF8')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          {!sil && <ellipse cx="38" cy="25" rx="16" ry="3.5" fill="#E0F2FE" stroke={INK} strokeWidth="1.8" />}
        </g>
      );

    case 'phone':
      return (
        <g>
          <rect x="24" y="13" width="32" height="54" rx="6" fill={f('#1E293B')} stroke={ink} strokeWidth="2.3" />
          <rect x="28" y="19" width="24" height="38" rx="2" fill={sil ? CUTOUT : '#38BDF8'} />
          <circle cx="40" cy="62" r="2.2" fill={sil ? CUTOUT : '#94A3B8'} />
        </g>
      );

    case 'clothes':
      return (
        <g>
          <path
            d="M28 18 L13 28 L19 39 L26 35 L26 63 L54 63 L54 35 L61 39 L67 28 L52 18 Q40 24 28 18 Z"
            fill={f('#F43F5E')}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          {!sil && <path d="M32 19 Q40 26 48 19" fill="none" stroke="#FFFBEB" strokeWidth="2.2" />}
        </g>
      );

    case 'toy_kite':
      return (
        <g>
          <polygon points="40,12 61,34 40,54 19,34" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <line x1="40" y1="12" x2="40" y2="54" stroke={sil ? CUTOUT : INK} strokeWidth="1.9" />
          <line x1="19" y1="34" x2="61" y2="34" stroke={sil ? CUTOUT : INK} strokeWidth="1.9" />
          <path d="M40 54 Q46 61 38 67" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    // ======================== TRANSPORT & PLACES (7) ========================
    case 'car_taxi':
      return (
        <g>
          <path d="M22 38 L29 23 L51 23 L58 38 Z" fill={f('#BAE6FD')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="13" y="38" width="54" height="18" rx="6" fill={f('#F59E0B')} stroke={ink} strokeWidth="2.3" />
          <circle cx="25" cy="57" r="6.5" fill={f('#1E293B')} stroke={ink} strokeWidth="2.2" />
          <circle cx="55" cy="57" r="6.5" fill={f('#1E293B')} stroke={ink} strokeWidth="2.2" />
          {sil && <polygon points="26,36 31,26 49,26 54,36" fill={CUTOUT} />}
        </g>
      );

    case 'train':
      return (
        <g>
          <rect x="22" y="15" width="36" height="44" rx="9" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2.3" />
          <rect x="27" y="21" width="26" height="14" rx="3" fill={sil ? CUTOUT : '#E0F2FE'} />
          <circle cx="30" cy="48" r="3" fill={sil ? CUTOUT : '#FEF08A'} />
          <circle cx="50" cy="48" r="3" fill={sil ? CUTOUT : '#FEF08A'} />
          <path d="M26 59 L20 67 M54 59 L60 67" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );

    case 'plane':
      return (
        <g>
          <path
            d="M40 12 L45 31 L67 42 L67 48 L45 43 L45 58 L54 64 L54 68 L40 64 L26 68 L26 64 L35 58 L35 43 L13 48 L13 42 L35 31 Z"
            fill={f('#38BDF8')}
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'bicycle':
      return (
        <g>
          <circle cx="22" cy="52" r="11" fill="none" stroke={ink} strokeWidth="3" />
          <circle cx="58" cy="52" r="11" fill="none" stroke={ink} strokeWidth="3" />
          <path d="M22 52 L37 33 L51 33 L58 52 M37 33 L40 52 L22 52 M48 26 L54 26" fill="none" stroke={s('#0EA5E9')} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );

    case 'boat':
      return (
        <g>
          <polygon points="40,14 40,46 60,46" fill={f('#FDE047')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="37,20 22,46 37,46" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M14 50 L66 50 L58 63 L22 63 Z" fill={f('#B45309')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
        </g>
      );

    case 'park_street':
      return (
        <g>
          <circle cx="27" cy="30" r="13" fill={f('#22C55E')} stroke={ink} strokeWidth="2.2" />
          <rect x="24" y="42" width="6" height="19" fill={f('#92400E')} stroke={ink} strokeWidth="2" />
          <rect x="42" y="44" width="24" height="6" rx="2" fill={f('#D97706')} stroke={ink} strokeWidth="2" />
          <line x1="46" y1="50" x2="46" y2="61" stroke={ink} strokeWidth="2.5" />
          <line x1="62" y1="50" x2="62" y2="61" stroke={ink} strokeWidth="2.5" />
        </g>
      );

    case 'landmark_china':
      return (
        <g>
          <path d="M14 33 Q40 24 66 33 L60 39 L20 39 Z" fill={f('#DC2626')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M22 24 Q40 16 58 24 L53 29 L27 29 Z" fill={f('#F59E0B')} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <rect x="23" y="39" width="34" height="23" fill={f('#FFFBEB')} stroke={ink} strokeWidth="2.2" />
          <rect x="35" y="47" width="10" height="15" fill={sil ? CUTOUT : '#991B1B'} />
        </g>
      );

    // ======================== NATURE & WEATHER (9) ========================
    case 'sun_hot':
      return (
        <g>
          <circle cx="40" cy="40" r="15" fill={f('#FACC15')} stroke={ink} strokeWidth="2.3" />
          <path d="M40 12 L40 19 M40 61 L40 68 M12 40 L19 40 M61 40 L68 40 M20 20 L25 25 M55 55 L60 60 M60 20 L55 25 M25 55 L20 60" stroke={s('#F59E0B')} strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );

    case 'rain_cloud':
      return (
        <g>
          <path d="M23 44 C15 44 13 33 21 30 C23 20 38 17 45 25 C54 22 65 29 63 39 C65 44 60 44 57 44 Z" fill={f('#93C5FD')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <line x1="28" y1="51" x2="25" y2="61" stroke={s('#0284C7')} strokeWidth="3" strokeLinecap="round" />
          <line x1="40" y1="51" x2="37" y2="63" stroke={s('#0284C7')} strokeWidth="3" strokeLinecap="round" />
          <line x1="52" y1="51" x2="49" y2="61" stroke={s('#0284C7')} strokeWidth="3" strokeLinecap="round" />
        </g>
      );

    case 'snow_cold':
      return (
        <g>
          <path d="M40 14 L40 66 M14 40 L66 40 M22 22 L58 58 M58 22 L22 58" stroke={s('#38BDF8')} strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="40" cy="40" r="6" fill={f('#BAE6FD')} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'wind':
      return (
        <g>
          <path d="M14 31 L50 31 C56 31 58 23 51 22 C47 21 45 24 46 27" fill="none" stroke={s('#0EA5E9')} strokeWidth="3.4" strokeLinecap="round" />
          <path d="M12 43 L58 43 C64 43 65 52 57 53 C53 54 51 50 53 48" fill="none" stroke={s('#38BDF8')} strokeWidth="3.4" strokeLinecap="round" />
          <path d="M20 55 L42 55" fill="none" stroke={s('#14B8A6')} strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );

    case 'rainbow':
      return (
        <g>
          <path d="M14 54 A26 26 0 0 1 66 54" fill="none" stroke={s('#EF4444')} strokeWidth="5.5" strokeLinecap="round" />
          <path d="M20 54 A20 20 0 0 1 60 54" fill="none" stroke={s('#FACC15')} strokeWidth="5.5" strokeLinecap="round" />
          <path d="M26 54 A14 14 0 0 1 54 54" fill="none" stroke={s('#38BDF8')} strokeWidth="5.5" strokeLinecap="round" />
        </g>
      );

    case 'flower_spring':
      return (
        <g>
          <line x1="40" y1="42" x2="40" y2="66" stroke={s('#16A34A')} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="40" cy="21" r="8" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2" />
          <circle cx="52" cy="30" r="8" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2" />
          <circle cx="47" cy="43" r="8" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2" />
          <circle cx="33" cy="43" r="8" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2" />
          <circle cx="28" cy="30" r="8" fill={f('#FDA4AF')} stroke={ink} strokeWidth="2" />
          <circle cx="40" cy="34" r="7" fill={sil ? CUTOUT : '#FACC15'} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'tree_leaf':
      return (
        <g>
          <rect x="35" y="45" width="10" height="21" rx="2" fill={f('#92400E')} stroke={ink} strokeWidth="2.2" />
          <circle cx="40" cy="31" r="19" fill={f('#22C55E')} stroke={ink} strokeWidth="2.3" />
          <circle cx="27" cy="37" r="11" fill={f('#16A34A')} stroke={ink} strokeWidth="2" />
          <circle cx="53" cy="37" r="11" fill={f('#16A34A')} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'mountain_river':
      return (
        <g>
          <polygon points="12,57 32,21 52,57" fill={f('#10B981')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <polygon points="35,57 52,27 68,57" fill={f('#059669')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M12 63 Q26 58 40 63 Q54 68 68 63" fill="none" stroke={s('#38BDF8')} strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );

    case 'moon_night':
      return (
        <g>
          <path d="M46 16 C30 18 20 32 23 47 C26 60 39 67 53 62 C40 60 34 49 36 37 C37 26 41 20 46 16 Z" fill={f('#FACC15')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <polygon points="57,22 59,27 64,28 59,30 57,35 55,30 50,28 55,27" fill={f('#FDE047')} stroke={ink} strokeWidth="1.5" />
        </g>
      );

    // ======================== TIME, NUMBERS, COLORS & DIRECTIONS (10) ========================
    case 'calendar_day':
      return (
        <g>
          <rect x="16" y="19" width="48" height="45" rx="6" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.3" />
          <path d="M16 25 C16 21 19 19 23 19 L57 19 C61 19 64 21 64 25 L64 33 L16 33 Z" fill={f('#E11D48')} stroke={ink} strokeWidth="2.2" />
          <line x1="29" y1="13" x2="29" y2="23" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="51" y1="13" x2="51" y2="23" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <rect x="24" y="40" width="9" height="8" rx="1.5" fill={sil ? CUTOUT : '#F59E0B'} />
          <rect x="36" y="40" width="9" height="8" rx="1.5" fill={sil ? CUTOUT : '#CBD5E1'} />
          <rect x="48" y="40" width="9" height="8" rx="1.5" fill={sil ? CUTOUT : '#CBD5E1'} />
        </g>
      );

    case 'clock_time':
      return (
        <g>
          <circle cx="40" cy="41" r="23" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.5" />
          <circle cx="40" cy="41" r="19" fill={f('#FEF3C7')} />
          <path d="M40 27 L40 41 L50 46" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="40" cy="41" r="2.5" fill={sil ? CUTOUT : INK} />
        </g>
      );

    case 'numbers':
      return (
        <g>
          <rect x="16" y="16" width="48" height="48" rx="10" fill={f('#6366F1')} stroke={ink} strokeWidth="2.3" />
          <path d="M27 29 L31 25 L31 39 M41 28 C41 25 49 25 49 29 C49 33 41 35 41 39 L49 39" fill="none" stroke={sil ? CUTOUT : '#FFFFFF'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M27 48 L35 48 C37 48 37 54 32 54 C37 54 37 59 27 59 M43 48 L43 55 L51 55 M49 48 L49 59" fill="none" stroke={sil ? CUTOUT : '#FDE047'} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );

    case 'compass_dir':
      return (
        <g>
          <circle cx="40" cy="40" r="23" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <polygon points="40,21 47,40 40,36 33,40" fill={sil ? CUTOUT : '#EF4444'} stroke={sil ? 'none' : INK} strokeWidth="1.6" strokeLinejoin="round" />
          <polygon points="40,59 47,40 40,44 33,40" fill={sil ? CUTOUT : '#38BDF8'} stroke={sil ? 'none' : INK} strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      );

    case 'color_red':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#EF4444')} stroke={ink} strokeWidth="2.4" />
          {!sil ? (
            <ellipse cx="31" cy="31" rx="4.5" ry="7" transform="rotate(-25 31 31)" fill="#FFFFFF" opacity="0.45" />
          ) : (
            <path d="M40 26 C46 33 49 38 49 44 C49 49.5 45 53.5 40 53.5 C35 53.5 31 49.5 31 44 C31 38 34 33 40 26 Z" fill={CUTOUT} />
          )}
        </g>
      );

    case 'color_yellow':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#FACC15')} stroke={ink} strokeWidth="2.4" />
          {!sil ? (
            <ellipse cx="31" cy="31" rx="4.5" ry="7" transform="rotate(-25 31 31)" fill="#FFFFFF" opacity="0.55" />
          ) : (
            <polygon points="40,25 43.8,35.2 54,39 43.8,42.8 40,53 36.2,42.8 26,39 36.2,35.2" fill={CUTOUT} />
          )}
        </g>
      );

    case 'color_blue':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#0EA5E9')} stroke={ink} strokeWidth="2.4" />
          {!sil ? (
            <ellipse cx="31" cy="31" rx="4.5" ry="7" transform="rotate(-25 31 31)" fill="#FFFFFF" opacity="0.45" />
          ) : (
            <>
              <path d="M27 37 Q33.5 31 40 37 Q46.5 43 53 37" fill="none" stroke={CUTOUT} strokeWidth="3.2" strokeLinecap="round" />
              <path d="M27 46 Q33.5 40 40 46 Q46.5 52 53 46" fill="none" stroke={CUTOUT} strokeWidth="3.2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'color_green':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#22C55E')} stroke={ink} strokeWidth="2.4" />
          {!sil ? (
            <ellipse cx="31" cy="31" rx="4.5" ry="7" transform="rotate(-25 31 31)" fill="#FFFFFF" opacity="0.45" />
          ) : (
            <>
              <path d="M30 49 C30 35 41 28 51 29 C50 41 42 49 30 49 Z" fill={CUTOUT} />
              <path d="M29 50 L43 36" stroke={SIL} strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
        </g>
      );

    case 'color_white':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#FFFFFF')} stroke={ink} strokeWidth="2.6" />
          {sil && <circle cx="40" cy="40" r="15" fill={CUTOUT} />}
        </g>
      );

    case 'color_black':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#1E293B')} stroke={ink} strokeWidth="2.4" />
          {!sil ? (
            <ellipse cx="31" cy="31" rx="4" ry="6.5" transform="rotate(-25 31 31)" fill="#FFFFFF" opacity="0.28" />
          ) : (
            <path d="M45 27 C35 28 29 36 31 44 C32.5 50.5 39 54 47 52 C39.5 50 37 44 38 38 C39 33 41.5 29.5 45 27 Z" fill={CUTOUT} />
          )}
        </g>
      );

    // ======================== HEALTH, BODY, SPORT & SHOPPING (8) ========================
    case 'hospital_doctor':
      return (
        <g>
          <rect x="17" y="17" width="46" height="46" rx="10" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.3" />
          <path d="M35 26 H45 V35 H54 V45 H45 V54 H35 V45 H26 V35 H35 Z" fill={sil ? CUTOUT : '#EF4444'} stroke={sil ? 'none' : INK} strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      );

    case 'body_face':
      return (
        <g>
          <circle cx="40" cy="40" r="21" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.3" />
          <circle cx="32" cy="36" r="3" fill={sil ? CUTOUT : INK} />
          <circle cx="48" cy="36" r="3" fill={sil ? CUTOUT : INK} />
          <path d="M34 48 Q40 53 46 48" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="2.3" strokeLinecap="round" />
        </g>
      );

    case 'body_hand_foot':
      return (
        <g>
          <path
            d="M27 42 L27 22 C27 19 32 19 32 22 L32 36 L36 17 C36 14 41 14 41 17 L41 36 L45 19 C45 16 50 16 50 19 L50 37 L53 26 C53 23 58 24 57 28 L55 51 C53 61 45 65 37 65 C28 65 22 57 22 47 L19 38 C18 34 23 32 25 36 Z"
            fill={f('#FDE68A')}
            stroke={ink}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'pingpong':
      return (
        <g>
          <ellipse cx="36" cy="33" rx="17" ry="18" transform="rotate(-25 36 33)" fill={f('#EF4444')} stroke={ink} strokeWidth="2.3" />
          <rect x="44" y="45" width="8" height="20" rx="3" transform="rotate(-25 48 55)" fill={f('#D97706')} stroke={ink} strokeWidth="2.1" />
          <circle cx="60" cy="24" r="6.5" fill={f('#FFFBEB')} stroke={ink} strokeWidth="2" />
        </g>
      );

    case 'soccer':
      return (
        <g>
          <circle cx="40" cy="40" r="23" fill={f('#FFFFFF')} stroke={ink} strokeWidth="2.4" />
          <polygon points="40,31 48,37 45,47 35,47 32,37" fill={sil ? CUTOUT : '#1E293B'} />
          <path d="M40 31 L40 17 M48 37 L61 32 M45 47 L53 58 M35 47 L27 58 M32 37 L19 32" stroke={sil ? CUTOUT : INK} strokeWidth="2" />
        </g>
      );

    case 'basketball':
      return (
        <g>
          <circle cx="40" cy="40" r="23" fill={f('#F97316')} stroke={ink} strokeWidth="2.4" />
          <line x1="17" y1="40" x2="63" y2="40" stroke={sil ? CUTOUT : INK} strokeWidth="2.2" />
          <line x1="40" y1="17" x2="40" y2="63" stroke={sil ? CUTOUT : INK} strokeWidth="2.2" />
          <path d="M24 23 Q34 40 24 57 M56 23 Q46 40 56 57" fill="none" stroke={sil ? CUTOUT : INK} strokeWidth="2.2" />
        </g>
      );

    case 'badminton_sport':
      return (
        <g>
          <path d="M25 22 L33 48 L47 48 L55 22 Z" fill={f('#FFFDF8')} stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M31 50 C31 58 49 58 49 50 Z" fill={f('#EF4444')} stroke={ink} strokeWidth="2.2" />
          <line x1="35" y1="22" x2="37" y2="48" stroke={sil ? CUTOUT : '#CBD5E1'} strokeWidth="1.6" />
          <line x1="45" y1="22" x2="43" y2="48" stroke={sil ? CUTOUT : '#CBD5E1'} strokeWidth="1.6" />
        </g>
      );

    case 'money_shop':
      return (
        <g>
          <path d="M30 25 C30 15 50 15 50 25" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <path d="M20 25 L60 25 L63 63 L17 63 Z" fill={f('#EC4899')} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
          <circle cx="40" cy="45" r="9" fill={sil ? CUTOUT : '#FACC15'} stroke={sil ? 'none' : INK} strokeWidth="1.8" />
        </g>
      );

    // ======================== GRAMMAR, LOGIC & ACADEMY FALLBACKS (6) ========================
    case 'negation_no':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#FEE2E2')} stroke={s('#DC2626')} strokeWidth="4" />
          <path d="M30 30 L50 50 M50 30 L30 50" stroke={sil ? CUTOUT : '#DC2626'} strokeWidth="4.2" strokeLinecap="round" />
        </g>
      );

    case 'check_yes':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#DCFCE7')} stroke={s('#16A34A')} strokeWidth="3.2" />
          <path d="M28 41 L36 49 L53 31" fill="none" stroke={sil ? CUTOUT : '#16A34A'} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );

    case 'question_mark':
      return (
        <g>
          <circle cx="40" cy="40" r="22" fill={f('#EDE9FE')} stroke={ink} strokeWidth="2.4" />
          <path d="M33 32 C33 25 47 25 47 32 C47 37 40 38 40 44" fill="none" stroke={sil ? CUTOUT : '#7C3AED'} strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="40" cy="52" r="2.8" fill={sil ? CUTOUT : '#7C3AED'} />
        </g>
      );

    case 'size_compare':
      return (
        <g>
          <rect x="14" y="29" width="52" height="22" rx="4" fill={f('#FDE68A')} stroke={ink} strokeWidth="2.3" />
          <path d="M24 29 L24 38 M34 29 L34 35 M44 29 L44 38 M54 29 L54 35" stroke={sil ? CUTOUT : INK} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    case 'grammar_scroll':
      return (
        <g>
          <rect x="20" y="18" width="40" height="44" rx="4" fill={f('#FEF3C7')} stroke={ink} strokeWidth="2.3" />
          <rect x="16" y="14" width="48" height="8" rx="4" fill={f('#D97706')} stroke={ink} strokeWidth="2" />
          <rect x="16" y="58" width="48" height="8" rx="4" fill={f('#D97706')} stroke={ink} strokeWidth="2" />
          <line x1="29" y1="32" x2="51" y2="32" stroke={sil ? CUTOUT : '#92400E'} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="29" y1="41" x2="47" y2="41" stroke={sil ? CUTOUT : '#92400E'} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="29" y1="50" x2="43" y2="50" stroke={sil ? CUTOUT : '#92400E'} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );

    case 'lantern_academy':
      return (
        <g>
          <line x1="40" y1="10" x2="40" y2="19" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
          <ellipse cx="40" cy="40" rx="19" ry="18" fill={f(`url(#${uid}_coral)`)} stroke={ink} strokeWidth="2.3" />
          <rect x="30" y="19" width="20" height="5" rx="2" fill={f('#FBBF24')} stroke={ink} strokeWidth="1.9" />
          <rect x="30" y="56" width="20" height="5" rx="2" fill={f('#FBBF24')} stroke={ink} strokeWidth="1.9" />
          <line x1="40" y1="61" x2="40" y2="70" stroke={s('#DC2626')} strokeWidth="2.8" strokeLinecap="round" />
          {!sil ? (
            <ellipse cx="40" cy="40" rx="8" ry="16" fill="none" stroke="#FDE68A" strokeWidth="1.8" />
          ) : (
            <ellipse cx="40" cy="40" rx="7" ry="14" fill="none" stroke={CUTOUT} strokeWidth="2" />
          )}
        </g>
      );

    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export const WordCueArt: React.FC<WordCueArtProps> = ({
  word,
  silhouette = false,
  found = false,
  size = 'md',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '_');
  const visual = resolveWordVisual(
    word.meaning,
    word.pinyin,
    word.hanzi,
    word.id,
    word.meaningEn
  );
  const kind: WordCueSvgKind = word.svgKind ?? visual.svgKind;
  const isSilhouette = Boolean(silhouette) && !found;

  const sizeClass = typeof size === 'number' ? '' : SIZE_CLASSES[size];
  const inlineStyle =
    typeof size === 'number' ? { width: `${size}px`, height: `${size}px` } : undefined;

  return (
    <svg
      viewBox="0 0 80 80"
      role="img"
      aria-label={isSilhouette ? 'Hình bóng bí ẩn' : visual.label || word.meaning}
      data-silhouette={isSilhouette ? '1' : '0'}
      data-svg-kind={kind}
      style={inlineStyle}
      className={`shrink-0 select-none overflow-visible ${sizeClass} ${className}`}
    >
      <defs>
        <linearGradient id={`${uid}_amber`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id={`${uid}_coral`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="100%" stopColor="#DC2626" />
        </linearGradient>
        <linearGradient id={`${uid}_sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id={`${uid}_jade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      {renderVectorArtwork(kind, uid, isSilhouette)}
    </svg>
  );
};
