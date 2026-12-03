import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

export type MascotKind = 'panda' | 'dragon' | 'rabbit';
export type MascotType = MascotKind;
export type MascotMood = 'idle' | 'cheer' | 'combo' | 'oops' | 'victory';
export type MascotBannerVariant = 'parchment' | 'teal' | 'sky' | 'courtyard';

export interface MascotPose {
  phase: number;
  hopY: number;
  squashX: number;
  squashY: number;
  bodyTiltDeg: number;
  leftArmDeg: number;
  rightArmDeg: number;
  frontLegDeg: number;
  backLegDeg: number;
  headNodDeg: number;
  propDeg: number;
  tasselDeg: number;
  shadowScale: number;
  shadowOpacity: number;
  dustOpacity: number;
  dustX: number;
  dustY: number;
  dustScale: number;
  blinkScaleY: number;
}

export interface MascotPartHandles {
  hopper: HTMLDivElement | null;
  shadow: HTMLDivElement | null;
  dust: HTMLDivElement | null;
  backArm: HTMLDivElement | null;
  frontArm: HTMLDivElement | null;
  leftArm: HTMLDivElement | null;
  rightArm: HTMLDivElement | null;
  backLeg: HTMLDivElement | null;
  frontLeg: HTMLDivElement | null;
  head: HTMLDivElement | null;
  prop: HTMLDivElement | null;
  tassel: HTMLDivElement | null;
  eyelid: HTMLDivElement | null;
  pupils: HTMLDivElement | null;
}

const MASCOT_META: Record<MascotKind, { titleVi: string; shortVi: string }> = {
  panda: { titleVi: 'Tiểu Hùng Thư Sinh', shortVi: 'Tiểu Hùng' },
  dragon: { titleVi: 'Tiểu Long Cát Tường', shortVi: 'Tiểu Long' },
  rabbit: { titleVi: 'Thỏ Ngọc Đèn Lồng', shortVi: 'Thỏ Ngọc' },
};

const MASCOT_THEMES: Record<
  MascotKind,
  {
    robeTop: string;
    robeBottom: string;
    robeBack: string;
    collarLight: string;
    trimGold: string;
    sashBg: string;
    bootMain: string;
    bootCuff: string;
  }
> = {
  panda: {
    robeTop: '#B91C1C',
    robeBottom: '#7F1D1D',
    robeBack: '#6B1414',
    collarLight: '#FEF3C7',
    trimGold: '#F59E0B',
    sashBg: '#0F766E',
    bootMain: '#1C1917',
    bootCuff: '#FDE68A',
  },
  dragon: {
    robeTop: '#0F766E',
    robeBottom: '#115E59',
    robeBack: '#0D4A46',
    collarLight: '#CCFBF1',
    trimGold: '#FBBF24',
    sashBg: '#B45309',
    bootMain: '#064E3B',
    bootCuff: '#A7F3D0',
  },
  rabbit: {
    robeTop: '#E11D48',
    robeBottom: '#9F1239',
    robeBack: '#881337',
    collarLight: '#FFF1F2',
    trimGold: '#FBBF24',
    sashBg: '#F59E0B',
    bootMain: '#4C0519',
    bootCuff: '#FECDD3',
  },
};

/**
 * Full-body Jiangshi-grade 60fps procedural hopping, squash-stretch, arm/leg kicks,
 * dust-puff landing & eye blinking kinematics.
 */
export function computeMascotKinematics(
  elapsedSec: number,
  mood: MascotMood,
  side: 'left' | 'right',
  reducedMotion = false
): MascotPose {
  const offset = side === 'right' ? 0.38 : 0;
  const period =
    mood === 'combo' || mood === 'victory' ? 0.62 : mood === 'cheer' ? 0.72 : 0.96;
  const phase = ((((elapsedSec + offset) / period) % 1) + 1) % 1;

  if (reducedMotion) {
    return {
      phase,
      hopY: 0,
      squashX: 1,
      squashY: 1,
      bodyTiltDeg: 0,
      leftArmDeg: 0,
      rightArmDeg: 0,
      frontLegDeg: 0,
      backLegDeg: 0,
      headNodDeg: 0,
      propDeg: 0,
      tasselDeg: 0,
      shadowScale: 1,
      shadowOpacity: 0.34,
      dustOpacity: 0,
      dustX: 0,
      dustY: 0,
      dustScale: 0.75,
      blinkScaleY: 1,
    };
  }

  const isExcited = mood === 'cheer' || mood === 'combo' || mood === 'victory';
  const amp =
    mood === 'combo' || mood === 'victory'
      ? 24
      : mood === 'cheer'
      ? 19
      : mood === 'oops'
      ? 6
      : 13;
  const isGround = phase < 0.2 || phase > 0.84;
  const flutterWave = Math.sin(2 * Math.PI * (phase - 0.18));

  let hopY = 0;
  let squashX = 1;
  let squashY = 1;
  let bodyTiltDeg = 0;
  let frontLegDeg = 0;
  let backLegDeg = 0;
  let headNodDeg = 2.8 * Math.sin(2 * Math.PI * phase);
  let shadowScale = 1.06;
  let shadowOpacity = 0.38;
  let dustOpacity = 0;
  let dustX = 0;
  let dustY = 0;
  let dustScale = 0.7;

  if (isGround) {
    const w = phase < 0.2 ? (phase + 0.16) / 0.36 : (phase - 0.84) / 0.36;
    const impact = Math.sin(Math.max(0, Math.min(1, w)) * Math.PI);
    const soft = impact * impact;
    hopY = 0;
    squashX = 1 + 0.11 * soft;
    squashY = 1 - 0.12 * soft;
    bodyTiltDeg = (side === 'right' ? 3.5 : -3.5) * soft;
    shadowScale = 1.08 + 0.08 * soft;
    shadowOpacity = 0.42;
    dustOpacity = Math.max(0, 0.78 * impact * (1 - 0.3 * w));
    dustX = (side === 'right' ? -1 : 1) * (4 + 14 * w);
    dustY = -2 - 5 * impact;
    dustScale = 0.72 + 0.65 * w;
    headNodDeg += 5 * soft;
  } else {
    const u = (phase - 0.2) / 0.64;
    const arch = 4 * u * (1 - u);
    const sinU = Math.sin(u * Math.PI);
    const env = sinU * sinU;
    hopY = -amp * arch;
    squashX = 1 - 0.075 * env;
    squashY = 1 + 0.095 * env;
    bodyTiltDeg = (side === 'right' ? -6.5 : 6.5) * env;
    frontLegDeg = (isExcited ? 26 : 16) * env;
    backLegDeg = -(isExcited ? 22 : 13) * env;
    shadowScale = 1.05 - 0.38 * arch;
    shadowOpacity = 0.36 - 0.18 * arch;
    headNodDeg -= (isExcited ? 7 : 4) * env;
  }

  const armWave = Math.sin(2 * Math.PI * (phase - 0.12));
  const leftArmDeg = isExcited
    ? -48 + 26 * armWave
    : mood === 'oops'
    ? 22 + 8 * armWave
    : -14 + 18 * armWave;
  const rightArmDeg = isExcited
    ? 52 - 28 * armWave
    : mood === 'oops'
    ? -20 - 8 * armWave
    : 16 - 18 * armWave;

  const propDeg = (isExcited ? 22 : 11) * Math.sin(2 * Math.PI * (phase - 0.26));
  const tasselDeg = 14 * flutterWave + (isExcited ? 10 : 4);

  const blinkPeriod = side === 'right' ? 3.4 : 2.8;
  const bt = ((elapsedSec % blinkPeriod) + blinkPeriod) % blinkPeriod;
  const blinkScaleY = bt < 0.14 ? 1 - 0.92 * Math.sin((bt / 0.14) * Math.PI) : 1;

  return {
    phase,
    hopY,
    squashX,
    squashY,
    bodyTiltDeg,
    leftArmDeg,
    rightArmDeg,
    frontLegDeg,
    backLegDeg,
    headNodDeg,
    propDeg,
    tasselDeg,
    shadowScale,
    shadowOpacity,
    dustOpacity,
    dustX,
    dustY,
    dustScale,
    blinkScaleY,
  };
}

