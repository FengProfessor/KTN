import React, { useId } from 'react';
import type { HanziStoryCard, StoryMascotId, StoryStageId } from '../data/hanziStoryCards';

export interface RadicalStorySceneSvgProps {
  /** Full story card (preferred) */
  card?: Pick<HanziStoryCard, 'mascotId' | 'stageId' | 'char'>;
  /** Or direct scene specification */
  mascotId?: StoryMascotId;
  stageId?: StoryStageId;
  char?: string;
  /** Additional className for sizing/border control */
  className?: string;
  /** Accessible label describing the illustration */
  ariaLabel?: string;
}

const INK = '#4A2E1B';
const CHEEK = '#FCA5A5';
const CREAM = '#FAF8F5';
const SW = 2.2;

/** Left-facing expressive cartoon eyes + rosy cheeks + gentle smile */
function CartoonFace({
  cx,
  cy,
  scale = 1,
  happyClosed = false,
  eyeColor = INK,
}: {
  cx: number;
  cy: number;
  scale?: number;
  happyClosed?: boolean;
  eyeColor?: string;
}) {
  return (
    <g transform={`translate(${cx} ${cy}) scale(${scale})`}>
      {/* Rosy cheeks */}
      <ellipse cx={-10} cy={4} rx={4.2} ry={2.4} fill={CHEEK} opacity={0.78} />
      <ellipse cx={7} cy={4} rx={3.6} ry={2.2} fill={CHEEK} opacity={0.72} />
      {/* Eyes (shifted slightly left so actor faces leftward) */}
      {happyClosed ? (
        <>
          <path d="M -10 -2 Q -7.2 -5.2 -4.5 -2" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
          <path d="M 1.5 -2 Q 4.2 -5.2 7 -2" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx={-7.5} cy={-2} r={2.4} fill={eyeColor} />
          <circle cx={-8.2} cy={-2.8} r={0.85} fill="#FFFFFF" />
          <circle cx={4.2} cy={-2} r={2.4} fill={eyeColor} />
          <circle cx={3.5} cy={-2.8} r={0.85} fill="#FFFFFF" />
        </>
      )}
      {/* Smile */}
      <path d="M -4.2 3.8 Q -1.5 7 1.5 3.8" fill="none" stroke={INK} strokeWidth={1.7} strokeLinecap="round" />
    </g>
  );
}

/** Shared soft cloud helper */
function Cloud({ x, y, s = 1, fill = '#FFFDF9' }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d="M -18 6 C -22 6 -25 2 -23 -2 C -21 -6 -16 -6 -13 -4 C -11 -11 -1 -12 4 -6 C 8 -9 16 -7 17 -2 C 21 -1 22 6 16 6 Z"
        fill={fill}
        stroke={INK}
        strokeWidth={1.4}
        strokeLinejoin="round"
        opacity={0.92}
      />
    </g>
  );
}

/** Shared floating heart helper */
function Heart({ x, y, s = 1, fill = '#F472B6' }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M 0 6 C -8 0 -10 -7 -4 -9 C -1 -10 0 -7 0 -5 C 0 -7 1 -10 4 -9 C 10 -7 8 0 0 6 Z"
      fill={fill}
      stroke={INK}
      strokeWidth={1.4}
      strokeLinejoin="round"
    />
  );
}

/** Shared sparkle star helper */
function Sparkle({ x, y, s = 1, fill = '#FDE68A' }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M 0 -7 L 1.8 -1.8 L 7 0 L 1.8 1.8 L 0 7 L -1.8 1.8 L -7 0 L -1.8 -1.8 Z"
      fill={fill}
      stroke={INK}
      strokeWidth={1}
      strokeLinejoin="round"
    />
  );
}

