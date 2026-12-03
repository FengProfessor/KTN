import React from 'react';
import { getOfflineCharacterStrokes } from '@/features/flashcards/services/hanziStrokeLoader';

interface PictographSvgProps {
  radicalId: string;
  char: string;
  /** 0 = colorful Chineasy pictograph, 50 = stroke-skeleton reveal, 100 = crisp Hanzi */
  morphProgress?: number;
  /** True when user toggled to a combining side-form (e.g. 亻, 氵, 扌) */
  isVariant?: boolean;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

interface RadicalSceneSpec {
  /** Soft pastel backdrop tint inside the art tile */
  bg: string;
  /** Harmonious calligraphic ink color at 0% morph (darkens to ink-black as morph -> 100%) */
  strokeColor: string;
  /** Rich Chineasy pictorial illustration wrapped directly around the Hanzi stroke silhouette */
  art: React.ReactNode;
  /** Authentic Hanzi stroke skeleton matching the exact radical.char geometry */
  strokes: React.ReactNode;
}

const STROKE_STYLE: React.SVGProps<SVGGElement> = {
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

const SCENE_MAP: Record<string, () => RadicalSceneSpec> = {
  // ======================== 1. PEOPLE & BODY (10) ========================
  ren: () => ({
    // 人: striding traveler in side profile (legs = 丿 + ㇏)
    bg: '#FFF1F2',
    strokeColor: '#9F1239',
    art: (
      <>
        <ellipse cx="100" cy="166" rx="58" ry="8" fill="#FECDD3" />
        {/* Warm coral tunic & backpack sitting atop the two striding legs */}
        <path d="M84 62 Q102 52 114 68 L112 106 L80 106 Z" fill="#FB7185" />
        <rect x="66" y="66" width="16" height="28" rx="6" fill="#F59E0B" />
        {/* Cheerful head & straw sun-hat */}
        <circle cx="100" cy="44" r="15" fill="#FDBA74" />
        <path d="M78 36 Q100 20 122 36 Z" fill="#FBBF24" />
        <circle cx="106" cy="43" r="2.2" fill="#451A03" />
        {/* Little boots at the foot tips of 丿 and ㇏ */}
        <ellipse cx="44" cy="164" rx="11" ry="6" fill="#E11D48" />
        <ellipse cx="158" cy="164" rx="11" ry="6" fill="#E11D48" />
      </>
    ),
    strokes: (
      <>
        <path d="M104 46 C98 94 78 134 46 164" strokeWidth="13" />
        <path d="M94 88 C110 122 130 146 156 164" strokeWidth="13" />
      </>
    ),
  }),

  nv: () => ({
    // 女: graceful kneeling woman in rose silk dress with folded arms (𡿨 + 丿 + 一)
    bg: '#FDF2F8',
    strokeColor: '#9D174D',
    art: (
      <>
        <ellipse cx="100" cy="166" rx="52" ry="7" fill="#FBCFE8" />
        {/* Traditional rose-pink skirt sweeping smoothly along the crossing strokes */}
        <path d="M96 54 L62 114 L138 156 C144 128 136 92 122 68 Z" fill="#F472B6" opacity="0.65" />
        <path d="M68 112 L54 162 H134 Z" fill="#F9A8D4" opacity="0.85" />
        {/* Wide silk sleeves matching the horizontal bar 一 */}
        <rect x="40" y="76" width="120" height="16" rx="8" fill="#FB7185" opacity="0.72" />
        {/* Graceful head, bun & blossom hairpin */}
        <circle cx="96" cy="42" r="14" fill="#FDBA74" />
        <circle cx="110" cy="36" r="8" fill="#4C1D95" />
        <circle cx="118" cy="32" r="5" fill="#F43F5E" />
        <circle cx="118" cy="32" r="2" fill="#FDE047" />
      </>
    ),
    strokes: (
      <>
        <path d="M96 42 C86 78 76 102 68 112 L134 152" strokeWidth="11" />
        <path d="M124 76 C116 116 96 144 58 162" strokeWidth="11" />
        <path d="M42 84 H158" strokeWidth="11" />
      </>
    ),
  }),

  zi: () => ({
    // 子: smiling swaddled baby waving two arms (乛 + 亅 + 一)
    bg: '#FFF1F2',
    strokeColor: '#BE123C',
    art: (
      <>
        {/* Cute round baby head with rosy cheeks & happy eyes */}
        <circle cx="100" cy="54" r="24" fill="#FDE68A" />
        <circle cx="91" cy="52" r="3" fill="#451A03" />
        <circle cx="109" cy="52" r="3" fill="#451A03" />
        <circle cx="84" cy="58" r="4" fill="#FDA4AF" />
        <circle cx="116" cy="58" r="4" fill="#FDA4AF" />
        <path d="M94 61 Q100 66 106 61" fill="none" stroke="#9F1239" strokeWidth="2.5" strokeLinecap="round" />
        {/* Cozy sky-and-coral swaddle wrap */}
        <path d="M74 80 Q100 72 126 80 L118 152 Q100 168 82 152 Z" fill="#FB7185" opacity="0.82" />
        <path d="M80 118 H120" stroke="#FFE4E6" strokeWidth="5" strokeLinecap="round" />
        {/* Outstretched waving arms & tiny hands */}
        <rect x="42" y="90" width="116" height="16" rx="8" fill="#FDBA74" />
        <circle cx="44" cy="98" r="9" fill="#FED7AA" />
        <circle cx="156" cy="98" r="9" fill="#FED7AA" />
      </>
    ),
    strokes: (
      <>
        <path d="M68 46 H130 L102 74" strokeWidth="11" />
        <path d="M102 74 V150 Q102 164 84 156" strokeWidth="11" />
        <path d="M46 98 H154" strokeWidth="11" />
      </>
    ),
  }),

  kou: () => ({
    // 口: cheerful open singing mouth with coral lips, white teeth & tongue
    bg: '#FFF1F2',
    strokeColor: '#BE123C',
    art: (
      <>
        {/* Plump coral lips framing the exact square mouth 口 */}
        <rect x="44" y="52" width="112" height="98" rx="22" fill="#FB7185" />
        <path d="M58 66 H142 L134 136 H66 Z" fill="#9F1239" />
        {/* Crisp smiling upper teeth */}
        <rect x="64" y="66" width="72" height="16" rx="5" fill="#FFFFFF" />
        {/* Cheerful pink tongue */}
        <path d="M74 126 Q100 100 126 126 L122 136 H78 Z" fill="#FDA4AF" />
        {/* Musical voice ripples */}
        <path d="M162 74 Q174 96 162 118" fill="none" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" />
        <circle cx="174" cy="68" r="4" fill="#FBBF24" />
      </>
    ),
    strokes: (
      <>
        <path d="M54 62 L62 144" strokeWidth="12" />
        <path d="M54 62 H146 L138 144" strokeWidth="12" />
        <path d="M62 140 H138" strokeWidth="12" />
      </>
    ),
  }),

  mu_eye: () => ({
    // 目: bright expressive upright eye with sky iris, dark pupil & lashes
    bg: '#F0F9FF',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Outer soft eyelid shadow */}
        <rect x="58" y="34" width="84" height="132" rx="24" fill="#BAE6FD" />
        <rect x="66" y="42" width="68" height="116" rx="14" fill="#FFFFFF" />
        {/* Bright ocean-blue iris band between the two center strokes */}
        <rect x="66" y="76" width="68" height="44" fill="#38BDF8" opacity="0.35" />
        <circle cx="100" cy="98" r="20" fill="#0284C7" />
        <circle cx="100" cy="98" r="10" fill="#0F172A" />
        <circle cx="107" cy="91" r="4.5" fill="#FFFFFF" />
        <circle cx="93" cy="105" r="2" fill="#FFFFFF" />
        {/* Subtle lashes along top */}
        <path d="M72 34 L64 24 M100 32 V22 M128 34 L136 24" stroke="#0369A1" strokeWidth="4.5" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M66 40 V160" strokeWidth="11" />
        <path d="M66 40 H134 V160" strokeWidth="11" />
        <path d="M66 78 H134" strokeWidth="9.5" />
        <path d="M66 118 H134" strokeWidth="9.5" />
        <path d="M66 158 H134" strokeWidth="11" />
      </>
    ),
  }),