export function applyMascotPoseToDom(
  handles: MascotPartHandles,
  pose: MascotPose
): void {
  if (handles.hopper) {
    handles.hopper.style.transform = `translate3d(0px, ${pose.hopY.toFixed(2)}px, 0) scale3d(${pose.squashX.toFixed(4)}, ${pose.squashY.toFixed(4)}, 1) rotate(${pose.bodyTiltDeg.toFixed(2)}deg)`;
  }
  if (handles.shadow) {
    handles.shadow.style.transform = `scale3d(${pose.shadowScale.toFixed(3)}, ${pose.shadowScale.toFixed(3)}, 1)`;
    handles.shadow.style.opacity = pose.shadowOpacity.toFixed(3);
  }
  if (handles.dust) {
    if (pose.dustOpacity <= 0.001) {
      if (handles.dust.style.opacity !== '0') {
        handles.dust.style.opacity = '0';
      }
    } else {
      handles.dust.style.transform = `translate3d(${pose.dustX.toFixed(2)}px, ${pose.dustY.toFixed(2)}px, 0) scale3d(${pose.dustScale.toFixed(3)}, ${pose.dustScale.toFixed(3)}, 1)`;
      handles.dust.style.opacity = pose.dustOpacity.toFixed(3);
    }
  }
  const backArmEl = handles.backArm ?? handles.leftArm;
  if (backArmEl) {
    backArmEl.style.transform = `rotate(${pose.leftArmDeg.toFixed(2)}deg)`;
  }
  const frontArmEl = handles.frontArm ?? handles.rightArm;
  if (frontArmEl) {
    frontArmEl.style.transform = `rotate(${pose.rightArmDeg.toFixed(2)}deg)`;
  }
  if (handles.frontLeg) {
    handles.frontLeg.style.transform = `rotate(${pose.frontLegDeg.toFixed(2)}deg)`;
  }
  if (handles.backLeg) {
    handles.backLeg.style.transform = `rotate(${pose.backLegDeg.toFixed(2)}deg)`;
  }
  if (handles.head) {
    handles.head.style.transform = `rotate(${pose.headNodDeg.toFixed(2)}deg)`;
  }
  if (handles.prop) {
    handles.prop.style.transform = `rotate(${pose.propDeg.toFixed(2)}deg)`;
  }
  if (handles.tassel) {
    handles.tassel.style.transform = `rotate(${pose.tasselDeg.toFixed(2)}deg)`;
  }
  if (handles.eyelid) {
    if (pose.blinkScaleY >= 0.999) {
      if (handles.eyelid.style.transform !== '') {
        handles.eyelid.style.transform = '';
      }
    } else {
      handles.eyelid.style.transform = `scale3d(1, ${pose.blinkScaleY.toFixed(3)}, 1)`;
    }
  }
}

export function useMascotMood(initialMood: MascotMood = 'idle') {
  const [mood, setMood] = useState<MascotMood>(initialMood);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const resetMood = useCallback(() => {
    clearTimer();
    setMood(initialMood);
  }, [clearTimer, initialMood]);

  const triggerMood = useCallback(
    (next: MascotMood, durationMs = 1500) => {
      clearTimer();
      setMood(next);
      if (durationMs > 0 && typeof window !== 'undefined') {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setMood(initialMood);
        }, durationMs);
      }
    },
    [clearTimer, initialMood]
  );

  useEffect(() => clearTimer, [clearTimer]);

  return { mood, setMood, triggerMood, resetMood };
}

