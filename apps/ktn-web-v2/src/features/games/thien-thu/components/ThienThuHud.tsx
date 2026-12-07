import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clock,
  Flame,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { THIEN_THU_PILOT_STAGES } from '../data/thienThuStageData';
import type { EngineStateSnapshot, StageSpec } from '../types/thienThu.types';

interface ThienThuHudProps {
  stage: StageSpec;
  snapshot: EngineStateSnapshot;
  isMuted: boolean;
  onToggleMute: () => void;
  onExit: () => void;
  onSwitchStage: (stageId: StageSpec['id']) => void;
  onTogglePrestige: () => void;
  onSwapCargo: (a: number, b: number) => void;
  onPrimaryAction: () => void;
  onJoystickMove: (dx: number, dz: number) => void;
  onRetryLotus: () => void;
  onOpenMuseum: () => void;
}

const STAGE_SHORT_PILLS: Array<{
  id: StageSpec['id'];
  icon: string;
  label: string;
  dotColor: string;
}> = [
  { id: 'stage_1_1', icon: '🌊', label: 'Nước', dotColor: 'bg-[#28BFB4]' },
  { id: 'stage_2_2', icon: '⛰️', label: 'Đất', dotColor: 'bg-[#D97706]' },
  { id: 'stage_6_1_pilot', icon: '☁️', label: 'Trời', dotColor: 'bg-[#3B82F6]' },
];