  er: () => ({
    // 耳: warm sculpted peach human ear listening to golden sound waves
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Sculpted outer ear pinna & soft earlobe */}
        <path
          d="M52 46 C52 28 148 28 148 64 C148 110 140 162 114 166 C86 170 64 150 64 124 V46 Z"
          fill="#FDBA74"
        />
        <path
          d="M72 56 C72 46 128 46 128 70 C128 104 122 142 104 146 C86 148 72 134 72 118 Z"
          fill="#FED7AA"
        />
        <path d="M84 78 Q112 72 114 96 Q114 114 90 116" fill="none" stroke="#EA580C" strokeWidth="5" strokeLinecap="round" opacity="0.65" />
        {/* Sound wave arcs */}
        <path d="M154 74 Q168 96 154 118" fill="none" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" />
        <path d="M166 64 Q182 96 166 128" fill="none" stroke="#FBBF24" strokeWidth="4" strokeLinecap="round" opacity="0.8" />
      </>
    ),
    strokes: (
      <>
        <path d="M46 46 H154" strokeWidth="11" />
        <path d="M70 46 V134" strokeWidth="11" />
        <path d="M130 46 V164" strokeWidth="11" />
        <path d="M70 76 H130" strokeWidth="9" />
        <path d="M70 104 H130" strokeWidth="9" />
        <path d="M48 142 L144 122" strokeWidth="11" />
      </>
    ),
  }),

  shou: () => ({
    // 手: warm open waving hand with 5 spread fingers aligned to 手 strokes
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        {/* Palm & cuff */}
        <rect x="66" y="76" width="68" height="62" rx="22" fill="#FDBA74" />
        <rect x="82" y="132" width="36" height="30" rx="10" fill="#FB923C" />
        {/* 5 expressive fingers aligning with top slant & horizontal crossbars */}
        <rect x="52" y="42" width="84" height="16" rx="8" transform="rotate(-8 94 50)" fill="#FCD34D" />
        <rect x="48" y="74" width="104" height="16" rx="8" fill="#FDBA74" />
        <rect x="36" y="106" width="128" height="16" rx="8" fill="#FDBA74" />
        {/* Little fingernail dots */}
        <circle cx="148" cy="82" r="5" fill="#FEF3C7" />
        <circle cx="158" cy="114" r="5" fill="#FEF3C7" />
        <circle cx="44" cy="114" r="5" fill="#FEF3C7" />
      </>
    ),
    strokes: (
      <>
        <path d="M130 40 C106 46 80 50 60 52" strokeWidth="11" />
        <path d="M56 82 H144" strokeWidth="11" />
        <path d="M42 114 H158" strokeWidth="11" />
        <path d="M100 48 V150 Q100 166 80 158" strokeWidth="12" />
      </>
    ),
  }),

  zu: () => ({
    // 足: athletic striding leg & red sneaker (kneecap 口 + shin 丨 + striding foot)
    bg: '#FFF1F2',
    strokeColor: '#BE123C',
    art: (
      <>
        <ellipse cx="102" cy="166" rx="60" ry="7" fill="#FDE68A" />
        {/* Kneecap badge */}
        <rect x="68" y="40" width="64" height="40" rx="14" fill="#FDA4AF" />
        <circle cx="100" cy="60" r="10" fill="#FFF1F2" />
        {/* Striding sock & sporty red sneaker following 丿 and ㇏ */}
        <path d="M84 80 H116 L112 130 L164 150 Q168 164 148 164 H44 L66 108 Z" fill="#FB7185" opacity="0.78" />
        <path d="M54 156 H158" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
        {/* Speed lines */}
        <path d="M32 104 H50 M28 124 H44" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M70 42 H130 V78 H70 Z" strokeWidth="10.5" />
        <path d="M100 78 V142" strokeWidth="10.5" />
        <path d="M100 108 H136" strokeWidth="10" />
        <path d="M68 104 C62 128 54 148 44 162" strokeWidth="10.5" />
        <path d="M62 126 C94 144 126 158 160 162" strokeWidth="11" />
      </>
    ),
  }),

  xin: () => ({
    // 心: warm glowing anatomical heart cradle (㇃) + 3 vibrant pulse droplets
    bg: '#FEF2F2',
    strokeColor: '#B91C1C',
    art: (
      <>
        {/* Sculpted ruby heart silhouette aligned smoothly behind 心 */}
        <path
          d="M100 162 C54 144 34 114 38 82 C42 54 74 44 100 64 C126 44 158 54 162 82 C166 114 146 144 100 162 Z"
          fill="#FCA5A5"
        />
        <path
          d="M100 148 C68 134 52 110 56 88 C60 68 82 62 100 76 C118 62 140 68 144 88 C148 110 132 134 100 148 Z"
          fill="#F87171"
          opacity="0.85"
        />
        {/* 3 glowing golden-white heartbeat spark drops */}
        <circle cx="42" cy="118" r="10" fill="#FEE2E2" />
        <circle cx="106" cy="78" r="10" fill="#FEF08A" />
        <circle cx="158" cy="102" r="10" fill="#FEE2E2" />
      </>
    ),
    strokes: (
      <>
        <path d="M46 98 C42 114 38 128 36 138" strokeWidth="12" />
        <path d="M68 88 C68 140 84 154 122 154 C140 154 144 146 142 128" strokeWidth="12" />
        <path d="M98 62 C104 74 110 86 114 96" strokeWidth="11.5" />
        <path d="M148 82 C156 96 162 110 166 122" strokeWidth="11.5" />
      </>
    ),
  }),

  rou: () => ({
    // 肉: juicy marbled cut of meat with twin rib chevrons inside 冂
    bg: '#FFF1F2',
    strokeColor: '#9F1239',
    art: (
      <>
        {/* Outer tenderloin steak silhouette */}
        <rect x="46" y="46" width="108" height="116" rx="22" fill="#FB7185" />
        <rect x="56" y="56" width="88" height="96" rx="14" fill="#FDA4AF" />
        {/* Creamy marbling waves matching the twin 人 chevrons */}
        <path d="M64 100 Q100 66 136 100" fill="none" stroke="#FFF1F2" strokeWidth="12" strokeLinecap="round" />
        <path d="M64 142 Q100 108 136 142" fill="none" stroke="#FFF1F2" strokeWidth="12" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M52 52 V158" strokeWidth="10.5" />
        <path d="M52 52 H148 V152 Q148 164 134 156" strokeWidth="10.5" />
        <path d="M100 54 C94 76 80 92 66 100" strokeWidth="9.5" />
        <path d="M98 76 L132 98" strokeWidth="9.5" />
        <path d="M100 98 C94 122 80 138 66 148" strokeWidth="9.5" />
        <path d="M98 122 L134 146" strokeWidth="9.5" />
      </>
    ),
  }),

  // ======================== 2. NATURE & WEATHER (10) ========================
  ri: () => ({
    // 日: radiant golden sun with warm rays & central horizon bar
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        <circle cx="100" cy="100" r="70" fill="#FEF08A" />
        <path
          d="M100 18 V34 M100 166 V182 M20 100 H36 M164 100 H180 M42 42 L54 54 M146 146 L158 158 M158 42 L146 54 M54 146 L42 158"
          stroke="#F59E0B"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <rect x="58" y="46" width="84" height="108" rx="18" fill="#FACC15" />
        <rect x="64" y="92" width="72" height="16" rx="8" fill="#FEF9C3" />
      </>
    ),
    strokes: (
      <>
        <path d="M60 46 V154" strokeWidth="11.5" />
        <path d="M60 46 H140 V154" strokeWidth="11.5" />
        <path d="M60 100 H140" strokeWidth="10.5" />
        <path d="M60 154 H140" strokeWidth="11.5" />
      </>
    ),
  }),

  yue: () => ({
    // 月: luminous golden crescent moon on a starry indigo night sky
    bg: '#E0E7FF',
    strokeColor: '#B45309',
    art: (
      <>
        {/* Deep twilight sky medallion */}
        <circle cx="100" cy="100" r="74" fill="#312E81" />
        {/* Glowing golden crescent moon matching the upright curve of 月 */}
        <path
          d="M74 40 H134 V152 Q134 166 116 156 L108 140 H60 C68 122 72 92 74 40 Z"
          fill="#FDE047"
        />
        <path d="M74 78 H130 M70 116 H130" stroke="#F59E0B" strokeWidth="7" strokeLinecap="round" opacity="0.65" />
        {/* Twinkling stars */}
        <circle cx="48" cy="64" r="5" fill="#FEF08A" />
        <circle cx="156" cy="54" r="4" fill="#FDE047" />
        <circle cx="154" cy="124" r="3.5" fill="#C7D2FE" />
        <circle cx="46" cy="122" r="3" fill="#C7D2FE" />
      </>
    ),
    strokes: (
      <>
        <path d="M70 42 V102 C70 132 62 150 50 162" strokeWidth="11.5" />
        <path d="M70 42 H134 V152 Q134 166 118 158" strokeWidth="11.5" />
        <path d="M70 80 H134" strokeWidth="10" />
        <path d="M68 116 H134" strokeWidth="10" />
      </>
    ),
  }),

  shui: () => ({
    // 水: lively waterfall river plunging down with splashing turquoise waves
    bg: '#E0F2FE',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Rolling ocean wave base */}
        <path
          d="M28 156 Q64 134 100 152 Q136 170 172 146 L172 174 H28 Z"
          fill="#38BDF8"
          opacity="0.72"
        />
        {/* Flowing central river ribbon */}
        <path
          d="M100 28 C82 70 118 112 96 164"
          fill="none"
          stroke="#0EA5E9"
          strokeWidth="32"
          strokeLinecap="round"
          opacity="0.45"
        />
        <path
          d="M100 36 C90 72 110 114 98 156"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="8"
          strokeLinecap="round"
          opacity="0.7"
        />
        {/* Left & right splashing waves & bright teardrops */}
        <path d="M40 82 Q72 78 76 92 Q66 128 38 148" fill="none" stroke="#0284C7" strokeWidth="18" strokeLinecap="round" opacity="0.28" />
        <path d="M44 50 Q52 64 44 72 Q36 64 44 50 Z" fill="#0284C7" />
        <path d="M156 54 Q164 68 156 76 Q148 68 156 54 Z" fill="#0EA5E9" />
        <path d="M158 114 Q166 128 158 136 Q150 128 158 114 Z" fill="#0284C7" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 34 V154 Q100 168 82 158" strokeWidth="12" />
        <path d="M44 82 H78 C72 114 58 136 40 150" strokeWidth="11.5" />
        <path d="M148 64 C134 78 118 90 102 96" strokeWidth="11" />
        <path d="M102 92 C122 120 142 142 162 154" strokeWidth="11.5" />
      </>
    ),
  }),

  huo: () => ({
    // 火: bright dancing campfire flames over crossed wooden logs
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Crossed wooden logs */}
        <path d="M44 166 L152 146" stroke="#92400E" strokeWidth="12" strokeLinecap="round" opacity="0.72" />
        <path d="M48 146 L156 166" stroke="#B45309" strokeWidth="12" strokeLinecap="round" opacity="0.65" />
        {/* Layered red-orange-yellow campfire flames */}
        <path
          d="M100 22 C134 60 152 94 148 134 C136 156 118 160 100 160 C82 160 64 156 52 134 C48 94 66 60 100 22 Z"
          fill="#F97316"
        />
        <path
          d="M100 54 C122 86 130 116 122 146 C112 156 88 156 78 146 C70 116 78 86 100 54 Z"
          fill="#FACC15"
        />
        {/* Dancing side flame sparks matching 丶 and 丿 */}
        <path d="M46 66 Q58 84 54 108 Q42 94 46 66 Z" fill="#EF4444" />
        <path d="M154 62 Q148 88 128 106 Q136 80 154 62 Z" fill="#EF4444" />
      </>
    ),
    strokes: (
      <>
        <path d="M50 78 C54 92 56 102 56 112" strokeWidth="11.5" />
        <path d="M148 72 C138 86 128 98 118 108" strokeWidth="11.5" />
        <path d="M100 34 C98 98 84 138 44 162" strokeWidth="12" />
        <path d="M98 94 C116 124 136 146 160 162" strokeWidth="12" />
      </>
    ),
  }),

  mu_wood: () => ({
    // 木: lush green storybook tree with brown trunk, branches & spreading roots
    bg: '#ECFDF5',
    strokeColor: '#78350F',
    art: (
      <>
        <ellipse cx="100" cy="164" rx="64" ry="12" fill="#86EFAC" />
        {/* Rich layered emerald foliage crown */}
        <circle cx="100" cy="58" r="36" fill="#22C55E" />
        <circle cx="62" cy="76" r="28" fill="#4ADE80" />
        <circle cx="138" cy="76" r="28" fill="#16A34A" />
        <circle cx="100" cy="76" r="26" fill="#4ADE80" />
        {/* Warm red little apples in the crown */}
        <circle cx="72" cy="68" r="5" fill="#EF4444" />
        <circle cx="126" cy="66" r="5" fill="#EF4444" />
        {/* Warm wooden trunk & roots */}
        <rect x="92" y="76" width="16" height="86" rx="6" fill="#92400E" />
      </>
    ),
    strokes: (
      <>
        <path d="M44 80 H156" strokeWidth="11.5" />
        <path d="M100 36 V166" strokeWidth="12" />
        <path d="M100 80 C82 114 64 138 42 156" strokeWidth="11.5" />
        <path d="M100 80 C118 114 136 138 158 156" strokeWidth="11.5" />
      </>
    ),
  }),

  cao: () => ({
    // 艸: two fresh green garden sprouts rising side by side from rich soil
    bg: '#F0FDF4',
    strokeColor: '#15803D',
    art: (
      <>
        {/* Rich brown garden soil bed */}
        <path d="M30 156 Q100 138 170 156 L166 172 H34 Z" fill="#D97706" opacity="0.5" />
        {/* Left botanical sprout with twin lush leaves */}
        <ellipse cx="48" cy="74" rx="18" ry="10" transform="rotate(-35 48 74)" fill="#4ADE80" />
        <ellipse cx="86" cy="74" rx="18" ry="10" transform="rotate(35 86 74)" fill="#22C55E" />
        <circle cx="67" cy="46" r="10" fill="#86EFAC" />
        {/* Right botanical sprout with twin lush leaves & little blossom */}
        <ellipse cx="114" cy="74" rx="18" ry="10" transform="rotate(-35 114 74)" fill="#22C55E" />
        <ellipse cx="152" cy="74" rx="18" ry="10" transform="rotate(35 152 74)" fill="#4ADE80" />
        <circle cx="133" cy="46" r="10" fill="#FDE047" />
        <circle cx="133" cy="46" r="4.5" fill="#F97316" />
      </>
    ),
    strokes: (
      <>
        <path d="M46 72 V112 H88 V72" strokeWidth="9.5" />
        <path d="M67 44 V154" strokeWidth="9.5" />
        <path d="M112 72 V112 H154 V72" strokeWidth="9.5" />
        <path d="M133 44 V154" strokeWidth="9.5" />
      </>
    ),
  }),

  shan: () => ({
    // 山: three majestic teal-jade mountain peaks with snow caps & floating cloud
    bg: '#ECFEFF',
    strokeColor: '#0F766E',
    art: (
      <>
        {/* Soft sunrise disc peeking behind peak */}
        <circle cx="146" cy="48" r="16" fill="#FDE047" />
        {/* Three layered mountain silhouettes aligned directly to the 3 peaks of 山 */}
        <polygon points="26,158 54,78 90,158" fill="#2DD4BF" />
        <polygon points="110,158 146,78 174,158" fill="#14B8A6" />
        <polygon points="56,158 100,34 144,158" fill="#0D9488" />
        {/* Crisp snow caps */}
        <polygon points="86,74 100,34 114,74 100,66" fill="#FFFFFF" />
        <polygon points="46,100 54,78 63,100" fill="#FFFFFF" opacity="0.85" />
        <polygon points="137,100 146,78 155,100" fill="#FFFFFF" opacity="0.85" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 40 V152" strokeWidth="12" />
        <path d="M52 84 V152 H148" strokeWidth="12" />
        <path d="M148 82 V158" strokeWidth="12" />
      </>
    ),
  }),

  tu: () => ({
    // 土: warm terracotta earth mound with a fresh green seedling sprouting from top
    bg: '#FFFBEB',
    strokeColor: '#92400E',
    art: (
      <>
        {/* Layered soil hill & flat horizon */}
        <path d="M40 152 Q100 58 160 152 Z" fill="#F59E0B" opacity="0.72" />
        <path d="M62 152 Q100 92 138 152 Z" fill="#D97706" opacity="0.7" />
        <rect x="30" y="146" width="140" height="20" rx="10" fill="#B45309" opacity="0.82" />
        {/* Vibrant twin sprout leaves at top of vertical stem */}
        <ellipse cx="86" cy="48" rx="14" ry="8" transform="rotate(-32 86 48)" fill="#22C55E" />
        <ellipse cx="114" cy="48" rx="14" ry="8" transform="rotate(32 114 48)" fill="#4ADE80" />
      </>
    ),
    strokes: (
      <>
        <path d="M60 92 H140" strokeWidth="11.5" />
        <path d="M100 42 V152" strokeWidth="12" />
        <path d="M38 152 H162" strokeWidth="12" />
      </>
    ),
  }),

  shi_stone: () => ({
    // 石: dramatic overhanging cliff sheltering a faceted grey-blue boulder
    bg: '#F1F5F9',
    strokeColor: '#334155',
    art: (
      <>
        {/* Overhanging rocky cliff face */}
        <path d="M36 44 H164 L154 68 H86 C74 104 58 134 34 158 Z" fill="#94A3B8" />
        <path d="M40 44 H160 L152 58 H74 Z" fill="#CBD5E1" />
        {/* Faceted solid boulder inside 口 */}
        <polygon points="74,98 112,92 148,104 146,154 74,154" fill="#64748B" />
        <polygon points="74,98 112,92 118,124 74,126" fill="#CBD5E1" />
        <polygon points="112,92 148,104 146,132 118,124" fill="#94A3B8" />
        {/* Little tuft of green moss */}
        <ellipse cx="136" cy="96" rx="12" ry="5" fill="#4ADE80" />
      </>
    ),
    strokes: (
      <>
        <path d="M44 48 H156" strokeWidth="11.5" />
        <path d="M80 48 C72 96 56 128 38 152" strokeWidth="11.5" />
        <path d="M76 96 H146 V154 H76 Z" strokeWidth="10.5" />
      </>
    ),
  }),

  yu_rain: () => ({
    // 雨: fluffy blue raincloud releasing 4 bright sparkling raindrops
    bg: '#E0F2FE',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Fluffy layered storm cloud along the top bar */}
        <circle cx="68" cy="64" r="22" fill="#7DD3FC" />
        <circle cx="100" cy="56" r="26" fill="#38BDF8" />
        <circle cx="132" cy="64" r="22" fill="#7DD3FC" />
        <rect x="48" y="64" width="104" height="22" rx="11" fill="#38BDF8" />
        {/* Rain window curtain */}
        <rect x="52" y="84" width="96" height="72" rx="10" fill="#BAE6FD" opacity="0.55" />
        {/* 4 bright blue teardrop raindrops */}
        <path d="M74 92 Q82 106 74 112 Q66 106 74 92 Z" fill="#0284C7" />
        <path d="M74 122 Q82 136 74 142 Q66 136 74 122 Z" fill="#0284C7" />
        <path d="M126 92 Q134 106 126 112 Q118 106 126 92 Z" fill="#0284C7" />
        <path d="M126 122 Q134 136 126 142 Q118 136 126 122 Z" fill="#0284C7" />
      </>
    ),
    strokes: (
      <>
        <path d="M44 46 H156" strokeWidth="10.5" />
        <path d="M48 76 V156" strokeWidth="10.5" />
        <path d="M48 76 H152 V152 Q152 162 140 156" strokeWidth="10.5" />
        <path d="M100 46 V156" strokeWidth="10.5" />
        <path d="M68 98 L80 108" strokeWidth="9.5" />
        <path d="M68 126 L80 136" strokeWidth="9.5" />
        <path d="M120 98 L132 108" strokeWidth="9.5" />
        <path d="M120 126 L132 136" strokeWidth="9.5" />
      </>
    ),
  }),

  // ======================== 3. ANIMALS & HARVEST (10) ========================
  quan: () => ({
    // 犬: playful golden puppy with perky ear (dot 丶), snout & wagging tail
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        <ellipse cx="100" cy="166" rx="56" ry="7" fill="#FDE68A" />
        {/* Warm golden puppy body & cheerful head */}
        <ellipse cx="96" cy="112" rx="40" ry="26" fill="#FBBF24" />
        <circle cx="118" cy="68" r="22" fill="#F59E0B" />
        {/* Perky ear matching the signature dot 丶 of 犬 */}
        <ellipse cx="134" cy="54" rx="9" ry="15" transform="rotate(28 134 54)" fill="#B45309" />
        {/* Puppy face: dark nose, bright eye, wagging tail */}
        <circle cx="114" cy="64" r="3.5" fill="#451A03" />
        <ellipse cx="136" cy="74" rx="5" ry="3.5" fill="#451A03" />
        <path d="M56 106 Q36 92 42 74" fill="none" stroke="#F59E0B" strokeWidth="9" strokeLinecap="round" />
        {/* Cute red collar */}
        <path d="M98 86 L124 94" stroke="#EF4444" strokeWidth="7" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M46 88 H152" strokeWidth="11.5" />
        <path d="M100 40 C96 100 76 138 44 162" strokeWidth="11.5" />
        <path d="M100 88 C116 122 134 146 160 162" strokeWidth="11.5" />
        <path d="M126 48 L140 64" strokeWidth="11" />
      </>
    ),
  }),

  ma: () => ({
    // 马: spirited chestnut horse with flowing orange mane, head, eye & galloping legs
    bg: '#FFF7ED',
    strokeColor: '#9A3412',
    art: (
      <>
        <ellipse cx="100" cy="166" rx="56" ry="7" fill="#FED7AA" />
        {/* Flowing flaming orange mane along left neck */}
        <path d="M62 46 Q36 60 52 76 Q34 90 56 104 L74 96 L72 46 Z" fill="#F97316" />
        {/* Horse head, arched neck & sturdy body */}
        <path d="M64 46 H134 L144 74 L126 94 H146 C146 130 136 156 116 162 L94 146 H60 Z" fill="#FDBA74" />
        {/* Pointed ears & bright eye */}
        <polygon points="74,46 82,26 94,46" fill="#EA580C" />
        <circle cx="116" cy="64" r="4.5" fill="#431407" />
        {/* Swishing tail */}
        <path d="M144 106 Q168 118 158 144" fill="none" stroke="#EA580C" strokeWidth="8" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 46 H134 L126 94" strokeWidth="11.5" />
        <path d="M66 50 L58 98 H144 C144 132 136 156 118 164 L102 154" strokeWidth="11.5" />
        <path d="M44 128 H126" strokeWidth="11.5" />
      </>
    ),
  }),

  niu: () => ({
    // 牛: friendly brown-and-cream cow face with curved horns & warm pink snout
    bg: '#FFFBEB',
    strokeColor: '#78350F',
    art: (
      <>
        {/* Curved golden horns rising cleanly from the top */}
        <path d="M68 42 Q42 54 58 78" fill="none" stroke="#F59E0B" strokeWidth="14" strokeLinecap="round" />
        <path d="M132 42 Q158 54 142 78" fill="none" stroke="#F59E0B" strokeWidth="14" strokeLinecap="round" />
        {/* Floppy ears */}
        <ellipse cx="44" cy="86" rx="16" ry="9" transform="rotate(-18 44 86)" fill="#B45309" />
        <ellipse cx="156" cy="86" rx="16" ry="9" transform="rotate(18 156 86)" fill="#B45309" />
        {/* Cute cow head & big warm pink snout */}
        <ellipse cx="100" cy="108" rx="44" ry="42" fill="#FDE68A" />
        <ellipse cx="100" cy="134" rx="32" ry="18" fill="#FDA4AF" />
        <circle cx="88" cy="132" r="4" fill="#9F1239" />
        <circle cx="112" cy="132" r="4" fill="#9F1239" />
        {/* Friendly eyes */}
        <circle cx="82" cy="96" r="4.5" fill="#451A03" />
        <circle cx="118" cy="96" r="4.5" fill="#451A03" />
      </>
    ),
    strokes: (
      <>
        <path d="M68 48 C62 68 54 84 44 96" strokeWidth="11.5" />
        <path d="M60 78 H144" strokeWidth="11" />
        <path d="M40 116 H160" strokeWidth="11.5" />
        <path d="M102 36 V166" strokeWidth="12" />
      </>
    ),
  }),

  yang: () => ({
    // 羊: fluffy cream woolly sheep with curved golden horns & rosy cheeks
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        {/* Twin curly horns at top matching 丶 and 丿 */}
        <path d="M74 44 Q52 34 52 58" fill="none" stroke="#F59E0B" strokeWidth="12" strokeLinecap="round" />
        <path d="M126 44 Q148 34 148 58" fill="none" stroke="#F59E0B" strokeWidth="12" strokeLinecap="round" />
        {/* Fluffy cloud-like cream wool fleece */}
        <circle cx="64" cy="92" r="24" fill="#FFFFFF" stroke="#FDE68A" strokeWidth="4" />
        <circle cx="136" cy="92" r="24" fill="#FFFFFF" stroke="#FDE68A" strokeWidth="4" />
        <circle cx="76" cy="126" r="22" fill="#FFFFFF" stroke="#FDE68A" strokeWidth="4" />
        <circle cx="124" cy="126" r="22" fill="#FFFFFF" stroke="#FDE68A" strokeWidth="4" />
        <circle cx="100" cy="104" r="38" fill="#FEF3C7" />
        {/* Cute sheep eyes & little nose */}
        <circle cx="84" cy="98" r="4" fill="#451A03" />
        <circle cx="116" cy="98" r="4" fill="#451A03" />
        <ellipse cx="100" cy="116" rx="8" ry="5" fill="#FB7185" />
      </>
    ),
    strokes: (
      <>
        <path d="M72 42 L84 60" strokeWidth="10.5" />
        <path d="M128 42 L114 60" strokeWidth="10.5" />
        <path d="M56 72 H144" strokeWidth="10.5" />
        <path d="M64 102 H136" strokeWidth="10.5" />
        <path d="M44 132 H156" strokeWidth="11" />
        <path d="M100 72 V166" strokeWidth="11.5" />
      </>
    ),
  }),

  yu_fish: () => ({
    // 鱼: vibrant ocean fish swimming upward (head ⺈ + scaled body 田 + tail 一)
    bg: '#E0F2FE',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Side fins */}
        <polygon points="64,86 36,104 64,116" fill="#38BDF8" />
        <polygon points="136,86 164,104 136,116" fill="#38BDF8" />
        {/* Pointed fish head */}
        <polygon points="100,28 60,72 140,72" fill="#0EA5E9" />
        {/* Bright scaled body */}
        <rect x="62" y="70" width="76" height="60" rx="14" fill="#38BDF8" />
        <path d="M72 96 Q86 108 100 96 Q114 108 128 96" fill="none" stroke="#E0F2FE" strokeWidth="5" strokeLinecap="round" />
        {/* Sweeping coral-orange tail fin */}
        <polygon points="78,128 122,128 158,162 100,150 42,162" fill="#F97316" />
        {/* Sparkling fish eye & bubbles */}
        <circle cx="92" cy="54" r="6" fill="#FFFFFF" />
        <circle cx="92" cy="54" r="3" fill="#0F172A" />
        <circle cx="148" cy="46" r="5" fill="#7DD3FC" />
        <circle cx="160" cy="34" r="3.5" fill="#7DD3FC" />
      </>
    ),
    strokes: (
      <>
        <path d="M94 34 C82 52 68 64 56 72" strokeWidth="9.5" />
        <path d="M88 46 H124 L108 68" strokeWidth="9.5" />
        <path d="M64 70 H136 V128 H64 Z" strokeWidth="9.5" />
        <path d="M100 70 V128" strokeWidth="9" />
        <path d="M64 98 H136" strokeWidth="9" />
        <path d="M42 154 H158" strokeWidth="11.5" />
      </>
    ),
  }),

  niao: () => ({
    // 鸟: cheerful bluebird with crest, golden beak, wing & perched twig
    bg: '#E0F2FE',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Branch perch matching bottom bar 一 */}
        <path d="M36 138 H162" stroke="#92400E" strokeWidth="9" strokeLinecap="round" opacity="0.65" />
        {/* Plump sky-blue bird body & tail */}
        <path
          d="M68 50 H126 C136 66 132 94 126 112 H148 C148 144 134 162 114 164 L66 122 Z"
          fill="#38BDF8"
        />
        {/* Golden crest & sunny beak */}
        <polygon points="98,28 84,52 106,52" fill="#0284C7" />
        <polygon points="128,60 160,70 128,80" fill="#F59E0B" />
        {/* Warm folded wing & bright eye */}
        <path d="M74 96 Q106 82 124 110 Q100 124 74 114 Z" fill="#0284C7" opacity="0.7" />
        <circle cx="102" cy="68" r="7" fill="#FFFFFF" />
        <circle cx="103" cy="68" r="3.5" fill="#0F172A" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 34 L88 52" strokeWidth="10.5" />
        <path d="M70 52 H128 L122 88" strokeWidth="10.5" />
        <path d="M94 68 L100 74" strokeWidth="9.5" />
        <path d="M70 52 V112 H148 C146 142 136 160 118 164 L104 156" strokeWidth="10.5" />
        <path d="M44 134 H134" strokeWidth="10.5" />
      </>
    ),
  }),

  chong: () => ({
    // 虫: cute smiling green caterpillar curled on a garden leaf
    bg: '#F7FEE7',
    strokeColor: '#3F6212',
    art: (
      <>
        {/* Big fresh leaf backdrop */}
        <ellipse cx="100" cy="112" rx="64" ry="48" fill="#BEF264" opacity="0.7" />
        {/* Caterpillar cute wide head (matching 口) with antennae */}
        <path d="M84 68 Q74 44 64 46 M116 68 Q126 44 136 46" fill="none" stroke="#65A30D" strokeWidth="5" strokeLinecap="round" />
        <circle cx="64" cy="46" r="5" fill="#FACC15" />
        <circle cx="136" cy="46" r="5" fill="#FACC15" />
        <rect x="58" y="68" width="84" height="46" rx="18" fill="#84CC16" />
        <circle cx="82" cy="88" r="6" fill="#FFFFFF" />
        <circle cx="82" cy="88" r="3" fill="#1A2E05" />
        <circle cx="118" cy="88" r="6" fill="#FFFFFF" />
        <circle cx="118" cy="88" r="3" fill="#1A2E05" />
        {/* Segmented curling body & tail */}
        <rect x="88" y="110" width="24" height="40" rx="12" fill="#4ADE80" />
        <ellipse cx="144" cy="142" rx="14" ry="10" fill="#84CC16" />
      </>
    ),
    strokes: (
      <>
        <path d="M62 72 H138 V112 H62 Z" strokeWidth="10.5" />
        <path d="M100 36 V146" strokeWidth="11" />
        <path d="M54 154 L142 138" strokeWidth="11" />
        <path d="M134 124 L152 156" strokeWidth="10.5" />
      </>
    ),
  }),

  he: () => ({
    // 禾: golden ripening rice stalk with heavy drooping grain ear at top
    bg: '#FEFCE8',
    strokeColor: '#A16207',
    art: (
      <>
        <ellipse cx="100" cy="166" rx="58" ry="8" fill="#BBF7D0" />
        {/* Heavy golden drooping grain ear at the top slant 丿 */}
        <ellipse cx="66" cy="52" rx="16" ry="9" transform="rotate(-18 66 52)" fill="#FACC15" />
        <ellipse cx="94" cy="44" rx="16" ry="9" transform="rotate(-14 94 44)" fill="#F59E0B" />
        <ellipse cx="122" cy="38" rx="16" ry="9" transform="rotate(-10 122 38)" fill="#FACC15" />
        {/* Graceful green rice leaves extending along the crossbar */}
        <path d="M40 88 Q70 72 100 88 Q130 72 160 88" fill="none" stroke="#22C55E" strokeWidth="14" strokeLinecap="round" opacity="0.7" />
        <rect x="94" y="54" width="12" height="110" rx="6" fill="#EAB308" opacity="0.65" />
      </>
    ),
    strokes: (
      <>
        <path d="M134 38 C110 44 82 48 62 52" strokeWidth="11.5" />
        <path d="M46 86 H154" strokeWidth="11" />
        <path d="M100 48 V166" strokeWidth="11.5" />
        <path d="M100 86 C82 118 64 140 42 156" strokeWidth="11" />
        <path d="M100 86 C118 118 136 140 158 156" strokeWidth="11" />
      </>
    ),
  }),

  mi: () => ({
    // 米: plump golden-cream rice grains radiating neatly around harvest cross
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        {/* Soft round woven harvest basket backdrop */}
        <circle cx="100" cy="100" r="68" fill="#FEF3C7" stroke="#FCD34D" strokeWidth="5" />
        {/* 4 plump glowing rice kernels in the 4 quadrants */}
        <ellipse cx="66" cy="64" rx="17" ry="10" transform="rotate(42 66 64)" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="3" />
        <ellipse cx="134" cy="64" rx="17" ry="10" transform="rotate(-42 134 64)" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="3" />
        <ellipse cx="64" cy="134" rx="17" ry="10" transform="rotate(-42 64 134)" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="3" />
        <ellipse cx="136" cy="134" rx="17" ry="10" transform="rotate(42 136 134)" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="3" />
      </>
    ),
    strokes: (
      <>
        <path d="M58 54 L76 74" strokeWidth="10.5" />
        <path d="M142 54 L124 74" strokeWidth="10.5" />
        <path d="M44 96 H156" strokeWidth="11" />
        <path d="M100 36 V166" strokeWidth="11.5" />
        <path d="M100 96 C82 126 64 146 42 158" strokeWidth="10.5" />
        <path d="M100 96 C118 126 136 146 158 158" strokeWidth="10.5" />
      </>
    ),
  }),

  zhu: () => ({
    // 竹: twin emerald bamboo stalks with distinct nodes & drooping pointed leaves
    bg: '#ECFDF5',
    strokeColor: '#15803D',
    art: (
      <>
        {/* Twin segmented green bamboo stalks */}
        <rect x="66" y="76" width="18" height="84" rx="7" fill="#4ADE80" />
        <rect x="132" y="76" width="18" height="84" rx="7" fill="#22C55E" />
        <path d="M64 106 H86 M64 134 H86 M130 106 H152 M130 134 H152" stroke="#166534" strokeWidth="4" strokeLinecap="round" />
        {/* Sharp drooping bamboo leaves */}
        <ellipse cx="46" cy="76" rx="22" ry="9" transform="rotate(-52 46 76)" fill="#22C55E" />
        <ellipse cx="86" cy="64" rx="16" ry="7" transform="rotate(14 86 64)" fill="#4ADE80" />
        <ellipse cx="112" cy="76" rx="22" ry="9" transform="rotate(-52 112 76)" fill="#16A34A" />
        <ellipse cx="154" cy="64" rx="16" ry="7" transform="rotate(14 154 64)" fill="#4ADE80" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 44 C56 68 48 86 38 100" strokeWidth="10.5" />
        <path d="M56 76 H94" strokeWidth="10" />
        <path d="M75 76 V156" strokeWidth="10.5" />
        <path d="M128 44 C120 68 112 86 102 100" strokeWidth="10.5" />
        <path d="M120 76 H162" strokeWidth="10" />
        <path d="M142 76 V152 Q142 164 128 158" strokeWidth="10.5" />
      </>
    ),
  }),

  // ======================== 4. HOME & OBJECTS (10) ========================
  mian: () => ({
    // 宀: cozy traditional gabled home roof with chimney & warm lit window
    bg: '#EFF6FF',
    strokeColor: '#1D4ED8',
    art: (
      <>
        {/* Peaked blue-slate roof tiles & chimney */}
        <rect x="92" y="34" width="16" height="24" rx="4" fill="#EF4444" />
        <polygon points="100,44 30,96 170,96" fill="#3B82F6" />
        <polygon points="100,56 48,92 152,92" fill="#60A5FA" />
        {/* Cozy house walls & glowing golden window */}
        <rect x="52" y="94" width="96" height="66" rx="10" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="4" />
        <rect x="78" y="110" width="44" height="36" rx="6" fill="#FDE047" />
        <path d="M100 110 V146 M78 128 H122" stroke="#D97706" strokeWidth="4" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 44 L106 62" strokeWidth="11.5" />
        <path d="M48 76 L40 106" strokeWidth="11.5" />
        <path d="M48 78 H154 L142 106" strokeWidth="11.5" />
      </>
    ),
  }),

  guang: () => ({
    // 广: open sunlit hillside pavilion/porch shelter with tiled overhang
    bg: '#EEF2FF',
    strokeColor: '#4338CA',
    art: (
      <>
        {/* Tiled porch overhang & left stone wall */}
        <path d="M48 56 H162 L152 72 H64 C60 112 52 142 36 164 H28 C44 134 50 96 48 56 Z" fill="#6366F1" />
        {/* Warm open shop/courtyard interior */}
        <path d="M64 72 H152 V158 H44 C56 130 62 102 64 72 Z" fill="#E0E7FF" />
        {/* Little hanging lantern inside open hall */}
        <line x1="112" y1="72" x2="112" y2="96" stroke="#F59E0B" strokeWidth="4" />
        <ellipse cx="112" cy="108" rx="14" ry="16" fill="#EF4444" />
        <ellipse cx="112" cy="108" rx="7" ry="14" fill="#FDE047" opacity="0.7" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 40 L108 56" strokeWidth="11.5" />
        <path d="M54 64 H156" strokeWidth="11.5" />
        <path d="M60 64 C58 106 50 138 38 162" strokeWidth="11.5" />
      </>
    ),
  }),

  men: () => ({
    // 门: warm traditional wooden double doors slightly ajar with golden knockers
    bg: '#FFF7ED',
    strokeColor: '#9A3412',
    art: (
      <>
        {/* Golden welcoming light spilling through open doorway */}
        <rect x="52" y="48" width="96" height="114" rx="10" fill="#FEF08A" />
        {/* Twin crimson-wood doors */}
        <rect x="46" y="64" width="38" height="98" rx="6" fill="#EA580C" />
        <rect x="116" y="48" width="38" height="114" rx="6" fill="#C2410C" />
        {/* Brass door knockers */}
        <circle cx="74" cy="112" r="6" fill="#FDE047" />
        <circle cx="126" cy="112" r="6" fill="#FDE047" />
        {/* Decorative top beam */}
        <rect x="42" y="42" width="116" height="12" rx="6" fill="#9A3412" opacity="0.3" />
      </>
    ),
    strokes: (
      <>
        <path d="M54 44 L66 58" strokeWidth="11.5" />
        <path d="M54 70 V162" strokeWidth="11.5" />
        <path d="M88 50 H146 V152 Q146 166 130 158" strokeWidth="11.5" />
      </>
    ),
  }),

  jin: () => ({
    // 金: gleaming gold ingots & nuggets sparkling beneath a treasure roof
    bg: '#FFFBEB',
    strokeColor: '#B45309',
    art: (
      <>
        {/* Golden temple/mine roof 人 */}
        <polygon points="100,28 36,88 164,88" fill="#F59E0B" />
        <polygon points="100,44 58,84 142,84" fill="#FDE047" />
        {/* Stacked gleaming gold bars inside earth */}
        <rect x="50" y="92" width="100" height="66" rx="10" fill="#FEF08A" stroke="#F59E0B" strokeWidth="4" />
        {/* Twin bright gold nuggets matching the two bottom dots */}
        <circle cx="72" cy="136" r="11" fill="#F59E0B" />
        <circle cx="128" cy="136" r="11" fill="#F59E0B" />
        <circle cx="70" cy="133" r="3.5" fill="#FFFFFF" />
        <circle cx="126" cy="133" r="3.5" fill="#FFFFFF" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 36 L44 88" strokeWidth="10.5" />
        <path d="M100 36 L156 88" strokeWidth="10.5" />
        <path d="M68 88 H132" strokeWidth="9.5" />
        <path d="M54 118 H146" strokeWidth="9.5" />
        <path d="M100 88 V156" strokeWidth="10.5" />
        <path d="M68 130 L78 144" strokeWidth="9.5" />
        <path d="M132 128 L120 144" strokeWidth="9.5" />
        <path d="M44 156 H156" strokeWidth="10.5" />
      </>
    ),
  }),

  yi: () => ({
    // 衣: vibrant purple-and-gold traditional Hanfu robe with crossed collar & flowing hem
    bg: '#F5F3FF',
    strokeColor: '#6D28D9',
    art: (
      <>
        {/* Flowing lavender-purple Hanfu robe & wide sleeves */}
        <path
          d="M44 62 H156 L168 112 L144 116 L158 160 L104 142 L68 160 L58 116 L34 112 Z"
          fill="#A78BFA"
        />
        {/* Golden crossed traditional collar & sash belt */}
        <path d="M78 62 L100 94 L122 62" fill="none" stroke="#FDE047" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="64" y="102" width="72" height="12" rx="6" fill="#F59E0B" />
        {/* Upright collar button */}
        <circle cx="100" cy="44" r="9" fill="#8B5CF6" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 38 L106 52" strokeWidth="10.5" />
        <path d="M46 62 H154" strokeWidth="10.5" />
        <path d="M94 62 C78 88 60 108 42 122" strokeWidth="10.5" />
        <path d="M74 96 V154 L104 136" strokeWidth="10.5" />
        <path d="M142 84 L116 106" strokeWidth="9.5" />
        <path d="M94 86 C114 118 134 142 158 158" strokeWidth="10.5" />
      </>
    ),
  }),

  shi_food: () => ({
    // 食: steaming covered rice bowl / warm delicious banquet tureen
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Fragrant rising steam wisps */}
        <path d="M62 46 Q56 34 64 24 M138 46 Q144 34 136 24" fill="none" stroke="#FB923C" strokeWidth="5" strokeLinecap="round" />
        {/* Domed bamboo steamer lid 人 */}
        <polygon points="100,28 38,76 162,76" fill="#F97316" />
        {/* Fluffy white rice heaped inside ceramic bowl */}
        <rect x="64" y="76" width="72" height="44" rx="10" fill="#FFFFFF" stroke="#EA580C" strokeWidth="4" />
        <rect x="68" y="92" width="64" height="26" rx="6" fill="#FDBA74" />
        {/* Bowl pedestal foot */}
        <path d="M72 120 L66 156 L104 142 L152 160 L124 120 Z" fill="#FB923C" opacity="0.72" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 34 L44 76" strokeWidth="9.5" />
        <path d="M100 34 L156 76" strokeWidth="9.5" />
        <path d="M98 56 L104 66" strokeWidth="8.5" />
        <path d="M70 76 H132 V114 H70" strokeWidth="8.5" />
        <path d="M70 95 H132" strokeWidth="8" />
        <path d="M70 76 V156 L104 140" strokeWidth="9.5" />
        <path d="M138 118 L114 134" strokeWidth="8.5" />
        <path d="M96 116 L150 160" strokeWidth="9.5" />
      </>
    ),
  }),

  si: () => ({
    // 糸: lustrous magenta silk spool & shimmering cocoon with trailing tassels
    bg: '#FDF2F8',
    strokeColor: '#BE185D',
    art: (
      <>
        {/* Twin figure-8 wound silk skeins */}
        <ellipse cx="94" cy="64" rx="34" ry="24" fill="#F472B6" opacity="0.78" />
        <ellipse cx="102" cy="96" rx="38" ry="22" fill="#EC4899" opacity="0.72" />
        <ellipse cx="94" cy="64" rx="16" ry="10" fill="#FDF2F8" opacity="0.65" />
        {/* Trailing silk tassel strands */}
        <path d="M100 116 V158 M72 124 L46 156 M128 124 L154 156" stroke="#F472B6" strokeWidth="14" strokeLinecap="round" opacity="0.6" />
        <circle cx="100" cy="116" r="8" fill="#FDE047" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 38 L70 72 H112" strokeWidth="9.5" />
        <path d="M122 58 L68 106 H130" strokeWidth="9.5" />
        <path d="M122 94 L138 114" strokeWidth="9" />
        <path d="M100 108 V154 Q100 164 88 158" strokeWidth="9.5" />
        <path d="M70 128 L48 152" strokeWidth="9.5" />
        <path d="M130 128 L152 152" strokeWidth="9.5" />
      </>
    ),
  }),

  che: () => ({
    // 车: cheerful blue-and-red chariot/cart with TWO distinct spoked wheels & axle
    bg: '#E0F2FE',
    strokeColor: '#0369A1',
    art: (
      <>
        {/* Twin spoked wheels flanking the main axle */}
        <circle cx="52" cy="132" r="22" fill="#0EA5E9" />
        <circle cx="52" cy="132" r="10" fill="#FEF08A" />
        <circle cx="148" cy="132" r="22" fill="#0EA5E9" />
        <circle cx="148" cy="132" r="10" fill="#FEF08A" />
        {/* Chariot wooden deck & bright roof canopy */}
        <rect x="54" y="64" width="92" height="58" rx="14" fill="#38BDF8" />
        <rect x="64" y="72" width="72" height="36" rx="8" fill="#FFFFFF" opacity="0.85" />
        <rect x="46" y="46" width="108" height="14" rx="7" fill="#F97316" />
      </>
    ),
    strokes: (
      <>
        <path d="M52 54 H148" strokeWidth="11" />
        <path d="M88 38 L58 98 H138" strokeWidth="11" />
        <path d="M42 130 H158" strokeWidth="11.5" />
        <path d="M100 66 V166" strokeWidth="11.5" />
      </>
    ),
  }),

  dao: () => ({
    // 刀: gleaming steel chef/saber blade with bright edge & warm wooden handle
    bg: '#F1F5F9',
    strokeColor: '#334155',
    art: (
      <>
        {/* Gleaming curved metallic blade */}
        <path
          d="M52 52 H148 C146 112 136 150 114 162 L94 146 C90 112 94 74 94 52 Z"
          fill="#94A3B8"
        />
        <path
          d="M96 54 H144 C142 106 134 142 116 154 L104 144 C102 110 100 78 96 54 Z"
          fill="#E2E8F0"
        />
        {/* Sparkling blade shine */}
        <path d="M132 70 C130 106 124 130 112 146" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
        {/* Warm wooden handle along the left curve 丿 */}
        <path d="M96 52 C88 104 68 138 42 160" fill="none" stroke="#D97706" strokeWidth="18" strokeLinecap="round" opacity="0.72" />
      </>
    ),
    strokes: (
      <>
        <path d="M54 54 H144 C142 108 134 146 116 158 L98 146" strokeWidth="12" />
        <path d="M96 54 C88 104 68 138 44 158" strokeWidth="12" />
      </>
    ),
  }),

  bei: () => ({
    // 贝: pearlescent ocean cowrie treasure shell with glowing pearl & twin legs
    bg: '#ECFEFF',
    strokeColor: '#0E7490',
    art: (
      <>
        {/* Domed iridescent turquoise cowrie shell */}
        <rect x="54" y="42" width="92" height="90" rx="34" fill="#22D3EE" />
        <rect x="66" y="52" width="68" height="70" rx="24" fill="#A5F3FC" />
        {/* Glowing golden pearl inside the shell */}
        <circle cx="100" cy="86" r="16" fill="#FEF08A" />
        <circle cx="95" cy="80" r="5" fill="#FFFFFF" />
        {/* Little ocean sand ripples below */}
        <ellipse cx="100" cy="164" rx="54" ry="7" fill="#FDE68A" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 46 V126" strokeWidth="11" />
        <path d="M64 46 H136 V126" strokeWidth="11" />
        <path d="M100 72 C98 112 82 142 52 162" strokeWidth="11.5" />
        <path d="M112 130 L146 160" strokeWidth="11.5" />
      </>
    ),
  }),

  // ======================== 5. ACTIONS & MOTION (10) ========================
  yan: () => ({
    // 言: cheerful speaking mouth emitting rising colorful voice/sound waves
    bg: '#F5F3FF',
    strokeColor: '#6D28D9',
    art: (
      <>
        {/* Rising speech bubble / sound-wave rings above the mouth */}
        <path d="M40 62 Q100 36 160 62" fill="none" stroke="#A78BFA" strokeWidth="16" strokeLinecap="round" opacity="0.65" />
        <path d="M58 84 Q100 70 142 84" fill="none" stroke="#C4B5FD" strokeWidth="12" strokeLinecap="round" />
        <path d="M58 104 Q100 94 142 104" fill="none" stroke="#DDD6FE" strokeWidth="10" strokeLinecap="round" />
        {/* Bright golden voice spark at top */}
        <circle cx="102" cy="40" r="10" fill="#FDE047" />
        {/* Speaking coral mouth at bottom matching 口 */}
        <rect x="60" y="120" width="80" height="42" rx="14" fill="#FB7185" />
        <rect x="70" y="130" width="60" height="22" rx="6" fill="#FFE4E6" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 36 L106 48" strokeWidth="10.5" />
        <path d="M44 62 H156" strokeWidth="10.5" />
        <path d="M64 84 H136" strokeWidth="9.5" />
        <path d="M64 104 H136" strokeWidth="9.5" />
        <path d="M64 124 H136 V158 H64 Z" strokeWidth="9.5" />
      </>
    ),
  }),

  chuo: () => ({
    // 辵: authentic 7-stroke 辵 — stepping footprints (彳-top) over a striding foot (止) on a winding road
    bg: '#FAF5FF',
    strokeColor: '#7E22CE',
    art: (
      <>
        {/* Winding lavender journey road */}
        <path d="M32 152 Q100 132 168 158" fill="none" stroke="#D8B4FE" strokeWidth="22" strokeLinecap="round" />
        {/* Three colorful stepping trail marks above */}
        <ellipse cx="102" cy="52" rx="34" ry="11" transform="rotate(-14 102 52)" fill="#C084FC" opacity="0.65" />
        <ellipse cx="102" cy="76" rx="36" ry="11" transform="rotate(-14 102 76)" fill="#A855F7" opacity="0.5" />
        {/* Striding traveler boot/foot below */}
        <rect x="86" y="96" width="28" height="44" rx="10" fill="#F59E0B" opacity="0.72" />
        <circle cx="146" cy="50" r="9" fill="#FDE047" />
      </>
    ),
    strokes: (
      <>
        {/* Authentic 辵 (7 strokes): 3 left-slanted steps + 止/龰 striding foot */}
        <path d="M126 38 L76 54" strokeWidth="9.5" />
        <path d="M130 58 L72 76" strokeWidth="9.5" />
        <path d="M136 78 L66 98" strokeWidth="9.5" />
        <path d="M100 88 V142" strokeWidth="10.5" />
        <path d="M100 112 H138" strokeWidth="9.5" />
        <path d="M68 112 C62 132 52 148 40 160" strokeWidth="10.5" />
        <path d="M62 132 C94 148 128 158 164 160" strokeWidth="11" />
      </>
    ),
  }),

  zou: () => ({
    // 走: energetic sprinter swinging arms & striding fast with emerald wind trails
    bg: '#ECFDF5',
    strokeColor: '#047857',
    art: (
      <>
        <ellipse cx="100" cy="164" rx="64" ry="8" fill="#A7F3D0" />
        {/* Joyful runner head & swinging emerald jersey */}
        <circle cx="100" cy="40" r="13" fill="#FDBA74" />
        <rect x="64" y="54" width="72" height="42" rx="14" fill="#34D399" opacity="0.82" />
        {/* Striding legs & bright sneakers */}
        <ellipse cx="44" cy="160" rx="12" ry="6" fill="#059669" />
        <ellipse cx="158" cy="160" rx="12" ry="6" fill="#059669" />
        {/* Speed wind dashes */}
        <path d="M26 70 H48 M22 98 H42" stroke="#10B981" strokeWidth="5" strokeLinecap="round" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 62 H136" strokeWidth="9.5" />
        <path d="M100 38 V92" strokeWidth="10.5" />
        <path d="M44 92 H156" strokeWidth="10.5" />
        <path d="M100 92 V140" strokeWidth="10.5" />
        <path d="M100 116 H140" strokeWidth="9.5" />
        <path d="M72 112 C64 134 54 150 42 162" strokeWidth="10.5" />
        <path d="M66 134 C96 148 128 158 162 162" strokeWidth="10.5" />
      </>
    ),
  }),

  chi: () => ({
    // 彳: twin cheerful indigo footprints stepping forward along a cobblestone lane
    bg: '#EEF2FF',
    strokeColor: '#4338CA',
    art: (
      <>
        {/* Vertical street lane */}
        <rect x="92" y="96" width="24" height="72" rx="10" fill="#C7D2FE" />
        {/* Upper footprint & toes */}
        <ellipse cx="98" cy="62" rx="28" ry="13" transform="rotate(-34 98 62)" fill="#818CF8" />
        <circle cx="128" cy="40" r="5" fill="#6366F1" />
        {/* Lower footprint & toes */}
        <ellipse cx="98" cy="100" rx="30" ry="13" transform="rotate(-34 98 100)" fill="#6366F1" />
        <circle cx="132" cy="74" r="5" fill="#4F46E5" />
      </>
    ),
    strokes: (
      <>
        <path d="M126 42 L74 80" strokeWidth="12" />
        <path d="M132 76 L68 122" strokeWidth="12" />
        <path d="M104 102 V164" strokeWidth="12" />
      </>
    ),
  }),

  li: () => ({
    // 力: flexing bicep / sturdy wooden plow with golden energy burst at top peak
    bg: '#FEF2F2',
    strokeColor: '#B91C1C',
    art: (
      <>
        {/* Golden energy burst where 丿 pierces cleanly ABOVE 𠃌 */}
        <circle cx="104" cy="38" r="18" fill="#FDE047" />
        <path d="M84 26 L90 34 M124 26 L118 34 M104 16 V24" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
        {/* Strong coral flexing muscle / plow curve */}
        <path
          d="M52 72 H146 C146 122 136 156 114 164 L92 146 C94 114 96 90 98 72 Z"
          fill="#FCA5A5"
        />
        <path d="M104 38 C96 98 76 138 42 164" fill="none" stroke="#EF4444" strokeWidth="22" strokeLinecap="round" opacity="0.4" />
      </>
    ),
    strokes: (
      <>
        <path d="M52 74 H144 C142 122 134 154 116 162 L98 148" strokeWidth="12" />
        <path d="M104 36 C96 98 76 138 44 162" strokeWidth="12" />
      </>
    ),
  }),

  pu: () => ({
    // 攴: authentic 4-stroke 攴 — teacher's golden pointer stick (卜 top) held by active hand (又 bottom)
    bg: '#FAF5FF',
    strokeColor: '#7E22CE',
    art: (
      <>
        {/* Sparkling magic teaching pointer 卜 at top */}
        <rect x="92" y="34" width="16" height="54" rx="8" fill="#A855F7" opacity="0.65" />
        <circle cx="144" cy="56" r="14" fill="#FDE047" />
        <path d="M144 36 V42 M162 56 H156 M156 44 L152 48" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
        {/* Warm active hand clasp 又 below */}
        <circle cx="100" cy="126" r="36" fill="#E9D5FF" />
        <path d="M64 96 H134 C122 128 96 150 54 162" fill="none" stroke="#FDBA74" strokeWidth="18" strokeLinecap="round" opacity="0.7" />
      </>
    ),
    strokes: (
      <>
        {/* Authentic 攴 (4 strokes): 卜 on top + 又 underneath */}
        <path d="M100 34 V90" strokeWidth="11" />
        <path d="M100 60 H144" strokeWidth="10.5" />
        <path d="M62 92 H136 C122 126 92 148 48 162" strokeWidth="11.5" />
        <path d="M68 104 C92 130 122 148 156 162" strokeWidth="11.5" />
      </>
    ),
  }),

  jian: () => ({
    // 见: bright curious sparkling eye perched on two lively exploring legs
    bg: '#EFF6FF',
    strokeColor: '#1D4ED8',
    art: (
      <>
        {/* Luminous giant eye frame */}
        <rect x="58" y="38" width="84" height="82" rx="18" fill="#60A5FA" />
        <rect x="68" y="48" width="64" height="62" rx="12" fill="#FFFFFF" />
        <circle cx="100" cy="78" r="20" fill="#2563EB" />
        <circle cx="100" cy="78" r="9" fill="#0F172A" />
        <circle cx="106" cy="72" r="4.5" fill="#FFFFFF" />
        {/* Little sneakers on the exploring legs */}
        <ellipse cx="46" cy="162" rx="12" ry="6" fill="#3B82F6" />
        <ellipse cx="144" cy="162" rx="14" ry="6" fill="#3B82F6" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 44 V116" strokeWidth="10.5" />
        <path d="M64 44 H136 V116" strokeWidth="10.5" />
        <path d="M98 74 C94 118 76 146 46 162" strokeWidth="11.5" />
        <path d="M108 112 V146 Q108 162 132 162 H152 V142" strokeWidth="11.5" />
      </>
    ),
  }),

  you: () => ({
    // 又: warm reaching right hand clasping forward (thumb + fingers = ㇇ + ㇏)
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Warm welcoming peach hand & wrist */}
        <circle cx="100" cy="108" r="46" fill="#FED7AA" />
        <path d="M52 56 H142 C126 108 92 142 46 160" fill="none" stroke="#FB923C" strokeWidth="24" strokeLinecap="round" opacity="0.65" />
        <path d="M62 76 C88 114 118 144 156 160" fill="none" stroke="#FDBA74" strokeWidth="22" strokeLinecap="round" opacity="0.75" />
        {/* Friendly sparkle at clasp */}
        <circle cx="100" cy="104" r="10" fill="#FEF08A" />
      </>
    ),
    strokes: (
      <>
        <path d="M56 56 H140 C124 106 90 142 46 160" strokeWidth="12" />
        <path d="M62 76 C88 114 118 144 156 160" strokeWidth="12" />
      </>
    ),
  }),

  bing: () => ({
    // 疒: cozy clinic shelter with red health cross + 2 glowing amber fever drops on left
    bg: '#ECFDF5',
    strokeColor: '#047857',
    art: (
      <>
        {/* Clinic canopy & white hospital bed card */}
        <path d="M56 60 H158 V158 H44 C54 130 58 96 56 60 Z" fill="#A7F3D0" />
        <rect x="78" y="84" width="72" height="62" rx="14" fill="#FFFFFF" />
        {/* Crisp red clinic cross */}
        <path d="M100 115 H128 M114 101 V129" stroke="#EF4444" strokeWidth="9" strokeLinecap="round" />
        {/* Bright golden highlight behind the 2 signature left ticks so kids spot 疒 vs 广 */}
        <ellipse cx="42" cy="106" rx="18" ry="30" fill="#FDE047" />
      </>
    ),
    strokes: (
      <>
        <path d="M102 38 L108 52" strokeWidth="10.5" />
        <path d="M58 60 H154" strokeWidth="10.5" />
        <path d="M62 60 C60 106 54 138 44 162" strokeWidth="10.5" />
        <path d="M38 86 L52 96" strokeWidth="10" />
        <path d="M36 126 L54 114" strokeWidth="10" />
      </>
    ),
  }),

  shi_spirit: () => ({
    // 示: ceremonial wooden blessing altar beneath glowing celestial rays
    bg: '#F5F3FF',
    strokeColor: '#6D28D9',
    art: (
      <>
        {/* Golden celestial blessing rays shining from heaven */}
        <ellipse cx="100" cy="48" rx="56" ry="20" fill="#FDE047" opacity="0.72" />
        {/* Ceremonial purple-wood altar tabletop & pillar */}
        <rect x="42" y="76" width="116" height="18" rx="8" fill="#A78BFA" />
        <rect x="90" y="92" width="20" height="66" rx="8" fill="#8B5CF6" opacity="0.72" />
        {/* Twin warm festive glowing lanterns */}
        <circle cx="54" cy="136" r="14" fill="#F59E0B" />
        <circle cx="146" cy="136" r="14" fill="#F59E0B" />
        <circle cx="54" cy="136" r="6" fill="#FEF08A" />
        <circle cx="146" cy="136" r="6" fill="#FEF08A" />
      </>
    ),
    strokes: (
      <>
        <path d="M66 50 H134" strokeWidth="10.5" />
        <path d="M44 84 H156" strokeWidth="11.5" />
        <path d="M100 84 V154 Q100 166 86 158" strokeWidth="11.5" />
        <path d="M66 112 L48 144" strokeWidth="10.5" />
        <path d="M134 112 L152 144" strokeWidth="10.5" />
      </>
    ),
  }),

  // ======================== 6. SYMBOLS & LANDFORMS (10) ========================
  tian: () => ({
    // 田: aerial view of 4 lush irrigated terraced rice-field plots
    bg: '#F7FEE7',
    strokeColor: '#3F6212',
    art: (
      <>
        {/* Earthen border dikes + 4 rich alternating paddy fields */}
        <rect x="46" y="44" width="108" height="112" rx="14" fill="#84CC16" />
        <rect x="54" y="52" width="44" height="46" rx="4" fill="#A3E635" />
        <rect x="102" y="52" width="44" height="46" rx="4" fill="#4ADE80" />
        <rect x="54" y="102" width="44" height="46" rx="4" fill="#4ADE80" />
        <rect x="102" y="102" width="44" height="46" rx="4" fill="#FACC15" opacity="0.85" />
        {/* Tiny rice rows inside plots */}
        <path d="M62 66 H90 M62 82 H90 M110 118 H138 M110 134 H138" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" opacity="0.65" />
      </>
    ),
    strokes: (
      <>
        <path d="M52 50 H148 V150 H52 Z" strokeWidth="11.5" />
        <path d="M100 50 V150" strokeWidth="10" />
        <path d="M52 100 H148" strokeWidth="10" />
      </>
    ),
  }),

  wei: () => ({
    // 囗: grand crenelated terracotta fortress/city border wall wrapping a peaceful courtyard
    bg: '#FFF1F2',
    strokeColor: '#BE123C',
    art: (
      <>
        {/* Crenelated fortress wall battlements */}
        <rect x="34" y="34" width="132" height="132" rx="14" fill="#FB7185" />
        <rect x="52" y="52" width="96" height="96" rx="10" fill="#ECFDF5" />
        {/* Peaceful green courtyard & central jewel inside the walls */}
        <rect x="74" y="74" width="52" height="52" rx="10" fill="#FFFFFF" stroke="#FDA4AF" strokeWidth="4" strokeDasharray="6 5" />
        <circle cx="100" cy="100" r="10" fill="#34D399" />
      </>
    ),
    strokes: (
      <>
        <path d="M42 42 V158" strokeWidth="12" />
        <path d="M42 42 H158 V158" strokeWidth="12" />
        <path d="M42 158 H158" strokeWidth="12" />
      </>
    ),
  }),

  da: () => ({
    // 大: joyful giant/person stretching both arms & legs wide open ("BIG!")
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Radiant sunburst showing BIG expansion */}
        <circle cx="100" cy="96" r="64" fill="#FFEDD5" />
        <path d="M26 82 L36 82 M164 82 L174 82" stroke="#F59E0B" strokeWidth="6" strokeLinecap="round" />
        {/* Cheerful head & wide outstretched arms */}
        <circle cx="100" cy="40" r="17" fill="#FDBA74" />
        <circle cx="94" cy="38" r="2.5" fill="#431407" />
        <circle cx="106" cy="38" r="2.5" fill="#431407" />
        <path d="M94 46 Q100 51 106 46" fill="none" stroke="#9A3412" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="36" y="72" width="128" height="20" rx="10" fill="#FB923C" opacity="0.82" />
        <circle cx="38" cy="82" r="9" fill="#FDBA74" />
        <circle cx="162" cy="82" r="9" fill="#FDBA74" />
      </>
    ),
    strokes: (
      <>
        <path d="M40 82 H160" strokeWidth="12" />
        <path d="M100 38 C98 98 76 138 42 164" strokeWidth="12" />
        <path d="M100 88 C118 124 138 148 162 164" strokeWidth="12" />
      </>
    ),
  }),

  xiao: () => ({
    // 小: three adorable tiny sparkling dewdrop seeds contrasting smallness
    bg: '#FDF2F8',
    strokeColor: '#BE185D',
    art: (
      <>
        {/* Three cute colorful little drops / pebbles */}
        <circle cx="100" cy="98" r="22" fill="#F9A8D4" />
        <circle cx="52" cy="112" r="18" fill="#FBCFE8" stroke="#F472B6" strokeWidth="3.5" />
        <circle cx="148" cy="112" r="18" fill="#FBCFE8" stroke="#F472B6" strokeWidth="3.5" />
        {/* Tiny sparkles */}
        <circle cx="100" cy="44" r="6" fill="#FDE047" />
        <circle cx="46" cy="74" r="4" fill="#F472B6" />
        <circle cx="154" cy="74" r="4" fill="#F472B6" />
      </>
    ),
    strokes: (
      <>
        <path d="M100 40 V152 Q100 166 86 158" strokeWidth="12" />
        <path d="M64 88 L46 126" strokeWidth="11.5" />
        <path d="M136 88 L154 126" strokeWidth="11.5" />
      </>
    ),
  }),

  yu_jade: () => ({
    // 玉: three lustrous emerald jade discs strung on a golden silk cord + gleaming gem
    bg: '#ECFDF5',
    strokeColor: '#047857',
    art: (
      <>
        {/* Golden silk string down the middle */}
        <rect x="94" y="34" width="12" height="132" rx="6" fill="#F59E0B" />
        {/* Three gleaming emerald jade discs */}
        <rect x="46" y="42" width="108" height="24" rx="12" fill="#34D399" />
        <rect x="54" y="88" width="92" height="24" rx="12" fill="#10B981" />
        <rect x="38" y="138" width="124" height="24" rx="12" fill="#34D399" />
        {/* Sparkling jade gem diamond matching the signature dot 丶 */}
        <polygon points="138,106 154,124 138,142 122,124" fill="#FDE047" stroke="#059669" strokeWidth="3" />
      </>
    ),
    strokes: (
      <>
        <path d="M56 54 H144" strokeWidth="10.5" />
        <path d="M62 100 H138" strokeWidth="10.5" />
        <path d="M44 150 H156" strokeWidth="11.5" />
        <path d="M100 54 V150" strokeWidth="11.5" />
        <path d="M128 114 L144 132" strokeWidth="10.5" />
      </>
    ),
  }),

  bai: () => ({
    // 白: luminous pure-white dawn pearl/sun crowned with a bright first ray of morning light
    bg: '#E0F2FE',
    strokeColor: '#334155',
    art: (
      <>
        {/* Soft dawn sky halo */}
        <circle cx="100" cy="108" r="64" fill="#BAE6FD" opacity="0.7" />
        {/* Golden first ray of morning light at top 丿 */}
        <circle cx="104" cy="36" r="16" fill="#FDE047" />
        <path d="M80 28 L88 34 M128 28 L120 34" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
        {/* Pure radiant white frame */}
        <rect x="54" y="58" width="92" height="102" rx="18" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="4" />
        <ellipse cx="84" cy="84" rx="14" ry="8" fill="#F1F5F9" />
      </>
    ),
    strokes: (
      <>
        <path d="M104 34 L88 60" strokeWidth="11.5" />
        <path d="M58 60 V156" strokeWidth="11.5" />
        <path d="M58 60 H142 V156" strokeWidth="11.5" />
        <path d="M58 108 H142" strokeWidth="10" />
        <path d="M58 156 H142" strokeWidth="11.5" />
      </>
    ),
  }),

  xue: () => ({
    // 穴: cozy rocky mountain cave archway (八) under an earthen overhang roof (宀)
    bg: '#F0FDFA',
    strokeColor: '#0F766E',
    art: (
      <>
        {/* Rocky hillside dome */}
        <path d="M28 156 C32 76 60 44 100 44 C140 44 168 76 172 156 Z" fill="#5EEAD4" />
        <path d="M40 72 H160 L150 96 H50 Z" fill="#14B8A6" opacity="0.6" />
        {/* Warm glowing cave archway opening */}
        <path d="M56 156 C60 110 78 96 100 96 C122 96 140 110 144 156 Z" fill="#134E4A" />
        <path d="M72 156 C76 126 86 116 100 116 C114 116 124 126 128 156 Z" fill="#FEF08A" opacity="0.85" />
      </>
    ),
    strokes: (
      <>
        <path d="M98 40 L106 56" strokeWidth="10.5" />
        <path d="M48 70 L40 98" strokeWidth="10.5" />
        <path d="M48 72 H154 L144 98" strokeWidth="10.5" />
        <path d="M84 106 L52 152" strokeWidth="11.5" />
        <path d="M116 106 L148 152" strokeWidth="11.5" />
      </>
    ),
  }),

  bing_ice: () => ({
    // 冫: two crisp faceted glacier-blue ice crystals with sparkling snowflake
    bg: '#E0F2FE',
    strokeColor: '#0284C7',
    art: (
      <>
        {/* Two sharp faceted blue glacier icicles matching 丶 and ㇀ */}
        <polygon points="54,44 104,76 62,92" fill="#38BDF8" />
        <polygon points="58,52 92,74 66,82" fill="#E0F2FE" opacity="0.7" />
        <polygon points="48,152 118,104 88,158" fill="#0EA5E9" />
        <polygon points="60,144 104,114 84,146" fill="#BAE6FD" opacity="0.8" />
        {/* Delicate crisp winter snowflake */}
        <path
          d="M144 68 V104 M126 86 H162 M131 73 L157 99 M157 73 L131 99"
          stroke="#0284C7"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="144" cy="86" r="5" fill="#FFFFFF" />
      </>
    ),
    strokes: (
      <>
        <path d="M64 56 L92 78" strokeWidth="13" />
        <path d="M58 144 L106 112" strokeWidth="13" />
      </>
    ),
  }),

  fu_left: () => ({
    // 阜: authentic 8-stroke 阜 — sunlit terraced hillside cliff steps + rising sun
    bg: '#FFF7ED',
    strokeColor: '#C2410C',
    art: (
      <>
        {/* Bright rising sun beside terraced hill */}
        <circle cx="152" cy="54" r="18" fill="#FDE047" />
        {/* Stacked warm terracotta hillside terraces matching 阜 */}
        <rect x="64" y="54" width="66" height="28" rx="6" fill="#FDBA74" />
        <rect x="64" y="88" width="76" height="32" rx="6" fill="#FB923C" />
        <path d="M36 140 H164 L158 164 H42 Z" fill="#F59E0B" opacity="0.55" />
      </>
    ),
    strokes: (
      <>
        {/* Authentic 阜 (8 strokes): top slant + stacked terrace boxes + 十 base */}
        <path d="M104 34 L80 54" strokeWidth="9.5" />
        <path d="M66 54 V120" strokeWidth="10" />
        <path d="M66 54 H130 V80 H66" strokeWidth="9.5" />
        <path d="M66 94 H136 V120 H66" strokeWidth="9.5" />
        <path d="M40 142 H160" strokeWidth="10.5" />
        <path d="M100 120 V168" strokeWidth="11" />
      </>
    ),
  }),

  yi_right: () => ({
    // 邑: authentic 7-stroke 邑 — walled town plaza (口 top) over cozy settlement (巴 bottom)
    bg: '#F5F3FF',
    strokeColor: '#6D28D9',
    art: (
      <>
        {/* Top walled town square 口 with tiny red-roofed houses */}
        <rect x="62" y="38" width="76" height="44" rx="10" fill="#C4B5FD" />
        <polygon points="100,44 76,62 124,62" fill="#F43F5E" opacity="0.7" />
        {/* Bustling town district & road curving around 巴 below */}
        <path d="M56 92 H144 V134 H56 Z" fill="#DDD6FE" />
        <path d="M58 92 V146 Q58 164 100 164 H154 V136" fill="none" stroke="#A78BFA" strokeWidth="16" strokeLinecap="round" opacity="0.55" />
        <circle cx="144" cy="48" r="8" fill="#FDE047" />
      </>
    ),
    strokes: (
      <>
        {/* Authentic 邑 (7 strokes): 口 top + 巴 bottom */}
        <path d="M68 42 H132 V78 H68 Z" strokeWidth="9.5" />
        <path d="M58 94 H140 V128 H58" strokeWidth="9.5" />
        <path d="M100 94 V128" strokeWidth="9.5" />
        <path d="M58 94 V146 Q58 162 100 162 H152 V138" strokeWidth="10.5" />
      </>
    ),
  }),
};