export interface CheeringMascotRigProps {
  kind: MascotKind;
  mood: MascotMood;
  combo?: number;
  side?: 'left' | 'right';
  size?: 'xs' | 'sm' | 'md';
  speech?: string | null;
  className?: string;
}

const LAYER_BASE_CLASS = 'pointer-events-none absolute inset-0';

export const CheeringMascot: React.FC<CheeringMascotRigProps> = ({
  kind,
  mood,
  combo = 0,
  side = 'left',
  size = 'md',
  speech,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '_');
  const rigRootRef = useRef<HTMLDivElement | null>(null);
  const handlesRef = useRef<MascotPartHandles>({
    hopper: null,
    shadow: null,
    dust: null,
    backArm: null,
    frontArm: null,
    leftArm: null,
    rightArm: null,
    backLeg: null,
    frontLeg: null,
    head: null,
    prop: null,
    tassel: null,
    eyelid: null,
    pupils: null,
  });

  const moodRef = useRef<MascotMood>(mood);
  moodRef.current = mood;
  const pointerNormRef = useRef({ x: 0, y: 0 });
  const smoothPupilRef = useRef({ x: 0, y: 0 });
  const cachedCenterRef = useRef({ cx: 0, cy: 0, valid: false });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = Boolean(mq?.matches);
    let rafId = 0;
    let startMs = performance.now();

    const updateRigRect = () => {
      const target = rigRootRef.current ?? handlesRef.current.hopper;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cachedCenterRef.current = {
          cx: rect.left + rect.width * 0.5,
          cy: rect.top + rect.height * 0.38,
          valid: true,
        };
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            updateRigRect();
          })
        : null;

    if (resizeObserver && rigRootRef.current) {
      resizeObserver.observe(rigRootRef.current);
    }
    updateRigRect();

    const onPointerMove = (ev: PointerEvent) => {
      if (!cachedCenterRef.current.valid) {
        updateRigRect();
      }
      const { cx, cy, valid } = cachedCenterRef.current;
      if (!valid) return;
      pointerNormRef.current.x = Math.max(-1, Math.min(1, (ev.clientX - cx) / 260));
      pointerNormRef.current.y = Math.max(-1, Math.min(1, (ev.clientY - cy) / 260));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', updateRigRect, { passive: true });
    window.addEventListener('scroll', updateRigRect, { passive: true, capture: true });

    const loop = (nowMs: number) => {
      if (reducedMotion) return;
      const elapsedSec = (nowMs - startMs) / 1000;
      const pose = computeMascotKinematics(elapsedSec, moodRef.current, side, false);
      applyMascotPoseToDom(handlesRef.current, pose);

      const sp = smoothPupilRef.current;
      const tgt = pointerNormRef.current;
      sp.x += (tgt.x * 2.1 - sp.x) * 0.16;
      sp.y += (tgt.y * 1.5 - sp.y) * 0.16;
      if (handlesRef.current.pupils) {
        handlesRef.current.pupils.style.transform = `translate3d(${sp.x.toFixed(2)}px, ${sp.y.toFixed(2)}px, 0)`;
      }

      rafId = requestAnimationFrame(loop);
    };

    const applyStaticNeutral = () => {
      const neutralPose = computeMascotKinematics(0, moodRef.current, side, true);
      applyMascotPoseToDom(handlesRef.current, neutralPose);
      if (handlesRef.current.pupils) {
        handlesRef.current.pupils.style.transform = '';
      }
    };

    const onMqChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      cancelAnimationFrame(rafId);
      if (reducedMotion) {
        applyStaticNeutral();
      } else {
        startMs = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    if (mq) {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onMqChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onMqChange);
      }
    }

    if (reducedMotion) {
      applyStaticNeutral();
    } else {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', updateRigRect);
      window.removeEventListener('scroll', updateRigRect, { capture: true });
      if (mq) {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', onMqChange);
        } else if (typeof mq.removeListener === 'function') {
          mq.removeListener(onMqChange);
        }
      }
    };
  }, [side]);

  const theme = MASCOT_THEMES[kind];
  const sizeClass =
    size === 'xs'
      ? 'h-14 w-12 sm:h-16 sm:w-14'
      : size === 'sm'
      ? 'h-[72px] w-[62px] sm:h-20 sm:w-[70px]'
      : 'h-20 w-[70px] sm:h-24 sm:w-[84px]';

  const isExcitedMood = mood === 'cheer' || mood === 'combo' || mood === 'victory';
  const isDizzy = mood === 'oops';
  const isVictory = mood === 'victory';
  const showBurst = mood === 'combo' || mood === 'victory' || combo >= 3;
  const hidePupils = isVictory || isDizzy;

  return (
    <div
      data-testid={`cheering-mascot-${kind}-${side}`}
      data-mood={mood}
      aria-label={MASCOT_META[kind].titleVi}
      className={`relative flex flex-col items-center overflow-visible select-none ${className}`}
    >
      {speech && (
        <div
          className={`mb-0.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-black shadow-sm animate-mascot-speech ${
            isDizzy
              ? 'border-rose-300 bg-rose-50 text-rose-800'
              : showBurst
              ? 'border-amber-400 bg-gradient-to-r from-amber-300 to-yellow-200 text-red-950'
              : 'border-amber-300 bg-white/95 text-red-900'
          }`}
        >
          {speech}
        </div>
      )}

      {/* Rig Container (12-Layer JiangshiPuppet Standard) */}
      <div
        ref={rigRootRef}
        className={`relative flex items-end justify-center overflow-visible ${sizeClass}`}
        style={{ contain: 'layout style' }}
      >
        {/* GPU Cheer Aura & Sparkle Accents */}
        {showBurst && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-t from-amber-300/35 to-yellow-200/20 animate-mascot-aura"
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 120 140"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <g className="animate-mascot-sparkle">
                <path
                  d="M16 32 L18.5 26 L21 32 L27 34.5 L21 37 L18.5 43 L16 37 L10 34.5 Z"
                  fill="#FBBF24"
                  stroke="#3E2415"
                  strokeWidth="1.2"
                />
              </g>
              <g className="animate-mascot-sparkle" style={{ animationDelay: '0.45s' }}>
                <path
                  d="M101 26 L103 21 L105 26 L110 28 L105 30 L103 35 L101 30 L96 28 Z"
                  fill="#FDE047"
                  stroke="#3E2415"
                  strokeWidth="1.2"
                />
              </g>
            </svg>
          </>
        )}

        {/* Layer 1: Ground Contact Shadow */}
        <div
          ref={(el) => {
            handlesRef.current.shadow = el;
          }}
          data-part="shadow"
          aria-hidden="true"
          className={`${LAYER_BASE_CLASS} will-change-transform`}
          style={{ transformOrigin: '50% 92.1%' }}
        >
          <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
            <ellipse cx="60" cy="129" rx="28" ry="6.2" fill="#2A160B" opacity="0.82" />
          </svg>
        </div>

        {/* Layer 2: Courtyard Landing Dust Puff */}
        <div
          ref={(el) => {
            handlesRef.current.dust = el;
          }}
          data-part="dust"
          aria-hidden="true"
          className={`${LAYER_BASE_CLASS} will-change-transform`}
          style={{ transformOrigin: '50% 88.5%', opacity: 0 }}
        >
          <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
            <circle cx="52" cy="125" r="5" fill="#F5E6C8" opacity="0.92" />
            <circle cx="60" cy="122" r="4" fill="#FFFDF8" opacity="0.88" />
            <circle cx="68" cy="125" r="3.4" fill="#E7D1A7" opacity="0.84" />
          </svg>
        </div>

        {/* Layer 3: Main Articulated Hopper Rig (ground pivot y=128/140) */}
        <div
          ref={(el) => {
            handlesRef.current.hopper = el;
          }}
          data-part="hopper"
          className={`${LAYER_BASE_CLASS} will-change-transform`}
          style={{ transformOrigin: '50% 91.4%' }}
        >
          {/* Layer 4: Back Arm (leftArm) */}
          <div
            ref={(el) => {
              handlesRef.current.backArm = el;
              handlesRef.current.leftArm = el;
            }}
            data-part="back-arm"
            className={`${LAYER_BASE_CLASS} will-change-transform`}
            style={{ transformOrigin: '28.3% 56.4%' }}
          >
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id={`${uid}_barm`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={theme.robeTop} />
                  <stop offset="100%" stopColor={theme.robeBack} />
                </linearGradient>
              </defs>
              <path
                d="M44 76 L20 71 C16 70 14 74 15 79 L17 85 C18 88 22 89 27 88 L44 85 Z"
                fill={`url(#${uid}_barm)`}
                stroke="#3E2415"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path
                d="M21 71.5 L21.5 88"
                stroke={theme.trimGold}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle
                cx="14.5"
                cy="79"
                r="5.2"
                fill={kind === 'dragon' ? '#6EE7B7' : kind === 'rabbit' ? '#FFFDF9' : '#29221E'}
                stroke="#3E2415"
                strokeWidth="2.1"
              />
            </svg>
          </div>

          {/* Layer 5: Back Leg */}
          <div
            ref={(el) => {
              handlesRef.current.backLeg = el;
            }}
            data-part="back-leg"
            className={`${LAYER_BASE_CLASS} will-change-transform`}
            style={{ transformOrigin: '40% 76.4%' }}
          >
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <rect
                x="41"
                y="104"
                width="13"
                height="14"
                rx="4"
                fill={kind === 'dragon' ? '#047857' : kind === 'rabbit' ? '#F5EBE4' : '#29221E'}
                stroke="#3E2415"
                strokeWidth="2.1"
              />
              <path
                d="M36 118 C36 115.5 39 114.5 45 114.5 L53 114.5 C55 114.5 56 116.5 56 120 L55 125 C55 127 53 128 50 128 L37 128 C34 128 33 124.5 35 121 Z"
                fill={theme.bootMain}
                stroke="#3E2415"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path d="M35.5 126.5 L54 126.5" stroke="#FFFBEB" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="40" cy="121.5" r="1.4" fill={theme.trimGold} />
            </svg>
          </div>

          {/* Layer 6: Front Leg */}
          <div
            ref={(el) => {
              handlesRef.current.frontLeg = el;
            }}
            data-part="front-leg"
            className={`${LAYER_BASE_CLASS} will-change-transform`}
            style={{ transformOrigin: '60% 76.4%' }}
          >
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <rect
                x="64"
                y="104"
                width="13"
                height="14"
                rx="4"
                fill={kind === 'dragon' ? '#059669' : kind === 'rabbit' ? '#FFFDF9' : '#29221E'}
                stroke="#3E2415"
                strokeWidth="2.1"
              />
              <path
                d="M62 118 C62 115.5 65 114.5 71 114.5 L79 114.5 C82 114.5 84 116.5 84 120 L83 125 C83 127 81 128 78 128 L64 128 C61 128 60 124.5 61 121 Z"
                fill={theme.bootMain}
                stroke="#3E2415"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path d="M62.5 126.5 L81.5 126.5" stroke="#FFFBEB" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="78" cy="121.5" r="1.4" fill={theme.trimGold} />
            </svg>
          </div>

          {/* Layer 7: Imperial Academy Silk Robe Torso */}
          <div data-part="torso" className={LAYER_BASE_CLASS}>
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id={`${uid}_robe`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={theme.robeTop} />
                  <stop offset="100%" stopColor={theme.robeBottom} />
                </linearGradient>
              </defs>
              {/* Main A-Line Robe Silhouette */}
              <path
                d="M43 72 L77 72 C83 82 87 97 86 111 C86 114.5 83 116 78 116 L42 116 C37 116 34 114.5 34 111 C33 97 37 82 43 72 Z"
                fill={`url(#${uid}_robe)`}
                stroke="#3E2415"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {/* Bottom Gold Cloud-Wave Embroidery */}
              <path
                d="M36 111 Q42 106.5 48 111 Q54 106.5 60 111 Q66 106.5 72 111 Q78 106.5 84 111"
                fill="none"
                stroke={theme.trimGold}
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              {/* Mandarin Collar & Diagonal Silk Placket */}
              <path
                d="M45 73 Q60 80 75 73"
                fill="none"
                stroke={theme.collarLight}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                d="M59 77.5 L69 86 L69 115"
                fill="none"
                stroke={theme.trimGold}
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              {/* Jade / Gold Sash & Imperial Medallion */}
              <rect
                x="38"
                y="96.5"
                width="44"
                height="5"
                rx="2.5"
                fill={theme.sashBg}
                stroke="#3E2415"
                strokeWidth="1.6"
              />
              <circle
                cx="60"
                cy="99"
                r="4.2"
                fill={theme.trimGold}
                stroke="#3E2415"
                strokeWidth="1.5"
              />
              <circle cx="59" cy="98" r="1.3" fill="#FEF3C7" />
              {/* Chest Lotus/Cloud Emblem */}
              <circle
                cx="53"
                cy="86"
                r="5.2"
                fill={theme.trimGold}
                stroke="#3E2415"
                strokeWidth="1.5"
              />
              <path
                d="M50.5 86 Q53 82.5 55.5 86 Q53 89.5 50.5 86 Z"
                fill={theme.collarLight}
              />
            </svg>
          </div>

          {/* Layer 8: Articulated Head + Layer 9 Tassel/Crest/Ears + Layer 10 Eyelid + Layer 11 Pupils */}
          <div
            ref={(el) => {
              handlesRef.current.head = el;
            }}
            data-part="head"
            className={`${LAYER_BASE_CLASS} will-change-transform`}
            style={{ transformOrigin: '50% 48.6%' }}
          >
            {/* Layer 9: Articulated Head Crest / Tassel / Rabbit Ears */}
            <div
              ref={(el) => {
                handlesRef.current.tassel = el;
              }}
              data-part="tassel"
              className={`${LAYER_BASE_CLASS} will-change-transform`}
              style={{ transformOrigin: kind === 'rabbit' ? '50% 24%' : '50% 10.7%' }}
            >
              <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
                {kind === 'panda' && (
                  <>
                    <path
                      d="M61 15 C74 11 85 17 89 27 C82 28 76 23 62 18 Z"
                      fill="#DC2626"
                      stroke="#3E2415"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx="87"
                      cy="26"
                      r="2.8"
                      fill="#FBBF24"
                      stroke="#3E2415"
                      strokeWidth="1.4"
                    />
                  </>
                )}

                {kind === 'dragon' && (
                  <>
                    <defs>
                      <linearGradient id={`${uid}_crest`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FDE047" />
                        <stop offset="100%" stopColor="#D97706" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M53 24 C51 14 55 7 60 5 C63 9 62 14 66 10 C70 14 69 20 66 24 Z"
                      fill={`url(#${uid}_crest)`}
                      stroke="#3E2415"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {kind === 'rabbit' && (
                  <>
                    {/* Long Articulated Rabbit Ears */}
                    <g transform="rotate(-11 45 31)">
                      <ellipse
                        cx="44"
                        cy="16"
                        rx="7.5"
                        ry="17"
                        fill="#FFFDF9"
                        stroke="#3E2415"
                        strokeWidth="2.2"
                      />
                      <ellipse cx="44" cy="17" rx="3.8" ry="11.5" fill="#FDA4AF" />
                    </g>
                    <g transform="rotate(11 75 31)">
                      <ellipse
                        cx="76"
                        cy="16"
                        rx="7.5"
                        ry="17"
                        fill="#FFFDF9"
                        stroke="#3E2415"
                        strokeWidth="2.2"
                      />
                      <ellipse cx="76" cy="17" rx="3.8" ry="11.5" fill="#FDA4AF" />
                    </g>
                    {/* Palace Hair Ribbon Bow */}
                    <path
                      d="M53 28 L60 31 L53 34 Z M67 28 L60 31 L67 34 Z"
                      fill="#F43F5E"
                      stroke="#3E2415"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx="60"
                      cy="31"
                      r="3"
                      fill="#FBBF24"
                      stroke="#3E2415"
                      strokeWidth="1.5"
                    />
                  </>
                )}
              </svg>
            </div>

            {/* Character Head Illustration */}
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <defs>
                <radialGradient id={`${uid}_head`} cx="40%" cy="38%" r="65%">
                  {kind === 'dragon' ? (
                    <>
                      <stop offset="0%" stopColor="#A7F3D0" />
                      <stop offset="55%" stopColor="#34D399" />
                      <stop offset="100%" stopColor="#059669" />
                    </>
                  ) : kind === 'rabbit' ? (
                    <>
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="72%" stopColor="#FFF7F5" />
                      <stop offset="100%" stopColor="#FCE7E1" />
                    </>
                  ) : (
                    <>
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="70%" stopColor="#FFFBF4" />
                      <stop offset="100%" stopColor="#F3EADF" />
                    </>
                  )}
                </radialGradient>
                {kind === 'dragon' && (
                  <linearGradient id={`${uid}_horn`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FDE047" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                )}
              </defs>

              {/* Character Ears / Dragon Horns Behind Head */}
              {kind === 'panda' && (
                <>
                  <circle
                    cx="34"
                    cy="29"
                    r="10"
                    fill="#29221E"
                    stroke="#3E2415"
                    strokeWidth="2.2"
                  />
                  <circle cx="34" cy="29.5" r="4.8" fill="#44403C" />
                  <circle
                    cx="86"
                    cy="29"
                    r="10"
                    fill="#29221E"
                    stroke="#3E2415"
                    strokeWidth="2.2"
                  />
                  <circle cx="86" cy="29.5" r="4.8" fill="#44403C" />
                </>
              )}

              {kind === 'dragon' && (
                <>
                  {/* Curved Golden Antler Horns */}
                  <path
                    d="M42 29 C35 20 31 14 34 8 C37 11 39 14 41 16 L44 10 C47 14 48 21 48 27 Z"
                    fill={`url(#${uid}_horn)`}
                    stroke="#3E2415"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M78 29 C85 20 89 14 86 8 C83 11 81 14 79 16 L76 10 C73 14 72 21 72 27 Z"
                    fill={`url(#${uid}_horn)`}
                    stroke="#3E2415"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                  {/* Jade Cheek Tufts */}
                  <path
                    d="M32 49 L25 46 L29 52 L24 55 L32 56 Z"
                    fill="#10B981"
                    stroke="#3E2415"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M88 49 L95 46 L91 52 L96 55 L88 56 Z"
                    fill="#10B981"
                    stroke="#3E2415"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {/* Main Head Ellipse */}
              <ellipse
                cx="60"
                cy="49"
                rx="27.5"
                ry="24"
                fill={`url(#${uid}_head)`}
                stroke="#3E2415"
                strokeWidth="2.4"
              />

              {/* Panda Scholar Cap */}
              {kind === 'panda' && (
                <>
                  <path
                    d="M40 28 C44 16 53 14 60 14 C67 14 76 16 80 28 Z"
                    fill="#991B1B"
                    stroke="#3E2415"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M36 29 C46 24 74 24 84 29 C85 32 82 34 78 33 C66 30 54 30 42 33 C38 34 35 32 36 29 Z"
                    fill="#1C1917"
                    stroke="#FBBF24"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="60"
                    cy="14"
                    r="4"
                    fill="#FBBF24"
                    stroke="#3E2415"
                    strokeWidth="1.7"
                  />
                  <circle cx="58.8" cy="12.8" r="1.2" fill="#FEF3C7" />
                </>
              )}

              {/* Dragon Snout Highlight & Golden Brow Ridges */}
              {kind === 'dragon' && (
                <>
                  <ellipse cx="60" cy="56.5" rx="14.5" ry="9" fill="#D1FAE5" opacity="0.88" />
                  <path
                    d="M42 38 Q47 34.5 52 38"
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M68 38 Q73 34.5 78 38"
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle cx="55.5" cy="53" r="1.4" fill="#3E2415" />
                  <circle cx="64.5" cy="53" r="1.4" fill="#3E2415" />
                </>
              )}

              {/* Panda Eye Patches & Nose */}
              {kind === 'panda' && (
                <>
                  <ellipse
                    cx="46.5"
                    cy="48.5"
                    rx="7.6"
                    ry="9"
                    transform="rotate(-14 46.5 48.5)"
                    fill="#29221E"
                    stroke="#3E2415"
                    strokeWidth="1.5"
                  />
                  <ellipse
                    cx="73.5"
                    cy="48.5"
                    rx="7.6"
                    ry="9"
                    transform="rotate(14 73.5 48.5)"
                    fill="#29221E"
                    stroke="#3E2415"
                    strokeWidth="1.5"
                  />
                  <ellipse cx="60" cy="55" rx="4.2" ry="2.7" fill="#29221E" />
                  <circle cx="58.7" cy="54.2" r="0.9" fill="#FFFFFF" opacity="0.7" />
                </>
              )}

              {/* Rabbit Cute Nose & Whiskers */}
              {kind === 'rabbit' && (
                <>
                  <path
                    d="M57 53.5 Q60 52 63 53.5 L60 56.5 Z"
                    fill="#FB7185"
                    stroke="#3E2415"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M36 53 L43 54 M35 57 L43 57 M77 54 L84 53 M77 57 L85 57"
                    stroke="#A8A29E"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </>
              )}

              {/* Rosy Chibi Cheeks */}
              <ellipse cx="38" cy="57.5" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.88" />
              <ellipse cx="82" cy="57.5" rx="4.8" ry="2.8" fill="#FDA4AF" opacity="0.88" />

              {/* Mood Mouth */}
              {isDizzy ? (
                <ellipse
                  cx="60"
                  cy="62"
                  rx="3.6"
                  ry="4.2"
                  fill="#991B1B"
                  stroke="#3E2415"
                  strokeWidth="1.8"
                />
              ) : isExcitedMood ? (
                <>
                  <path
                    d="M52.5 59.5 Q60 69.5 67.5 59.5 Z"
                    fill="#E11D48"
                    stroke="#3E2415"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path d="M56 63.5 Q60 61.5 64 63.5 Q60 66.5 56 63.5 Z" fill="#FDA4AF" />
                </>
              ) : (
                <path
                  d="M54.5 60 Q57.2 63 60 60.5 Q62.8 63 65.5 60"
                  fill="none"
                  stroke="#3E2415"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Oops Sweat Drop */}
              {isDizzy && (
                <path
                  d="M80 34 C83 38 84 41 81.5 43.5 C79 45.5 76 44 76.5 41 C77 38.5 78.5 36.5 80 34 Z"
                  fill="#7DD3FC"
                  stroke="#3E2415"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              )}
            </svg>

            {/* Layer 10: Blinking Eyelid Layer */}
            <div
              ref={(el) => {
                handlesRef.current.eyelid = el;
              }}
              data-part="eyelid"
              className={`${LAYER_BASE_CLASS} will-change-transform`}
              style={{ transformOrigin: '50% 37.1%' }}
            >
              <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
                {isDizzy ? (
                  <>
                    <path
                      d="M42 44 L50 48 L42 52"
                      fill="none"
                      stroke={kind === 'panda' ? '#FFFDF8' : '#3E2415'}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M78 44 L70 48 L78 52"
                      fill="none"
                      stroke={kind === 'panda' ? '#FFFDF8' : '#3E2415'}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                ) : isVictory ? (
                  <>
                    <path
                      d="M41 50 Q46.5 43 52 50"
                      fill="none"
                      stroke={kind === 'panda' ? '#FFFDF8' : '#3E2415'}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M68 50 Q73.5 43 79 50"
                      fill="none"
                      stroke={kind === 'panda' ? '#FFFDF8' : '#3E2415'}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  </>
                ) : (
                  <>
                    <circle
                      cx="46.5"
                      cy="48.5"
                      r="5.2"
                      fill={kind === 'panda' ? '#18181B' : '#3E2415'}
                      stroke={kind === 'panda' ? '#FFFDF8' : 'none'}
                      strokeWidth={kind === 'panda' ? '1.3' : '0'}
                    />
                    <circle
                      cx="73.5"
                      cy="48.5"
                      r="5.2"
                      fill={kind === 'panda' ? '#18181B' : '#3E2415'}
                      stroke={kind === 'panda' ? '#FFFDF8' : 'none'}
                      strokeWidth={kind === 'panda' ? '1.3' : '0'}
                    />
                  </>
                )}
              </svg>

              {/* Layer 11: Pointer-Tracked Pupils & Specular Catchlights */}
              <div
                ref={(el) => {
                  handlesRef.current.pupils = el;
                }}
                data-part="pupils"
                className={`${LAYER_BASE_CLASS} will-change-transform`}
                style={{
                  transformOrigin: '50% 37.1%',
                  opacity: hidePupils ? 0 : 1,
                }}
              >
                <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
                  {mood === 'combo' ? (
                    <>
                      <path
                        d="M45 43.5 L46.2 46 L49 47 L46.2 48 L45 50.5 L43.8 48 L41 47 L43.8 46 Z"
                        fill="#FEF08A"
                      />
                      <path
                        d="M72 43.5 L73.2 46 L76 47 L73.2 48 L72 50.5 L70.8 48 L68 47 L70.8 46 Z"
                        fill="#FEF08A"
                      />
                      <circle cx="48.5" cy="50.8" r="1.1" fill="#FFFFFF" />
                      <circle cx="75.5" cy="50.8" r="1.1" fill="#FFFFFF" />
                    </>
                  ) : (
                    <>
                      <circle cx="44.8" cy="46.4" r="1.95" fill="#FFFFFF" />
                      <circle cx="48.2" cy="50.2" r="0.9" fill="#FFFFFF" opacity="0.88" />
                      <circle cx="71.8" cy="46.4" r="1.95" fill="#FFFFFF" />
                      <circle cx="75.2" cy="50.2" r="0.9" fill="#FFFFFF" opacity="0.88" />
                    </>
                  )}
                </svg>
              </div>
            </div>
          </div>

          {/* Layer 12: Front Arm (rightArm) + Nested Articulated Prop */}
          <div
            ref={(el) => {
              handlesRef.current.frontArm = el;
              handlesRef.current.rightArm = el;
            }}
            data-part="front-arm"
            className={`${LAYER_BASE_CLASS} will-change-transform`}
            style={{ transformOrigin: '70% 56.4%' }}
          >
            <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id={`${uid}_farm`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={theme.robeTop} />
                  <stop offset="100%" stopColor={theme.robeBottom} />
                </linearGradient>
              </defs>
              <path
                d="M76 76 L99 71 C103 70 105 74 104 79 L102 85 C101 88 97 89 92 88 L75 85 Z"
                fill={`url(#${uid}_farm)`}
                stroke="#3E2415"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path
                d="M98 71.5 L97.5 88"
                stroke={theme.trimGold}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle
                cx="104.5"
                cy="79"
                r="5.2"
                fill={kind === 'dragon' ? '#6EE7B7' : kind === 'rabbit' ? '#FFFDF9' : '#29221E'}
                stroke="#3E2415"
                strokeWidth="2.1"
              />
            </svg>

            {/* Articulated Prop */}
            <div
              ref={(el) => {
                handlesRef.current.prop = el;
              }}
              data-part="prop"
              className={`${LAYER_BASE_CLASS} will-change-transform`}
              style={{ transformOrigin: '83.3% 47.1%' }}
            >
              <svg viewBox="0 0 120 140" className="h-full w-full overflow-visible">
                {kind === 'panda' && (
                  <g>
                    <defs>
                      <linearGradient id={`${uid}_fan`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#FEF08A" />
                        <stop offset="100%" stopColor="#F59E0B" />
                      </linearGradient>
                    </defs>
                    {/* Gilded Bamboo-Rib Folding Fan */}
                    <path
                      d="M103 74 L89 47 Q103 39 117 47 Z"
                      fill={`url(#${uid}_fan)`}
                      stroke="#3E2415"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M92 50 Q103 44 114 50"
                      fill="none"
                      stroke="#B91C1C"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <line x1="103" y1="74" x2="103" y2="45" stroke="#991B1B" strokeWidth="1.3" />
                    <line x1="103" y1="74" x2="96" y2="48" stroke="#991B1B" strokeWidth="1.1" />
                    <line x1="103" y1="74" x2="110" y2="48" stroke="#991B1B" strokeWidth="1.1" />
                  </g>
                )}

                {kind === 'dragon' && (
                  <g>
                    <defs>
                      <radialGradient id={`${uid}_pearl`} cx="35%" cy="35%" r="65%">
                        <stop offset="0%" stopColor="#FFFBEB" />
                        <stop offset="55%" stopColor="#5EEAD4" />
                        <stop offset="100%" stopColor="#0D9488" />
                      </radialGradient>
                    </defs>
                    {/* Glowing Imperial Jade Pearl */}
                    <circle
                      cx="105"
                      cy="62"
                      r="10.5"
                      fill={`url(#${uid}_pearl)`}
                      stroke="#3E2415"
                      strokeWidth="2"
                    />
                    <circle
                      cx="105"
                      cy="62"
                      r="13.5"
                      fill="none"
                      stroke="#FBBF24"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <circle cx="101.5" cy="58.5" r="2.6" fill="#FFFFFF" opacity="0.92" />
                  </g>
                )}

                {kind === 'rabbit' && (
                  <g>
                    <defs>
                      <linearGradient id={`${uid}_lantern`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#EF4444" />
                        <stop offset="100%" stopColor="#991B1B" />
                      </linearGradient>
                    </defs>
                    {/* Octagonal Palace Lantern + Tassel */}
                    <line x1="105" y1="76" x2="105" y2="54" stroke="#3E2415" strokeWidth="1.9" />
                    <path
                      d="M97 56 L101 52 L109 52 L113 56 L113 68 L109 72 L101 72 L97 68 Z"
                      fill={`url(#${uid}_lantern)`}
                      stroke="#3E2415"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="100"
                      y="50.5"
                      width="10"
                      height="3"
                      rx="1"
                      fill="#FBBF24"
                      stroke="#3E2415"
                      strokeWidth="1.3"
                    />
                    <rect
                      x="100"
                      y="71.5"
                      width="10"
                      height="3"
                      rx="1"
                      fill="#FBBF24"
                      stroke="#3E2415"
                      strokeWidth="1.3"
                    />
                    <ellipse cx="105" cy="62" rx="4" ry="7" fill="none" stroke="#FDE68A" strokeWidth="1.2" />
                    <path d="M105 74.5 L105 82" stroke="#DC2626" strokeWidth="2.2" strokeLinecap="round" />
                  </g>
                )}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CheeringMascotRig = CheeringMascot;

export interface MascotCheerDuoProps {
  left?: MascotKind;
  right?: MascotKind;
  mood: MascotMood;
  combo?: number;
  label?: string;
  message?: string;
  compact?: boolean;
  variant?: MascotBannerVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<MascotBannerVariant, string> = {
  parchment:
    'border-[#CFA355]/60 bg-gradient-to-r from-[#FFFDF8]/[0.92] via-[#FCF4E2]/[0.92] to-[#FFFDF8]/[0.92] text-[#5C3718]',
  teal: 'border-cyan-300/35 bg-gradient-to-r from-[#0B4A5B]/90 via-[#0F5C70]/90 to-[#0B4A5B]/90 text-cyan-50',
  sky: 'border-sky-300/65 bg-gradient-to-r from-[#F0F9FF]/[0.88] via-[#FFFDF8]/[0.92] to-[#ECFDF5]/[0.88] text-[#1E3A5F]',
  courtyard:
    'border-[#8B5E34]/65 bg-gradient-to-r from-[#F9EEDB]/[0.92] via-[#FFFDF8]/[0.92] to-[#F5E6C8]/[0.92] text-[#4A2B13]',
};

export const MascotCheerDuo: React.FC<MascotCheerDuoProps> = ({
  left = 'panda',
  right = 'dragon',
  mood,
  combo = 0,
  label,
  message,
  compact = false,
  variant = 'parchment',
  className = '',
}) => {
  const leftName = MASCOT_META[left].shortVi;
  const rightName = MASCOT_META[right].shortVi;
  const duoNames = left === right ? leftName : `${leftName} & ${rightName}`;

  const dynamicCaption =
    mood === 'combo'
      ? `🔥 ${duoNames} bùng nổ cổ vũ Combo ×${combo}!`
      : mood === 'victory'
      ? `🏆 ${duoNames} chúc mừng Trạng Nguyên nhí!`
      : mood === 'cheer'
      ? `✨ ${duoNames} reo hò: chuẩn xác lắm!`
      : mood === 'oops'
      ? `💪 ${duoNames} động viên: bình tĩnh thử lại nhé!`
      : `🏮 ${duoNames} đang nhảy cổ vũ bé!`;

  const resolvedCaption = label ?? message ?? dynamicCaption;

  const leftSpeech =
    mood === 'combo'
      ? `Combo ×${combo}!`
      : mood === 'victory'
      ? 'Thắng lớn rồi!'
      : mood === 'cheer'
      ? 'Tuyệt vời!'
      : mood === 'oops'
      ? 'Cố lên!'
      : null;

  const rightSpeech =
    mood === 'combo'
      ? 'Đỉnh quá!'
      : mood === 'victory'
      ? 'Trạng Nguyên!'
      : mood === 'cheer'
      ? 'Chuẩn xác!'
      : null;

  const mascotSize = compact ? 'xs' : 'md';

  return (
    <div
      data-testid="mascot-cheer-duo"
      data-variant={variant}
      className={`flex items-end justify-between overflow-visible rounded-2xl border shadow-sm ${
        compact ? 'gap-1.5 px-2.5 py-1' : 'gap-2 px-3 py-1.5'
      } ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <CheeringMascot
        kind={left}
        mood={mood}
        combo={combo}
        side="left"
        size={mascotSize}
        speech={compact ? null : leftSpeech}
      />
      <div className={`min-w-0 flex-1 text-center ${compact ? 'pb-1' : 'pb-1.5'}`}>
        <p className={`font-extrabold leading-snug ${compact ? 'text-[11px]' : 'text-xs'}`}>
          {resolvedCaption}
        </p>
      </div>
      <CheeringMascot
        kind={right}
        mood={mood}
        combo={combo}
        side="right"
        size={mascotSize}
        speech={compact ? null : rightSpeech}
      />
    </div>
  );
};