export const ThienThuHud: React.FC<ThienThuHudProps> = ({
  stage,
  snapshot,
  isMuted,
  onToggleMute,
  onExit,
  onSwitchStage,
  onTogglePrestige,
  onSwapCargo,
  onPrimaryAction,
  onJoystickMove,
  onRetryLotus,
  onOpenMuseum,
}) => {
  const [recipeDrawerOpen, setRecipeDrawerOpen] = useState(false);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);

  const handlePadPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onJoystickMove(dx / maxR, dy / maxR);
  };

  const resetPad = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  };

  const handleCargoSlotTap = (idx: number) => {
    if (idx >= snapshot.cargo.length) return;
    if (selectedSlotIdx === null) {
      setSelectedSlotIdx(idx);
      return;
    }
    if (selectedSlotIdx !== idx) {
      onSwapCargo(selectedSlotIdx, idx);
    }
    setSelectedSlotIdx(null);
  };

  let actionLabel = 'Chạm nước để chèo';
  if (stage.realm === 'land') actionLabel = 'Lái xe gom chữ';
  if (stage.realm === 'sky') actionLabel = 'Bay qua đảo mây';
  let actionActive = false;
  let actionClass =
    'border-[#24452f]/20 bg-[#FFF8EC] text-[#183028] shadow-md';

  if (snapshot.phase === 'clutch-rescue') {
    actionLabel = '🔥 Cứu Tâm Đăng!';
    actionActive = true;
    actionClass =
      'animate-pulse border-amber-300 bg-gradient-to-r from-[#EA580C] to-[#DC2626] text-white shadow-lg shadow-red-600/35';
  } else if (snapshot.craftableRecipe) {
    actionLabel = `✨ Đúc chữ ${snapshot.craftableRecipe.resultGlyph}`;
    actionActive = true;
    actionClass =
      'border-[#B91C1C]/30 bg-gradient-to-r from-[#E03E24] to-[#C2410C] text-white shadow-lg shadow-red-900/25';
  } else if (snapshot.reversedRecipeMatch) {
    actionLabel = `Đảo ô để đúc ${snapshot.reversedRecipeMatch.resultGlyph}`;
    actionActive = true;
    actionClass =
      'border-amber-500/40 bg-amber-500 text-white shadow-md';
  } else if (snapshot.nearbySplitId) {
    actionLabel = snapshot.brushAwakened
      ? '🖌️ Tách chữ mực!'
      : 'Cần Bút Thần (⺮+毛)';
    actionActive = true;
    actionClass = snapshot.brushAwakened
      ? 'border-indigo-400/50 bg-[#312E81] text-white shadow-lg'
      : 'border-amber-500/40 bg-[#FFF8EC] text-[#92400E]';
  } else if (snapshot.houses.some((h) => h.activeStrokes < h.totalStrokes)) {
    actionLabel = '🛡️ Vá nét giữ nhà';
    actionActive = true;
    actionClass = 'border-emerald-600/30 bg-[#0D9488] text-white shadow-md';
  }

  const isNight = snapshot.phase === 'night' || snapshot.phase === 'clutch-rescue';
  const secs = Math.max(0, snapshot.phaseRemainingSec);
  const clockStr = `0:${String(secs).padStart(2, '0')}`;

  return (
    <div
      data-testid="thien-thu-hud"
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4"
    >
      {/* THANH TRÊN CÙNG PHONG CÁCH KEM ẤM NHẸ NHÀNG (2 CỤM PILL) */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {/* Cụm Trái: Rời ải | Giữ chữ | Điểm */}
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] px-2.5 py-1 text-[#183028] shadow-lg sm:gap-3 sm:px-3.5 sm:py-1.5">
            <button
              type="button"
              data-testid="thien-thu-exit-btn"
              onClick={onExit}
              aria-label="Rời ải"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#24452f]/8 text-[#183028] transition hover:bg-[#24452f]/15 active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2.5 text-center sm:gap-3.5">
              <div>
                <p className="text-[8.5px] leading-none font-extrabold tracking-wider text-[#5B7065] uppercase">
                  ĐÃ GIỮ
                </p>
                <p className="mt-0.5 text-xs leading-none font-black text-[#183028] sm:text-sm">
                  {snapshot.forgedHistory.length}/{snapshot.targetForgeGoal}
                </p>
              </div>

              <div className="h-5 w-px bg-[#24452f]/12" />

              <div>
                <p className="text-[8.5px] leading-none font-extrabold tracking-wider text-[#5B7065] uppercase">
                  ĐIỂM
                </p>
                <p className="mt-0.5 text-xs leading-none font-black text-[#B45309] sm:text-sm">
                  {snapshot.score}
                </p>
              </div>
            </div>
          </div>

          {/* Cụm Phải: Đồng hồ | Đèn Tâm Hỏa | Sổ chữ | Ấn | Loa */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div
              data-testid="thien-thu-phase-pill"
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border-2 px-3 text-xs font-black shadow-lg ${
                isNight
                  ? 'border-indigo-400/40 bg-[#1E1B4B] text-amber-100'
                  : 'border-[#24452f]/20 bg-[#FFF8EC] text-[#183028]'
              }`}
              title={isNight ? 'Đêm bảo vệ làng' : 'Ban ngày gom bộ thủ'}
            >
              <Clock className={`h-3.5 w-3.5 ${isNight ? 'text-indigo-300' : 'text-[#DC2626]'}`} />
              <span className="font-mono">{clockStr}</span>
              <span className="hidden text-[10px] font-bold opacity-75 sm:inline">
                · {isNight ? 'Đêm' : 'Ngày'}
              </span>
            </div>

            <div
              data-testid="thien-thu-lamp-embers"
              className="inline-flex h-10 items-center gap-1 rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] px-2.5 text-xs font-black text-[#B45309] shadow-lg"
              title="Ngọn Đèn Tâm Hỏa"
            >
              <Flame className="h-3.5 w-3.5 fill-[#F59E0B] text-[#D97706]" />
              <span>{snapshot.heartLampEmbers}</span>
            </div>

            <button
              type="button"
              data-testid="thien-thu-open-museum-btn"
              onClick={onOpenMuseum}
              title="Xem Bảo Tàng Cổ Vật & Chữ 3D"
              className="inline-flex h-10 items-center gap-1 rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] px-2.5 text-xs font-extrabold text-[#183028] shadow-lg transition hover:bg-white"
            >
              <span>🏺</span>
              <span className="hidden md:inline">Cổ Vật</span>
            </button>

            <button
              type="button"
              data-testid="thien-thu-recipe-book-btn"
              onClick={() => setRecipeDrawerOpen((v) => !v)}
              title="Mở Sổ Chữ ghép màn này"
              className="inline-flex h-10 items-center gap-1 rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] px-2.5 text-xs font-extrabold text-[#183028] shadow-lg transition hover:bg-white"
            >
              <BookOpen className="h-4 w-4 text-[#0F766E]" />
              <span className="hidden sm:inline">Sổ Chữ</span>
            </button>

            <button
              type="button"
              data-testid="prestige-no-pinyin-toggle"
              onClick={onTogglePrestige}
              title={
                snapshot.prestigeNoPinyin
                  ? 'Đang bật Ấn Trạng Nguyên (Ẩn Pinyin)'
                  : 'Bật Ấn Trạng Nguyên để thử sức không Pinyin'
              }
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border-2 shadow-lg transition ${
                snapshot.prestigeNoPinyin
                  ? 'border-emerald-600 bg-emerald-700 text-white'
                  : 'border-[#24452f]/20 bg-[#FFF8EC] text-[#183028]'
              }`}
            >
              <Sparkles className="h-4 w-4" />
            </button>

            <button
              type="button"
              data-testid="thien-thu-mute-btn"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] text-[#183028] shadow-lg transition hover:bg-white"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#0F766E]" />}
            </button>
          </div>
        </div>

        {/* Lời khích lệ nhẹ hình viên thuốc kem ở trên-giữa */}
        {snapshot.feedbackBannerVi && snapshot.phase !== 'scroll-intro' && (
          <div
            data-testid="thien-thu-feedback-toast"
            className={`mx-auto max-w-md rounded-full border-2 px-4 py-1 text-center text-[11px] font-extrabold shadow-md sm:text-xs ${
              snapshot.feedbackKind === 'clutch'
                ? 'border-amber-300 bg-[#DC2626] text-white'
                : snapshot.feedbackKind === 'alert'
                ? 'border-indigo-300 bg-[#1E1B4B] text-indigo-100'
                : 'border-[#24452f]/20 bg-[#FFF8EC] text-[#183028]'
            }`}
          >
            {snapshot.feedbackBannerVi}
          </div>
        )}
      </div>

      {/* THANH CHỌN 3 CÕI GỌN GÀNG Ở MÉP PHẢI (tương tự nút THEMES dọc bên phải) */}
      <div className="pointer-events-auto fixed top-1/2 right-2 z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-2xl border-2 border-[#24452f]/20 bg-[#FFF8EC] p-1.5 shadow-xl sm:right-3">
        {STAGE_SHORT_PILLS.map((pill) => {
          const active = pill.id === stage.id;
          return (
            <button
              key={pill.id}
              type="button"
              data-testid={`pilot-stage-tab-${pill.id}`}
              onClick={() => onSwitchStage(pill.id)}
              title={`Chuyển sang cõi ${pill.label}`}
              className={`flex min-h-[38px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[10px] font-black transition ${
                active
                  ? 'bg-[#183028] text-[#FFF8EC] shadow-xs'
                  : 'text-[#314E40] hover:bg-[#24452f]/10'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${pill.dotColor}`} />
              <span>{pill.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sổ Chữ Mini phong cách giấy kem */}
      {recipeDrawerOpen && (
        <div className="pointer-events-auto mx-auto w-full max-w-md rounded-3xl border-2 border-[#24452f]/20 bg-[#FFF8EC]/96 p-3.5 text-[#183028] shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-[#24452f]/10 pb-2">
            <h3 className="font-display text-xs font-black text-[#991B1B] sm:text-sm">
              Sổ Tay Ghép Chữ — {stage.titleVi}
            </h3>
            <button
              type="button"
              onClick={() => setRecipeDrawerOpen(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-500 hover:bg-stone-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {stage.recipes.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-2 rounded-2xl border border-amber-200/80 bg-white px-2.5 py-1.5 text-xs"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#991B1B] text-base font-black text-amber-200">
                  {r.resultGlyph}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-extrabold text-stone-900">
                    {r.components.join(' + ')} = {r.resultGlyph} ({r.hanViet})
                  </p>
                  <p className="truncate text-[10.5px] font-medium text-stone-600">{r.meaningVi}</p>
                </div>
              </div>
            ))}
          </div>
          {!snapshot.retryLotusActive && (
            <button
              type="button"
              onClick={() => {
                onRetryLotus();
                setRecipeDrawerOpen(false);
              }}
              className="mt-2.5 w-full rounded-2xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100"
            >
              🪷 Bật Hoa Sen Bền Bỉ (+1 ô chở chữ giúp dễ giữ làng hơn)
            </button>
          )}
        </div>
      )}

      {/* VÙNG DƯỚI GỌN NHẸ: Tay lái trong suốt Trái + Khay bộ thủ kem Phải */}
      <div className="flex items-end justify-between gap-2 pb-0.5">
        <div className="pointer-events-auto flex flex-col items-center gap-1">
          <div
            ref={padRef}
            data-testid="thien-thu-joystick"
            onPointerDown={(e) => {
              activePointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              handlePadPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activePointerId.current === e.pointerId) {
                handlePadPointer(e.clientX, e.clientY);
              }
            }}
            onPointerUp={resetPad}
            onPointerCancel={resetPad}
            className="relative flex h-[68px] w-[68px] touch-none items-center justify-center rounded-full border-2 border-[#FFF8EC]/60 bg-[#FFF8EC]/30 shadow-md backdrop-blur-sm transition hover:bg-[#FFF8EC]/45 sm:h-[76px] sm:w-[76px]"
          >
            <div
              style={{
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
              }}
              className="h-8 w-8 rounded-full border-2 border-white bg-[#E03E24]/85 shadow-md"
            />
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1 rounded-full border-2 border-[#24452f]/20 bg-[#FFF8EC] px-2 py-1.5 shadow-lg">
            {Array.from({ length: snapshot.maxCargo }).map((_, idx) => {
              const item = snapshot.cargo[idx];
              const isSelected = selectedSlotIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  data-testid={`thien-thu-cargo-slot-${idx}`}
                  onClick={() => handleCargoSlotTap(idx)}
                  title={
                    item
                      ? `${item.glyph} (${item.meaningVi}) — chạm 2 ô để đổi thứ tự`
                      : 'Ô chở bộ thủ trống'
                  }
                  className={`flex h-10 w-10 flex-col items-center justify-center rounded-full border-2 transition sm:h-11 sm:w-11 ${
                    item
                      ? isSelected
                        ? 'scale-105 border-[#E03E24] bg-amber-100 text-[#991B1B] shadow-xs'
                        : 'border-[#24452f]/15 bg-white text-[#183028]'
                      : 'border-dashed border-[#24452f]/20 bg-[#24452f]/5 text-[#52695C]'
                  }`}
                >
                  {item ? (
                    <>
                      <span className="text-base leading-none font-black sm:text-lg">
                        {item.glyph}
                      </span>
                      {!snapshot.prestigeNoPinyin && (
                        <span className="text-[8.5px] leading-tight font-bold text-[#991B1B]">
                          {item.pinyin}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[9px] font-bold opacity-60">•</span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="thien-thu-action-seal-btn"
            disabled={!actionActive}
            onClick={onPrimaryAction}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border-2 px-4 py-1.5 text-xs font-black transition active:scale-95 disabled:opacity-90 sm:text-sm ${actionClass}`}
          >
            <span>{actionLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