export function hasPictographScene(radicalId: string): boolean {
  return Boolean(SCENE_MAP[radicalId]);
}

export const RadicalPictographSvg: React.FC<PictographSvgProps> = ({
  radicalId,
  char,
  morphProgress = 0,
  isVariant = false,
  accentColor = '#B91C1C',
  compact = false,
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, morphProgress));
  const t = clamped / 100;

  const sceneBuilder = SCENE_MAP[radicalId];

  // Extended Kangxi radicals (154 items beyond the 60 core pictographs):
  // Render a serene calligraphic seal & authentic stroke tile instead of misusing SCENE_MAP.ren.
  if (!sceneBuilder) {
    const offlineStrokes = !compact && !isVariant ? getOfflineCharacterStrokes(char) : null;
    const strokeMixToInk = !compact && t > 0.35;
    const glyphColor = isVariant || t > 0.6 ? '#1C1917' : accentColor;

    return (
      <div
        className={`relative flex items-center justify-center select-none ${className}`}
        data-morph={clamped}
        data-calligraphic-fallback="true"
      >
        <svg viewBox="0 0 200 200" aria-hidden="true" className="h-full w-full">
          <rect
            x="8"
            y="8"
            width="184"
            height="184"
            rx="36"
            fill={accentColor}
            fillOpacity={compact ? 0.09 : Math.max(0.05, 0.12 - t * 0.06)}
          />
          <rect
            x="22"
            y="22"
            width="156"
            height="156"
            rx="28"
            fill="none"
            stroke={accentColor}
            strokeOpacity={compact ? 0.16 : Math.max(0.08, 0.22 - t * 0.1)}
            strokeWidth="1.5"
            strokeDasharray={t > 0.2 && t < 0.85 ? '6 4' : undefined}
          />
          {!compact && (isVariant || t > 0.25) && (
            <g
              stroke="#D6D3D1"
              strokeWidth="1.5"
              strokeDasharray="4 5"
              style={{ opacity: isVariant ? 0.6 : Math.min(0.65, (t - 0.25) * 0.9) }}
            >
              <line x1="100" y1="24" x2="100" y2="176" />
              <line x1="24" y1="100" x2="176" y2="100" />
            </g>
          )}
          {offlineStrokes && (
            <g transform="translate(100,104) scale(0.148,-0.148) translate(-512,-430)">
              {offlineStrokes.strokes.map((pathD, sIdx) => (
                <path
                  key={`${char}-ext-s-${sIdx}`}
                  d={pathD}
                  fill={strokeMixToInk ? '#1C1917' : accentColor}
                  fillOpacity={t > 0.35 && t < 0.8 ? 0.82 : 1}
                  stroke={t > 0.35 && t < 0.75 ? accentColor : 'none'}
                  strokeWidth={t > 0.35 && t < 0.75 ? 10 : 0}
                />
              ))}
            </g>
          )}
        </svg>
        {(compact || !offlineStrokes) && (
          <span
            className={`font-hanzi pointer-events-none absolute inset-0 flex items-center justify-center leading-none font-normal transition-colors duration-200 ${
              compact ? 'text-[30px]' : 'text-[100px] sm:text-[114px]'
            }`}
            style={{ color: glyphColor }}
          >
            {char}
          </span>
        )}
      </div>
    );
  }

  // Peel-away 3-phase morph:
  // - 0% (Tranh) & compact grid: vivid Chineasy art at 100% + integrated colored stroke guide (0.58)
  // - 50% (Gợi nét): art gently recedes (0.14) while ink-black stroke skeleton pops crisply (1.0) on Mi Zi Ge crosshair
  // - 100% (Chữ Hán): clean handoff to authentic serif Hanzi glyph with zero double-exposure
  // - isVariant (亻/氵/灬/辶/阝): crisp combining form on clean crosshair tile with ZERO ghost collision
  const artOpacity = isVariant
    ? 0
    : compact
      ? 1
      : Math.max(0, 1 - t * 1.65);

  const skeletonOpacity = isVariant
    ? 0
    : compact
      ? 0.56
      : t <= 0.45
        ? 0.58 + (t / 0.45) * 0.42
        : t < 0.65
          ? 1
          : Math.max(0, 1 - (t - 0.65) / 0.28);

  const hanziOpacity = compact
    ? 0
    : isVariant
      ? 1
      : Math.max(0, Math.min(1, (t - 0.58) / 0.34));

  const spec = sceneBuilder();
  const activeStrokeColor = !compact && t > 0.3 ? '#1C1917' : spec.strokeColor;

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      data-morph={clamped}
    >
      <svg
        viewBox="0 0 200 200"
        aria-hidden="true"
        className="h-full w-full"
      >
        {/* Warm serene backdrop tile */}
        <rect
          x="8"
          y="8"
          width="184"
          height="184"
          rx="36"
          fill={spec.bg}
          style={{ opacity: compact ? 1 : isVariant ? 0.55 : Math.max(0.32, 1 - t * 0.68) }}
        />

        {/* Quiet Mi Zi Ge calligraphy guide crosshair */}
        {!compact && (isVariant || t > 0.25) && (
          <g
            stroke="#D6D3D1"
            strokeWidth="1.5"
            strokeDasharray="4 5"
            style={{ opacity: isVariant ? 0.6 : Math.min(0.65, (t - 0.25) * 0.9) }}
          >
            <line x1="100" y1="22" x2="100" y2="178" />
            <line x1="22" y1="100" x2="178" y2="100" />
          </g>
        )}

        {/* Layer A: Vivid Chineasy Pictorial Illustration */}
        <g
          style={{
            opacity: artOpacity,
            transition: 'opacity 140ms ease-out',
          }}
        >
          {spec.art}
        </g>

        {/* Layer B: Authentic Hanzi Stroke Skeleton */}
        <g
          {...STROKE_STYLE}
          stroke={activeStrokeColor}
          color={activeStrokeColor}
          style={{
            opacity: skeletonOpacity,
            transition: 'opacity 140ms ease-out, stroke 180ms ease-out',
          }}
        >
          {spec.strokes}
        </g>
      </svg>

      {/* Layer C: Crisp Hanzi Glyph (exact coordinate handoff, or clean combining variant) */}
      {!compact && hanziOpacity > 0.01 && (
        <span
          className="font-hanzi pointer-events-none absolute inset-0 flex items-center justify-center text-[104px] leading-none font-normal text-stone-900 sm:text-[118px]"
          style={{
            opacity: hanziOpacity,
            transition: 'opacity 140ms ease-out',
          }}
        >
          {char}
        </span>
      )}
    </div>
  );
};