/** Shared rounded storybook tree */
function StoryTree({
  x,
  groundY,
  trunkH = 48,
  trunkW = 14,
  canopyR = 30,
  canopyFill = '#86C06C',
  shadeFill = '#6DA556',
}: {
  x: number;
  groundY: number;
  trunkH?: number;
  trunkW?: number;
  canopyR?: number;
  canopyFill?: string;
  shadeFill?: string;
}) {
  const topY = groundY - trunkH;
  return (
    <g>
      {/* Trunk */}
      <path
        d={`M ${x - trunkW * 0.6} ${groundY + 4} Q ${x - trunkW * 0.45} ${topY + trunkH * 0.45} ${x - trunkW * 0.38} ${topY} L ${x + trunkW * 0.38} ${topY} Q ${x + trunkW * 0.45} ${topY + trunkH * 0.45} ${x + trunkW * 0.65} ${groundY + 4} Z`}
        fill="#A47148"
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      {/* Bark highlight */}
      <path
        d={`M ${x - trunkW * 0.1} ${topY + 12} Q ${x - trunkW * 0.18} ${topY + 26} ${x - trunkW * 0.08} ${groundY - 8}`}
        fill="none"
        stroke={INK}
        strokeWidth={1.3}
        strokeLinecap="round"
        opacity={0.45}
      />
      {/* Layered lush canopy */}
      <circle cx={x - canopyR * 0.58} cy={topY - 2} r={canopyR * 0.62} fill={shadeFill} stroke={INK} strokeWidth={SW} />
      <circle cx={x + canopyR * 0.58} cy={topY} r={canopyR * 0.6} fill={shadeFill} stroke={INK} strokeWidth={SW} />
      <circle cx={x} cy={topY - canopyR * 0.42} r={canopyR * 0.78} fill={canopyFill} stroke={INK} strokeWidth={SW} />
      <circle cx={x - canopyR * 0.25} cy={topY - canopyR * 0.1} r={canopyR * 0.56} fill={canopyFill} />
      <circle cx={x + canopyR * 0.25} cy={topY - canopyR * 0.08} r={canopyR * 0.52} fill={canopyFill} />
      {/* Sunlit leaf puffs */}
      <path
        d={`M ${x - canopyR * 0.35} ${topY - canopyR * 0.78} A ${canopyR * 0.55} ${canopyR * 0.4} 0 0 1 ${x + canopyR * 0.18} ${topY - canopyR * 0.85}`}
        fill="none"
        stroke="#D8F3C0"
        strokeWidth={3.2}
        strokeLinecap="round"
        opacity={0.75}
      />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/*  18 SCENIC STAGES                                                  */
/* ------------------------------------------------------------------ */

function renderStage(stageId: StoryStageId): React.ReactNode {
  switch (stageId) {
    case 'tree_shade':
      return (
        <g>
          <rect width={240} height={160} fill="#EDF6E8" />
          <Cloud x={108} y={28} s={0.72} />
          <path d="M 0 122 Q 80 106 165 118 Q 210 124 240 116 L 240 160 L 0 160 Z" fill="#C7DFB0" stroke={INK} strokeWidth={1.6} />
          <ellipse cx={162} cy={136} rx={58} ry={10} fill="#95BA7D" opacity={0.48} />
          <StoryTree x={198} groundY={132} trunkH={62} trunkW={18} canopyR={34} />
        </g>
      );

    case 'sun_moon_sky':
      return (
        <g>
          <rect width={240} height={160} fill="#FCE9C5" />
          <path d="M 110 0 L 240 0 L 240 160 L 145 160 Q 112 90 110 0 Z" fill="#DDE4F7" opacity={0.72} />
          <circle cx={126} cy={46} r={22} fill="#FCD34D" stroke={INK} strokeWidth={2} />
          <path
            d="M 196 32 A 20 20 0 1 0 218 58 A 14 14 0 1 1 196 32 Z"
            fill="#FEF3C7"
            stroke={INK}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Cloud x={98} y={84} s={0.78} />
          <Cloud x={194} y={88} s={0.85} />
          <Sparkle x={156} y={24} s={0.75} />
          <Sparkle x={222} y={22} s={0.6} fill="#FFFFFF" />
          <path d="M 0 132 Q 115 118 240 128 L 240 160 L 0 160 Z" fill="#E8E1CF" stroke={INK} strokeWidth={1.4} />
        </g>
      );

    case 'cozy_home':
      return (
        <g>
          <rect width={240} height={160} fill="#FBEEDB" />
          {/* Wooden floor */}
          <rect x={0} y={126} width={240} height={34} fill="#E2C39A" stroke={INK} strokeWidth={1.6} />
          <line x1={70} y1={142} x2={240} y2={142} stroke={INK} strokeWidth={1} opacity={0.35} />
          {/* Arched sunlit window */}
          <path d="M 182 100 L 182 54 A 20 20 0 0 1 222 54 L 222 100 Z" fill="#CFE9F5" stroke={INK} strokeWidth={2} />
          <line x1={202} y1={34} x2={202} y2={100} stroke={INK} strokeWidth={1.5} />
          <line x1={182} y1={72} x2={222} y2={72} stroke={INK} strokeWidth={1.5} />
          {/* Potted sprout */}
          <path d="M 96 126 L 100 110 L 114 110 L 118 126 Z" fill="#D97D54" stroke={INK} strokeWidth={1.6} />
          <path d="M 107 110 Q 100 98 96 100" fill="none" stroke="#5A9A4F" strokeWidth={2.2} strokeLinecap="round" />
          <path d="M 107 110 Q 114 96 118 100" fill="none" stroke="#5A9A4F" strokeWidth={2.2} strokeLinecap="round" />
          {/* Wall roof accent */}
          <path d="M 74 0 L 240 0 L 240 24 Q 155 18 74 28 Z" fill="#C97B57" opacity={0.28} />
        </g>
      );

    case 'sunny_hill':
      return (
        <g>
          <rect width={240} height={160} fill="#E7F3FC" />
          {/* Warm golden sun in top right */}
          <circle cx={206} cy={32} r={18} fill="#FCD34D" stroke={INK} strokeWidth={2} />
          <g stroke="#F59E0B" strokeWidth={2} strokeLinecap="round" opacity={0.65}>
            <line x1={180} y1={38} x2={138} y2={58} />
            <line x1={188} y1={52} x2={156} y2={82} />
            <line x1={204} y1={58} x2={198} y2={88} />
          </g>
          <Cloud x={108} y={32} s={0.75} />
          {/* Distant hill */}
          <path d="M 40 128 Q 130 82 240 118 L 240 160 L 40 160 Z" fill="#B5D89B" stroke={INK} strokeWidth={1.5} />
          {/* Foreground grassy hill */}
          <path d="M 0 132 Q 110 98 240 126 L 240 160 L 0 160 Z" fill="#89C46C" stroke={INK} strokeWidth={1.8} />
          <circle cx={116} cy={132} r={2.8} fill="#FFFBEB" stroke={INK} strokeWidth={1} />
          <circle cx={214} cy={138} r={3} fill="#FDE68A" stroke={INK} strokeWidth={1} />
        </g>
      );

    case 'crystal_stream':
      return (
        <g>
          <rect width={240} height={160} fill="#E5F4F8" />
          <path d="M 0 112 Q 95 96 240 108 L 240 160 L 0 160 Z" fill="#B8DDA2" stroke={INK} strokeWidth={1.6} />
          {/* Winding crystal stream */}
          <path
            d="M 80 160 Q 112 128 158 122 Q 204 116 240 104 L 240 160 Z"
            fill="#7DD3FC"
            stroke={INK}
            strokeWidth={1.8}
          />
          <path d="M 122 142 Q 148 134 176 136" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.85} />
          <path d="M 182 124 Q 202 118 222 118" fill="none" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" opacity={0.8} />
          <ellipse cx={128} cy={148} rx={12} ry={5} fill="#D6D3D1" stroke={INK} strokeWidth={1.4} />
          <Cloud x={190} y={32} s={0.78} />
        </g>
      );

    case 'rice_field':
      return (
        <g>
          <rect width={240} height={160} fill="#FBF3D5" />
          <circle cx={196} cy={32} r={16} fill="#FBBF24" stroke={INK} strokeWidth={1.8} />
          {/* Terraced golden-green paddies */}
          <path d="M 0 110 Q 120 96 240 106 L 240 160 L 0 160 Z" fill="#D4C96A" stroke={INK} strokeWidth={1.5} />
          <path d="M 0 128 Q 125 112 240 126 L 240 160 L 0 160 Z" fill="#B6D16B" stroke={INK} strokeWidth={1.6} />
          <path d="M 0 144 Q 110 132 240 142 L 240 160 L 0 160 Z" fill="#92BD5E" stroke={INK} strokeWidth={1.6} />
          {/* Rice stalk arcs */}
          <path d="M 96 144 Q 98 128 106 124 M 112 146 Q 114 130 122 126 M 204 144 Q 208 126 218 122" fill="none" stroke="#6B7A24" strokeWidth={2} strokeLinecap="round" />
        </g>
      );

    case 'wood_forest':
      return (
        <g>
          <rect width={240} height={160} fill="#EAF4E2" />
          <path d="M 0 124 Q 110 110 240 122 L 240 160 L 0 160 Z" fill="#B8D59C" stroke={INK} strokeWidth={1.5} />
          <StoryTree x={112} groundY={126} trunkH={44} trunkW={11} canopyR={22} canopyFill="#95C97B" shadeFill="#74A85B" />
          <StoryTree x={208} groundY={128} trunkH={54} trunkW={14} canopyR={28} canopyFill="#7FB869" shadeFill="#62964E" />
          <Sparkle x={156} y={32} s={0.55} fill="#FEF08A" />
        </g>
      );

    case 'doorway':
      return (
        <g>
          <rect width={240} height={160} fill="#F8EDE0" />
          {/* Archway door frame */}
          <path d="M 102 132 L 102 42 Q 102 22 162 22 Q 222 22 222 42 L 222 132 Z" fill="#D4A373" stroke={INK} strokeWidth={2.2} />
          <path d="M 114 132 L 114 48 Q 114 32 162 32 Q 210 32 210 48 L 210 132 Z" fill="#FDF2DC" stroke={INK} strokeWidth={1.8} />
          {/* Red lantern */}
          <line x1={128} y1={34} x2={128} y2={48} stroke={INK} strokeWidth={1.5} />
          <ellipse cx={128} cy={56} rx={8} ry={10} fill="#EF4444" stroke={INK} strokeWidth={1.6} />
          <line x1={128} y1={66} x2={128} y2={74} stroke="#F59E0B" strokeWidth={2} />
          {/* Cobblestone step */}
          <rect x={0} y={132} width={240} height={28} fill="#E5D5C0" stroke={INK} strokeWidth={1.6} />
        </g>
      );

    case 'campfire':
      return (
        <g>
          <rect width={240} height={160} fill="#3F3254" />
          <circle cx={198} cy={30} r={14} fill="#FEF3C7" stroke={INK} strokeWidth={1.6} />
          <Sparkle x={118} y={28} s={0.55} />
          <Sparkle x={158} y={42} s={0.45} fill="#FFFFFF" />
          {/* Warm glow */}
          <circle cx={120} cy={124} r={42} fill="#F59E0B" opacity={0.22} />
          <path d="M 0 128 Q 120 116 240 128 L 240 160 L 0 160 Z" fill="#5D4D61" stroke={INK} strokeWidth={1.6} />
          {/* Campfire flames on left-center */}
          <path d="M 102 134 L 136 130 M 104 128 L 134 136" stroke="#78350F" strokeWidth={5} strokeLinecap="round" />
          <path d="M 119 130 Q 106 116 119 96 Q 134 116 119 130 Z" fill="#F97316" stroke={INK} strokeWidth={1.6} />
          <path d="M 119 128 Q 112 118 119 106 Q 126 118 119 128 Z" fill="#FDE047" />
        </g>
      );

    case 'tea_garden':
      return (
        <g>
          <rect width={240} height={160} fill="#EEF6EA" />
          <Cloud x={182} y={28} s={0.72} />
          <path d="M 0 118 Q 90 100 240 112 L 240 160 L 0 160 Z" fill="#AED496" stroke={INK} strokeWidth={1.5} />
          <path d="M 0 134 Q 110 120 240 132 L 240 160 L 0 160 Z" fill="#89BA72" stroke={INK} strokeWidth={1.6} />
          {/* Ceramic teapot */}
          <ellipse cx={114} cy={128} rx={12} ry={9} fill="#E7E5E4" stroke={INK} strokeWidth={1.6} />
          <path d="M 103 128 Q 94 124 96 118" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
          <ellipse cx={114} cy={119} rx={5.5} ry={2.4} fill="#D6D3D1" stroke={INK} strokeWidth={1.4} />
          {/* Gentle steam */}
          <path d="M 112 114 Q 108 106 114 100 M 119 114 Q 123 106 118 99" fill="none" stroke="#9CA3AF" strokeWidth={1.5} strokeLinecap="round" opacity={0.7} />
        </g>
      );

    case 'bamboo_desk':
      return (
        <g>
          <rect width={240} height={160} fill="#F9F4E8" />
          {/* Swaying bamboo stalk right */}
          <line x1={212} y1={0} x2={208} y2={132} stroke="#5A9A4F" strokeWidth={5} />
          <path d="M 210 38 Q 194 32 190 42 Q 202 44 210 38 Z" fill="#7AC069" stroke={INK} strokeWidth={1.2} />
          <path d="M 210 66 Q 226 58 232 68 Q 220 72 210 66 Z" fill="#7AC069" stroke={INK} strokeWidth={1.2} />
          {/* Low wooden study desk */}
          <rect x={82} y={118} width={118} height={10} rx={3} fill="#C69C6D" stroke={INK} strokeWidth={1.8} />
          <rect x={94} y={128} width={10} height={30} fill="#A47148" stroke={INK} strokeWidth={1.6} />
          <rect x={178} y={128} width={10} height={30} fill="#A47148" stroke={INK} strokeWidth={1.6} />
          {/* Open scroll */}
          <rect x={98} y={110} width={30} height={8} rx={2} fill="#FFFBEB" stroke={INK} strokeWidth={1.4} />
        </g>
      );

    case 'dining_table':
      return (
        <g>
          <rect width={240} height={160} fill="#FDF1DF" />
          {/* Hanging warm lamp glow */}
          <circle cx={155} cy={38} r={28} fill="#FDE68A" opacity={0.45} />
          <line x1={155} y1={0} x2={155} y2={24} stroke={INK} strokeWidth={1.6} />
          <path d="M 140 34 Q 155 18 170 34 Z" fill="#F59E0B" stroke={INK} strokeWidth={1.6} />
          {/* Dining table & rice bowl */}
          <rect x={68} y={122} width={160} height={38} rx={10} fill="#C69262" stroke={INK} strokeWidth={2} />
          <path d="M 96 124 Q 112 142 128 124 Z" fill="#FFFDF9" stroke={INK} strokeWidth={1.8} />
          <path d="M 98 124 Q 112 110 126 124 Z" fill="#FFFFFF" stroke={INK} strokeWidth={1.4} />
          <line x1={118} y1={116} x2={136} y2={106} stroke="#78350F" strokeWidth={2} strokeLinecap="round" />
        </g>
      );

    case 'rain_snow':
      return (
        <g>
          <rect width={240} height={160} fill="#E2EAF4" />
          <Cloud x={122} y={32} s={0.95} fill="#CBD5E1" />
          <Cloud x={188} y={38} s={0.92} fill="#E2E8F0" />
          {/* Stylized rain drops */}
          <g stroke="#38BDF8" strokeWidth={2} strokeLinecap="round">
            <line x1={108} y1={56} x2={103} y2={68} />
            <line x1={134} y1={62} x2={129} y2={74} />
            <line x1={172} y1={58} x2={167} y2={70} />
            <line x1={202} y1={66} x2={197} y2={78} />
            <line x1={116} y1={92} x2={111} y2={104} />
            <line x1={214} y1={98} x2={209} y2={110} />
          </g>
          <path d="M 0 130 Q 120 120 240 130 L 240 160 L 0 160 Z" fill="#C4D3E0" stroke={INK} strokeWidth={1.5} />
          <ellipse cx={116} cy={142} rx={18} ry={4.5} fill="#93C5FD" stroke="#60A5FA" strokeWidth={1.2} />
        </g>
      );

    case 'school_yard':
      return (
        <g>
          <rect width={240} height={160} fill="#EDF4FC" />
          {/* Cheerful pennant bunting */}
          <path d="M 80 26 Q 160 44 240 22" fill="none" stroke={INK} strokeWidth={1.4} />
          <polygon points="110,31 120,33 113,44" fill="#F87171" stroke={INK} strokeWidth={1.2} />
          <polygon points="145,35 155,35 150,47" fill="#FBBF24" stroke={INK} strokeWidth={1.2} />
          <polygon points="182,34 192,32 188,44" fill="#34D399" stroke={INK} strokeWidth={1.2} />
          <polygon points="214,28 224,25 221,38" fill="#60A5FA" stroke={INK} strokeWidth={1.2} />
          <path d="M 0 124 Q 120 112 240 122 L 240 160 L 0 160 Z" fill="#E8DCC8" stroke={INK} strokeWidth={1.5} />
          <path d="M 90 160 Q 145 128 240 128 L 240 146 Q 160 146 132 160 Z" fill="#CBD5E1" opacity={0.55} />
        </g>
      );

    case 'park_track':
      return (
        <g>
          <rect width={240} height={160} fill="#E6F5EE" />
          <Cloud x={148} y={28} s={0.76} />
          <path d="M 0 116 Q 120 100 240 112 L 240 160 L 0 160 Z" fill="#9ED194" stroke={INK} strokeWidth={1.5} />
          {/* Curved park running path */}
          <path d="M 0 154 Q 115 120 240 130 L 240 160 L 0 160 Z" fill="#F1C2A1" stroke={INK} strokeWidth={1.6} />
          {/* Fluffy bush */}
          <circle cx={208} cy={108} r={16} fill="#6DB367" stroke={INK} strokeWidth={1.8} />
          <circle cx={224} cy={112} r={12} fill="#82C97B" stroke={INK} strokeWidth={1.6} />
        </g>
      );

    case 'heart_glow':
      return (
        <g>
          <rect width={240} height={160} fill="#FFF0F3" />
          <circle cx={158} cy={82} r={62} fill="#FDE2E8" />
          <circle cx={158} cy={82} r={42} fill="#FBCFE8" opacity={0.65} />
          <Heart x={108} y={48} s={0.85} fill="#FB7185" />
          <Heart x={212} y={54} s={0.7} fill="#F472B6" />
          <Sparkle x={122} y={114} s={0.65} fill="#FDE047" />
          <Sparkle x={208} y={118} s={0.55} fill="#FFFFFF" />
        </g>
      );

    case 'speech_stage':
      return (
        <g>
          <rect width={240} height={160} fill="#FFF8E7" />
          {/* Spotlight cone */}
          <polygon points="158,0 88,160 228,160" fill="#FEF3C7" opacity={0.75} />
          {/* Soundwave arcs on left side of actor */}
          <g fill="none" stroke="#F59E0B" strokeWidth={2.2} strokeLinecap="round">
            <path d="M 118 66 Q 110 78 118 90" />
            <path d="M 108 58 Q 96 78 108 98" opacity={0.7} />
          </g>
          <rect x={0} y={132} width={240} height={28} fill="#DFB889" stroke={INK} strokeWidth={1.6} />
        </g>
      );

    case 'body_health':
    default:
      return (
        <g>
          <rect width={240} height={160} fill="#ECFDF5" />
          <circle cx={160} cy={84} r={58} fill="#D1FAE5" />
          <circle cx={160} cy={84} r={38} fill="#A7F3D0" opacity={0.58} />
          <Sparkle x={112} y={48} s={0.75} fill="#FDE047" />
          <Sparkle x={214} y={56} s={0.65} fill="#6EE7B7" />
          <path d="M 0 132 Q 120 120 240 130 L 240 160 L 0 160 Z" fill="#B6E6C6" stroke={INK} strokeWidth={1.5} />
        </g>
      );
  }
}

/* ------------------------------------------------------------------ */
/*  9 ADORABLE MASCOT ACTORS (facing leftward, right-center placement)*/
/* ------------------------------------------------------------------ */

function renderMascot(mascotId: StoryMascotId): React.ReactNode {
  switch (mascotId) {
    case 'be_khong':
      // Little Kongzi scholar in jade-teal robe with topknot bun
      return (
        <g transform="translate(160 92)">
          <ellipse cx={0} cy={44} rx={22} ry={6} fill={INK} opacity={0.14} />
          {/* Jade robe */}
          <path d="M -20 42 Q -18 10 0 8 Q 18 10 20 42 Z" fill="#2A9D8F" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M -6 10 L 4 28 L 12 10" fill="#FDE68A" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
          {/* Waving left hand */}
          <circle cx={-21} cy={22} r={5.5} fill="#FFE2C8" stroke={INK} strokeWidth={1.8} />
          {/* Head & topknot */}
          <circle cx={0} cy={-10} r={21} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
          <path d="M -21 -12 Q -18 -34 2 -32 Q 20 -30 21 -10 Q 10 -20 -6 -18 Q -15 -16 -21 -12 Z" fill="#4A2E1B" stroke={INK} strokeWidth={1.6} />
          <circle cx={4} cy={-35} r={8.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.8} />
          <rect x={-3} y={-29} width={14} height={4.5} rx={2} fill="#F59E0B" stroke={INK} strokeWidth={1.2} />
          <CartoonFace cx={-1} cy={-5} scale={1.02} />
        </g>
      );

    case 'me_hien':
      // Warm mother in dusty-rose shawl
      return (
        <g transform="translate(162 92)">
          <ellipse cx={0} cy={44} rx={24} ry={6} fill={INK} opacity={0.14} />
          <path d="M -23 42 Q -20 8 0 6 Q 20 8 23 42 Z" fill="#E07A8E" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M -12 8 Q 0 22 12 8" fill="#FDE2E8" stroke={INK} strokeWidth={1.6} />
          <circle cx={0} cy={-12} r={21} fill="#FFE4CC" stroke={INK} strokeWidth={SW} />
          {/* Soft side bun + wooden hairpin */}
          <circle cx={19} cy={-16} r={9} fill="#4A2E1B" stroke={INK} strokeWidth={1.8} />
          <line x1={12} y1={-26} x2={26} y2={-6} stroke="#F59E0B" strokeWidth={2.5} strokeLinecap="round" />
          <path d="M -21 -14 Q -16 -36 4 -34 Q 20 -30 21 -12 Q 8 -22 -21 -14 Z" fill="#4A2E1B" />
          <CartoonFace cx={-2} cy={-7} scale={1.02} happyClosed />
        </g>
      );

    case 'be_thanh':
      // Sky-blue kid (青) with sprout leaf hair clip
      return (
        <g transform="translate(160 94)">
          <ellipse cx={0} cy={42} rx={20} ry={5.5} fill={INK} opacity={0.14} />
          <path d="M -18 40 Q -16 10 0 8 Q 16 10 18 40 Z" fill="#38BDF8" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx={-19} cy={22} r={5} fill="#FFE2C8" stroke={INK} strokeWidth={1.8} />
          <circle cx={0} cy={-10} r={20} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
          <path d="M -20 -12 Q -16 -32 4 -30 Q 18 -26 20 -10 Q 6 -20 -20 -12 Z" fill="#3B2314" />
          {/* Green leaf clip */}
          <path d="M -4 -30 Q -14 -44 -2 -44 Q 6 -40 -4 -30 Z" fill="#4ADE80" stroke={INK} strokeWidth={1.5} />
          <CartoonFace cx={-2} cy={-6} scale={1} />
        </g>
      );

    case 'banh_bao':
      // Fluffy steamed bun buddy (包)
      return (
        <g transform="translate(160 98)">
          <ellipse cx={0} cy={38} rx={26} ry={6.5} fill={INK} opacity={0.14} />
          <path
            d="M -28 24 C -30 -4 -16 -24 0 -24 C 16 -24 30 -4 28 24 C 28 34 16 36 0 36 C -16 36 -28 34 -28 24 Z"
            fill="#FFFDF5"
            stroke={INK}
            strokeWidth={SW}
            strokeLinejoin="round"
          />
          {/* Pleated crown */}
          <path d="M -10 -22 Q -4 -12 0 -16 Q 4 -12 10 -22" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
          <line x1={0} y1={-24} x2={0} y2={-16} stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
          <CartoonFace cx={-2} cy={4} scale={1.12} />
        </g>
      );

    case 'ong_ba':
      // Kind grandfather (巴) with white beard & glasses
      return (
        <g transform="translate(162 92)">
          <ellipse cx={0} cy={44} rx={23} ry={6} fill={INK} opacity={0.14} />
          <path d="M -22 42 Q -18 8 0 8 Q 18 8 22 42 Z" fill="#D97706" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx={0} cy={-10} r={20} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
          {/* Fluffy white beard */}
          <path d="M -16 2 Q -14 22 0 24 Q 14 22 16 2 Q 0 10 -16 2 Z" fill="#F8FAFC" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
          {/* Round glasses */}
          <circle cx={-8} cy={-8} r={5.5} fill="none" stroke={INK} strokeWidth={1.7} />
          <circle cx={4} cy={-8} r={5.5} fill="none" stroke={INK} strokeWidth={1.7} />
          <line x1={-2.5} y1={-8} x2={-1.5} y2={-8} stroke={INK} strokeWidth={1.7} />
          <path d="M -19 -14 Q -10 -34 10 -32 Q 19 -28 20 -14" fill="#E2E8F0" stroke={INK} strokeWidth={1.6} />
          <CartoonFace cx={-1.5} cy={-6} scale={0.85} happyClosed />
        </g>
      );

    case 'ngua_ma':
      // Adorable chestnut pony (马) facing leftward
      return (
        <g transform="translate(158 98)">
          <ellipse cx={4} cy={38} rx={26} ry={6} fill={INK} opacity={0.14} />
          {/* Tail */}
          <path d="M 28 8 Q 42 4 38 24" fill="none" stroke="#FDE68A" strokeWidth={7} strokeLinecap="round" />
          {/* Body */}
          <ellipse cx={8} cy={18} rx={24} ry={14} fill="#B4653A" stroke={INK} strokeWidth={SW} />
          {/* Legs */}
          <rect x={-6} y={24} width={7} height={14} rx={3} fill="#9A4E27" stroke={INK} strokeWidth={1.8} />
          <rect x={16} y={24} width={7} height={14} rx={3} fill="#9A4E27" stroke={INK} strokeWidth={1.8} />
          {/* Neck & Head */}
          <path d="M -6 16 L -18 -14 L -2 -18 L 6 12 Z" fill="#B4653A" stroke={INK} strokeWidth={SW} />
          {/* Cream mane */}
          <path d="M -4 -18 Q 10 -12 8 6" fill="none" stroke="#FDE68A" strokeWidth={6} strokeLinecap="round" />
          <ellipse cx={-16} cy={-16} rx={16} ry={12} transform="rotate(-12 -16 -16)" fill="#C97B4B" stroke={INK} strokeWidth={SW} />
          {/* Ears */}
          <path d="M -12 -26 L -8 -36 L -3 -26 Z" fill="#B4653A" stroke={INK} strokeWidth={1.6} />
          {/* Snout & eye */}
          <ellipse cx={-26} cy={-12} rx={7} ry={6} fill="#F5D0B5" stroke={INK} strokeWidth={1.6} />
          <circle cx={-16} cy={-18} r={2.4} fill={INK} />
          <circle cx={-16.8} cy={-18.8} r={0.9} fill="#FFFFFF" />
          <ellipse cx={-14} cy={-12} rx={3.5} ry={2.2} fill={CHEEK} opacity={0.75} />
        </g>
      );

    case 'anh_kha':
      // Upbeat older brother (可) in mustard vest with headband
      return (
        <g transform="translate(160 92)">
          <ellipse cx={0} cy={44} rx={21} ry={6} fill={INK} opacity={0.14} />
          <path d="M -20 42 Q -18 8 0 8 Q 18 8 20 42 Z" fill="#F59E0B" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <rect x={-7} y={10} width={14} height={32} fill="#FFFBEB" stroke={INK} strokeWidth={1.4} />
          <circle cx={0} cy={-10} r={20} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
          <path d="M -20 -12 Q -16 -32 4 -32 Q 18 -28 20 -10 Q 10 -20 -20 -12 Z" fill="#4A2E1B" />
          {/* Sporty coral headband */}
          <rect x={-20} y={-20} width={40} height={6} rx={3} fill="#EF4444" stroke={INK} strokeWidth={1.4} />
          <CartoonFace cx={-2} cy={-4} scale={1.02} />
        </g>
      );

    case 'ban_phuong':
      // Friendly scholar friend (方) in lavender-indigo tunic
      return (
        <g transform="translate(160 92)">
          <ellipse cx={0} cy={44} rx={21} ry={6} fill={INK} opacity={0.14} />
          <path d="M -20 42 Q -18 10 0 8 Q 18 10 20 42 Z" fill="#818CF8" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx={0} cy={-10} r={20} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
          {/* Cute square scholar cap */}
          <rect x={-16} y={-34} width={32} height={10} rx={2} fill="#4338CA" stroke={INK} strokeWidth={1.8} />
          <rect x={-24} y={-26} width={48} height={4} rx={2} fill="#312E81" stroke={INK} strokeWidth={1.4} />
          <CartoonFace cx={-2} cy={-6} scale={1} />
        </g>
      );

    case 'co_moi':
    default:
      // Gentle teacher/auntie (每) in sage dress with flower pin
      return (
        <g transform="translate(162 92)">
          <ellipse cx={0} cy={44} rx={22} ry={6} fill={INK} opacity={0.14} />
          <path d="M -22 42 Q -18 8 0 6 Q 18 8 22 42 Z" fill="#6BA37C" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx={0} cy={-12} r={20} fill="#FFE4CC" stroke={INK} strokeWidth={SW} />
          <circle cx={18} cy={-16} r={8.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.8} />
          <circle cx={13} cy={-22} r={4.5} fill="#F472B6" stroke={INK} strokeWidth={1.3} />
          <circle cx={13} cy={-22} r={1.8} fill="#FDE047" />
          <path d="M -20 -14 Q -14 -34 6 -32 Q 19 -28 20 -12 Q 6 -22 -20 -14 Z" fill="#4A2E1B" />
          <CartoonFace cx={-2} cy={-6} scale={1} />
        </g>
      );
  }
}

/* ------------------------------------------------------------------ */
/*  7 FLAGSHIP BESPOKE HERO SCENES (休 明 好 看 泪 林 森)              */
/* ------------------------------------------------------------------ */

function renderHeroScene(char?: string): React.ReactNode | null {
  switch (char) {
    case '休':
      // Boy leaning peacefully against a shady tree trunk
      return (
        <g>
          <rect width={240} height={160} fill="#EDF6E5" />
          <Cloud x={100} y={26} s={0.72} />
          <path d="M 0 124 Q 90 108 175 120 Q 214 124 240 116 L 240 160 L 0 160 Z" fill="#BBD99F" stroke={INK} strokeWidth={1.6} />
          <ellipse cx={162} cy={138} rx={58} ry={9} fill="#8FB372" opacity={0.48} />
          <StoryTree x={196} groundY={134} trunkH={68} trunkW={20} canopyR={38} />
          {/* Little Kongzi leaning peacefully leftward against trunk */}
          <g transform="translate(168 106) rotate(12)">
            <path d="M -16 32 Q -14 4 0 2 Q 14 4 16 32 Z" fill="#2A9D8F" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
            <circle cx={-12} cy={22} r={5} fill="#FFE2C8" stroke={INK} strokeWidth={1.6} />
            <circle cx={-2} cy={-14} r={17} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
            <path d="M -19 -16 Q -14 -34 4 -32 Q 16 -28 15 -14 Q 2 -22 -19 -16 Z" fill="#4A2E1B" />
            <circle cx={2} cy={-34} r={7} fill="#4A2E1B" stroke={INK} strokeWidth={1.6} />
            <CartoonFace cx={-4} cy={-10} scale={0.9} happyClosed />
          </g>
          <Sparkle x={122} y={76} s={0.55} fill="#FDE68A" />
        </g>
      );

    case '明':
      // Smiling golden sun + crescent moon glowing in fluffy clouds
      return (
        <g>
          <rect width={240} height={160} fill="#FCEAC7" />
          <path d="M 134 0 L 240 0 L 240 160 L 148 160 Q 124 88 134 0 Z" fill="#D9E2F8" opacity={0.85} />
          {/* Sun rays */}
          <g stroke="#F59E0B" strokeWidth={2.4} strokeLinecap="round">
            <line x1={116} y1={34} x2={116} y2={24} />
            <line x1={144} y1={52} x2={152} y2={44} />
            <line x1={90} y1={50} x2={82} y2={42} />
            <line x1={148} y1={74} x2={158} y2={76} />
          </g>
          {/* Smiling Golden Sun */}
          <circle cx={116} cy={68} r={28} fill="#FCD34D" stroke={INK} strokeWidth={SW} />
          <CartoonFace cx={117} cy={70} scale={1.15} />
          {/* Glowing Crescent Moon */}
          <path
            d="M 192 42 A 28 28 0 1 0 218 82 A 19 19 0 1 1 192 42 Z"
            fill="#FEF3C7"
            stroke={INK}
            strokeWidth={SW}
            strokeLinejoin="round"
          />
          <circle cx={178} cy={66} r={2.2} fill={INK} />
          <ellipse cx={178} cy={72} rx={3.6} ry={2.2} fill={CHEEK} opacity={0.75} />
          <Cloud x={110} y={114} s={0.95} />
          <Cloud x={196} y={118} s={1} />
          <Sparkle x={156} y={28} s={0.8} />
          <Sparkle x={224} y={28} s={0.65} fill="#FFFFFF" />
        </g>
      );

    case '好':
      // Warm mother hugging little girl with twin buns & floating hearts
      return (
        <g>
          <rect width={240} height={160} fill="#FFF1F2" />
          <circle cx={166} cy={86} r={60} fill="#FFE4E6" />
          <Heart x={112} y={42} s={1.05} fill="#FB7185" />
          <Heart x={214} y={46} s={0.82} fill="#F472B6" />
          <Heart x={176} y={24} s={0.68} fill="#FDA4AF" />
          <ellipse cx={166} cy={138} rx={44} ry={7} fill={INK} opacity={0.12} />
          {/* Mother */}
          <g transform="translate(182 94)">
            <path d="M -22 42 Q -20 6 0 4 Q 20 6 22 42 Z" fill="#E07A8E" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
            <circle cx={0} cy={-12} r={20} fill="#FFE4CC" stroke={INK} strokeWidth={SW} />
            <circle cx={18} cy={-15} r={8.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.6} />
            <path d="M -20 -14 Q -14 -34 6 -32 Q 18 -28 20 -12 Q 6 -22 -20 -14 Z" fill="#4A2E1B" />
            <CartoonFace cx={-4} cy={-7} scale={0.95} happyClosed />
          </g>
          {/* Little girl with twin buns */}
          <g transform="translate(142 110)">
            <path d="M -15 28 Q -12 4 0 2 Q 12 4 15 28 Z" fill="#FBBF24" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
            <circle cx={-12} cy={-24} r={6.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.5} />
            <circle cx={12} cy={-24} r={6.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.5} />
            <circle cx={0} cy={-10} r={16} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
            <path d="M -16 -12 Q -10 -26 6 -26 Q 15 -22 16 -10 Q 4 -18 -16 -12 Z" fill="#4A2E1B" />
            <CartoonFace cx={0} cy={-6} scale={0.85} happyClosed />
          </g>
          {/* Mother hugging arm */}
          <path d="M 164 106 Q 150 118 134 116" fill="none" stroke="#E07A8E" strokeWidth={8} strokeLinecap="round" />
          <path d="M 164 106 Q 150 118 134 116" fill="none" stroke={INK} strokeWidth={1.4} strokeLinecap="round" opacity={0.45} />
        </g>
      );

    case '看':
      // Bé Khổng on grassy hill shading eyes with hand under sunbeams
      return (
        <g>
          <rect width={240} height={160} fill="#E6F4FD" />
          <circle cx={112} cy={30} r={18} fill="#FCD34D" stroke={INK} strokeWidth={2} />
          <g stroke="#F59E0B" strokeWidth={2.2} strokeLinecap="round" opacity={0.62}>
            <line x1={126} y1={46} x2={156} y2={76} />
            <line x1={114} y1={52} x2={126} y2={90} />
            <line x1={134} y1={34} x2={180} y2={50} />
          </g>
          <Cloud x={202} y={32} s={0.76} />
          <path d="M 0 130 Q 112 96 240 124 L 240 160 L 0 160 Z" fill="#89C46C" stroke={INK} strokeWidth={1.8} />
          <circle cx={114} cy={136} r={3} fill="#FEF08A" stroke={INK} strokeWidth={1} />
          <circle cx={216} cy={140} r={2.8} fill="#FFFFFF" stroke={INK} strokeWidth={1} />
          {/* Little Kongzi shading eyes */}
          <g transform="translate(172 94)">
            <ellipse cx={0} cy={42} rx={21} ry={5.5} fill={INK} opacity={0.14} />
            <path d="M -20 40 Q -18 10 0 8 Q 18 10 20 40 Z" fill="#2A9D8F" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
            <circle cx={0} cy={-10} r={20} fill="#FFE2C8" stroke={INK} strokeWidth={SW} />
            <path d="M -20 -12 Q -16 -32 4 -30 Q 18 -26 20 -10 Q 8 -20 -20 -12 Z" fill="#4A2E1B" />
            <circle cx={4} cy={-34} r={7.5} fill="#4A2E1B" stroke={INK} strokeWidth={1.6} />
            <CartoonFace cx={-2} cy={-4} scale={0.98} />
            {/* Shading hand raised horizontally above brow */}
            <path d="M -24 -12 L -2 -14" stroke="#FFE2C8" strokeWidth={8} strokeLinecap="round" />
            <path d="M -26 -12 Q -14 -18 -2 -14 L -4 -9 Q -16 -10 -26 -12 Z" fill="#FFE2C8" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
          </g>
        </g>
      );

    case '泪':
      // Big expressive eyes with a sparkling blue teardrop
      return (
        <g>
          <rect width={240} height={160} fill="#E0F2FE" />
          <circle cx={162} cy={84} r={62} fill="#FFF7ED" stroke={INK} strokeWidth={2.4} />
          {/* Soft bangs */}
          <path d="M 102 68 Q 112 22 162 22 Q 212 22 222 68 Q 190 42 162 50 Q 134 40 102 68 Z" fill="#4A2E1B" />
          {/* Left expressive eye */}
          <ellipse cx={142} cy={86} rx={12} ry={14} fill="#3B2314" stroke={INK} strokeWidth={1.8} />
          <circle cx={138} cy={80} r={4.5} fill="#FFFFFF" />
          <circle cx={146} cy={90} r={2} fill="#FFFFFF" opacity={0.8} />
          {/* Right expressive eye */}
          <ellipse cx={184} cy={86} rx={12} ry={14} fill="#3B2314" stroke={INK} strokeWidth={1.8} />
          <circle cx={180} cy={80} r={4.5} fill="#FFFFFF" />
          <circle cx={188} cy={90} r={2} fill="#FFFFFF" opacity={0.8} />
          {/* Rosy cheeks */}
          <ellipse cx={124} cy={104} rx={10} ry={5.5} fill={CHEEK} opacity={0.75} />
          <ellipse cx={200} cy={104} rx={10} ry={5.5} fill={CHEEK} opacity={0.75} />
          {/* Gentle wobbly mouth */}
          <path d="M 155 112 Q 162 108 169 112" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
          {/* Sparkling blue teardrop */}
          <path
            d="M 128 96 Q 114 114 126 124 Q 138 114 128 96 Z"
            fill="#38BDF8"
            stroke={INK}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <circle cx={124} cy={112} r={2.4} fill="#FFFFFF" />
          <Sparkle x={110} y={118} s={0.72} fill="#FFFFFF" />
          <Sparkle x={208} y={48} s={0.55} fill="#BAE6FD" />
        </g>
      );

    case '林':
      // Lush twin storybook trees
      return (
        <g>
          <rect width={240} height={160} fill="#EBF6E6" />
          <Cloud x={148} y={26} s={0.76} />
          <path d="M 0 128 Q 110 108 240 126 L 240 160 L 0 160 Z" fill="#B5D89B" stroke={INK} strokeWidth={1.6} />
          <StoryTree x={122} groundY={132} trunkH={54} trunkW={15} canopyR={28} canopyFill="#8AC46C" shadeFill="#6BA353" />
          <StoryTree x={194} groundY={136} trunkH={60} trunkW={17} canopyR={32} canopyFill="#72B25D" shadeFill="#588E46" />
          {/* Tiny red mushroom */}
          <rect x={156} y={132} width={5} height={8} fill="#FFFBEB" stroke={INK} strokeWidth={1.2} />
          <path d="M 150 132 Q 158.5 120 167 132 Z" fill="#EF4444" stroke={INK} strokeWidth={1.3} />
        </g>
      );

    case '森':
      // Lush triple storybook trees in depth
      return (
        <g>
          <rect width={240} height={160} fill="#E5F3E0" />
          <Cloud x={108} y={24} s={0.68} />
          <Sparkle x={210} y={28} s={0.6} fill="#FDE68A" />
          <path d="M 0 128 Q 120 106 240 124 L 240 160 L 0 160 Z" fill="#AED393" stroke={INK} strokeWidth={1.6} />
          {/* Back tall center tree */}
          <StoryTree x={162} groundY={122} trunkH={62} trunkW={16} canopyR={32} canopyFill="#66A654" shadeFill="#4E853F" />
          {/* Front twin trees */}
          <StoryTree x={116} groundY={138} trunkH={48} trunkW={14} canopyR={26} canopyFill="#8BC76C" shadeFill="#6BA153" />
          <StoryTree x={204} groundY={140} trunkH={52} trunkW={15} canopyR={28} canopyFill="#78B862" shadeFill="#5C944A" />
          <circle cx={154} cy={144} r={3} fill="#FFFBEB" stroke={INK} strokeWidth={1} />
          <circle cx={168} cy={148} r={2.5} fill="#FDE68A" stroke={INK} strokeWidth={1} />
        </g>
      );

    case '清':
      // Sparkling crystal stream with Bé Thanh admiring clear ripples
      return (
        <g>
          {renderStage('crystal_stream')}
          <Sparkle x={128} y={128} s={0.72} fill="#FFFFFF" />
          <Sparkle x={198} y={136} s={0.65} fill="#E0F2FE" />
          {renderMascot('be_thanh')}
        </g>
      );

    case '跑':
      // Bạn Bánh Bao joyfully sprinting along park track with speed lines
      return (
        <g>
          {renderStage('park_track')}
          <g stroke="#F59E0B" strokeWidth={2.2} strokeLinecap="round" opacity={0.85}>
            <line x1={194} y1={84} x2={216} y2={84} />
            <line x1={198} y1={96} x2={224} y2={96} />
            <line x1={192} y1={108} x2={214} y2={108} />
          </g>
          <g transform="translate(-8 -4) rotate(-6 160 98)">
            {renderMascot('banh_bao')}
          </g>
        </g>
      );

    case '茶':
      // Warm steaming teacup & lush green leaves in tea garden
      return (
        <g>
          {renderStage('tea_garden')}
          <ellipse cx={166} cy={126} rx={26} ry={16} fill="#FFFDF9" stroke={INK} strokeWidth={SW} />
          <path d="M 192 120 Q 204 122 200 132 Q 196 138 188 134" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          <ellipse cx={166} cy={116} rx={20} ry={6} fill="#86C06C" stroke={INK} strokeWidth={1.6} />
          <path d="M 158 104 Q 152 92 160 82 M 170 102 Q 176 90 168 78" fill="none" stroke="#9CA3AF" strokeWidth={2} strokeLinecap="round" opacity={0.75} />
          <path d="M 136 134 Q 124 126 128 118 Q 138 122 136 134 Z" fill="#4ADE80" stroke={INK} strokeWidth={1.4} />
          <Sparkle x={198} y={84} s={0.62} fill="#FEF08A" />
        </g>
      );

    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/*  MAIN COMPONENT                                                    */
/* ------------------------------------------------------------------ */

export const RadicalStorySceneSvg: React.FC<RadicalStorySceneSvgProps> = ({
  card,
  mascotId: mascotProp,
  stageId: stageProp,
  char: charProp,
  className = '',
  ariaLabel,
}) => {
  const reactId = useId();
  const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fadeGradId = `ktn-fade-${safeId}`;
  const clipId = `ktn-clip-${safeId}`;

  const mascotId: StoryMascotId = card?.mascotId ?? mascotProp ?? 'be_khong';
  const stageId: StoryStageId = card?.stageId ?? stageProp ?? 'sunny_hill';
  const char = card?.char ?? charProp;

  const hero = renderHeroScene(char);

  return (
    <svg
      viewBox="0 0 240 160"
      role="img"
      aria-label={ariaLabel ?? (char ? `Minh họa truyện chữ ${char}` : 'Minh họa truyện chữ Hán')}
      className={`block w-full h-full select-none ${className}`}
      data-mascot={mascotId}
      data-stage={stageId}
      data-hero={hero ? 'true' : 'false'}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={240} height={160} />
        </clipPath>
        {/* Left 32% soft cream vignette fade into #FAF8F5 card background */}
        <linearGradient id={fadeGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={CREAM} stopOpacity={1} />
          <stop offset="14%" stopColor={CREAM} stopOpacity={0.94} />
          <stop offset="32%" stopColor={CREAM} stopOpacity={0} />
          <stop offset="100%" stopColor={CREAM} stopOpacity={0} />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {hero ? (
          hero
        ) : (
          <>
            {renderStage(stageId)}
            {renderMascot(mascotId)}
          </>
        )}

        {/* Seamless left 32% cream vignette fade */}
        <rect x={0} y={0} width={240} height={160} fill={`url(#${fadeGradId})`} pointerEvents="none" />
      </g>
    </svg>
  );
};

export default RadicalStorySceneSvg;
