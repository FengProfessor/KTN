import React, { useState } from 'react';
import {
  STORY_MASCOT_META,
  type HanziStoryCard,
  type StoryMascotId,
  type StoryStageId,
} from '../data/hanziStoryCards';

/**
 * Characters that currently have AI-generated storybook WebP illustrations
 * stored in `public/story-cards/u{codePointHex}.webp`.
 */
export const STORY_CARD_AI_IMAGE_CHARS = new Set<string>([
  '休',
  '明',
  '好',
  '看',
  '泪',
  '林',
  '森',
  '清',
  '跑',
  '茶',
]);

/** Resolve deterministic ASCII-safe WebP path for a character if AI art exists. */
export function getStoryCardImageUrl(char?: string): string | null {
  if (!char) return null;
  const trimmed = char.trim();
  if (!trimmed || !STORY_CARD_AI_IMAGE_CHARS.has(trimmed)) return null;
  const cp = trimmed.codePointAt(0);
  if (!cp) return null;
  return `/story-cards/u${cp.toString(16).padStart(4, '0')}.webp`;
}

const STAGE_TINT: Record<StoryStageId, string> = {
  tree_shade: 'from-[#FAF8F5] via-[#EEF5E6] to-[#DCECC9]',
  sun_moon_sky: 'from-[#FAF8F5] via-[#FEF6E0] to-[#FDE7B2]',
  cozy_home: 'from-[#FAF8F5] via-[#FCEEE4] to-[#F6DAC5]',
  sunny_hill: 'from-[#FAF8F5] via-[#F2F6DF] to-[#DDEBC0]',
  crystal_stream: 'from-[#FAF8F5] via-[#E5F4F8] to-[#CBE9F2]',
  rice_field: 'from-[#FAF8F5] via-[#F4F3DD] to-[#E5E4B8]',
  wood_forest: 'from-[#FAF8F5] via-[#E6F1E2] to-[#CDE2C5]',
  doorway: 'from-[#FAF8F5] via-[#F7EFE2] to-[#EADBC2]',
  campfire: 'from-[#FAF8F5] via-[#FCEAE0] to-[#F7D1BC]',
  tea_garden: 'from-[#FAF8F5] via-[#EBF4E3] to-[#D4E7C4]',
  bamboo_desk: 'from-[#FAF8F5] via-[#F4EFE4] to-[#E6DCC6]',
  dining_table: 'from-[#FAF8F5] via-[#FDF0E3] to-[#F7DEC5]',
  rain_snow: 'from-[#FAF8F5] via-[#EAF1F8] to-[#D4E3F3]',
  school_yard: 'from-[#FAF8F5] via-[#FDF2E0] to-[#F8E2BC]',
  park_track: 'from-[#FAF8F5] via-[#ECF5E6] to-[#D6EACA]',
  heart_glow: 'from-[#FAF8F5] via-[#FCEBED] to-[#F8D4DA]',
  speech_stage: 'from-[#FAF8F5] via-[#F6EEF8] to-[#E7D8EE]',
  body_health: 'from-[#FAF8F5] via-[#FBF0E6] to-[#F3DEC9]',
};

export interface RadicalStoryIllustrationProps {
  card?: HanziStoryCard;
  char?: string;
  mascotId?: StoryMascotId;
  stageId?: StoryStageId;
  /** Softly blend left edge into #FAF8F5 in row mode; disabled in bordered compact thumbnails */
  showLeftFade?: boolean;
  className?: string;
}

export const RadicalStoryIllustration: React.FC<RadicalStoryIllustrationProps> = React.memo(
  ({
    card,
    char: charProp,
    mascotId: mascotProp,
    stageId: stageProp,
    showLeftFade = true,
    className = '',
  }) => {
    const [imgFailed, setImgFailed] = useState(false);

    const char = card?.char ?? charProp ?? '';
    const mascotId: StoryMascotId = card?.mascotId ?? mascotProp ?? 'be_khong';
    const stageId: StoryStageId = card?.stageId ?? stageProp ?? 'sunny_hill';
    const imageUrl = !imgFailed ? getStoryCardImageUrl(char) : null;
    const mascotMeta = STORY_MASCOT_META[mascotId];
    const tint = STAGE_TINT[stageId] ?? STAGE_TINT.sunny_hill;

    return (
      <div
        data-testid="radical-story-illustration"
        data-has-ai-image={imageUrl ? 'true' : 'false'}
        data-stage={stageId}
        data-mascot={mascotId}
        className={`relative h-full w-full overflow-hidden bg-[#FAF8F5] select-none ${className}`}
      >
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt={card ? `Tranh minh họa chữ ${card.char} (${card.targetMeaningVi})` : `Minh họa chữ ${char}`}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover object-right"
            />
            {showLeftFade && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-[18%] bg-gradient-to-r from-[#FAF8F5] to-transparent"
              />
            )}
          </>
        ) : (
          <div
            className={`relative flex h-full w-full flex-col items-end justify-center bg-gradient-to-r ${tint} px-3.5 py-2`}
          >
            <span
              aria-hidden="true"
              className="font-serif text-4xl font-bold leading-none text-[#991B1B]/20 sm:text-5xl"
            >
              {char || '字'}
            </span>
            {mascotMeta && (
              <span className="mt-1 rounded-full border border-[#E5D096]/80 bg-[#FAF8F5]/90 px-2 py-0.5 text-[10px] font-semibold text-[#7C5B32]">
                {mascotMeta.nameVi}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }
);

RadicalStoryIllustration.displayName = 'RadicalStoryIllustration';

export default RadicalStoryIllustration;
