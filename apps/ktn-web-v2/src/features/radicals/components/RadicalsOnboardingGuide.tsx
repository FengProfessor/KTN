import React, { useEffect, useState } from 'react';
import { Check, Compass, Palette, Puzzle, Sparkles, X } from 'lucide-react';
import { useI18n } from '@/i18n';

export interface RadicalsOnboardingGuideProps {
  open: boolean;
  initialDontShowAgain?: boolean;
  onConfirm: (dontShowAgain: boolean) => void;
  onDismissOnce: () => void;
}

interface GuideStepItem {
  id: string;
  icon: React.FC<{ className?: string }>;
  badgeClass: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
}

const GUIDE_STEPS: GuideStepItem[] = [
  {
    id: 'morph',
    icon: Sparkles,
    badgeClass: 'bg-red-50 text-red-700',
    titleVi: '1. Bộ thủ & Biến hình',
    titleEn: '1. Radicals & Morph',
    descVi: 'Chạm tranh hoặc kéo thanh trượt xem hình biến thành chữ, bấm loa nghe đọc & Luyện viết.',
    descEn: 'Tap the drawing or drag the slider to watch it morph, listen, and trace strokes.',
  },
  {
    id: 'xray',
    icon: Palette,
    badgeClass: 'bg-sky-50 text-sky-700',
    titleVi: '2. Soi từ nhiều màu',
    titleEn: '2. Multi-Color X-Ray',
    descVi: 'Mỗi bộ mang một màu riêng trong chữ Hán — chạm vào từ để tách bộ & xem biến thể (人 → 亻).',
    descEn: 'Each radical keeps its own color — tap words to split parts and see variants (人 → 亻).',
  },
  {
    id: 'alchemy',
    icon: Puzzle,
    badgeClass: 'bg-amber-50 text-amber-700',
    titleVi: '3. Ghép chữ 2–3 bộ',
    titleEn: '3. Combine 2–3 Radicals',
    descVi: 'Vào mục Ghép chữ, chọn 1 bộ — các bộ ghép được sẽ sáng lên để con ghép ra chữ mới.',
    descEn: 'Open Combine and pick a radical — compatible partners light up to build new Hanzi.',
  },
  {
    id: 'quiz',
    icon: Compass,
    badgeClass: 'bg-emerald-50 text-emerald-700',
    titleVi: '4. Thám tử & 201 Giản thể',
    titleEn: '4. Quiz & 201 Simplified',
    descVi: 'Chơi đoán bộ ở Thám tử, hoặc chọn 201 Giản thể và lọc theo số nét để tra trọn bộ.',
    descEn: 'Play fast rounds in Quiz, or switch to 201 Simplified and filter by stroke count.',
  },
];

export const RadicalsOnboardingGuide: React.FC<RadicalsOnboardingGuideProps> = ({
  open,
  initialDontShowAgain = true,
  onConfirm,
  onDismissOnce,
}) => {
  const { tr } = useI18n();
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(initialDontShowAgain);

  useEffect(() => {
    if (open) {
      setDontShowAgain(initialDontShowAgain);
    }
  }, [open, initialDontShowAgain]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismissOnce();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onDismissOnce]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-2 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismissOnce();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="radicals-guide-title"
        data-testid="radicals-onboarding-guide"
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-stone-200/80 bg-[#FAF8F4] p-4 shadow-xl sm:p-5"
      >
        {/* Header */}
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h2
              id="radicals-guide-title"
              className="text-[15px] font-medium text-stone-900 sm:text-base"
            >
              {tr('Cách học Bộ thủ cực dễ', 'Quick Guide to Radicals')}
            </h2>
            <p className="mt-0.5 text-xs font-normal text-stone-500">
              {tr('4 bước nhỏ giúp con nhớ nhanh chữ Hán', '4 quick steps to remember Hanzi faster')}
            </p>
          </div>
          <button
            type="button"
            data-testid="radicals-guide-close-btn"
            aria-label={tr('Đóng hướng dẫn', 'Close guide')}
            onClick={onDismissOnce}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4 Bite-sized Feature Steps */}
        <div className="space-y-2">
          {GUIDE_STEPS.map((step) => {
            const StepIcon = step.icon;
            return (
              <div
                key={step.id}
                className="flex items-start gap-2.5 rounded-2xl bg-white p-2.5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
              >
                <span
                  className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${step.badgeClass}`}
                >
                  <StepIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] leading-snug font-medium text-stone-900">
                    {tr(step.titleVi, step.titleEn)}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed font-normal text-stone-600">
                    {tr(step.descVi, step.descEn)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Interactive "Đã hiểu" Tick + Confirm Button */}
        <div className="mt-3.5 space-y-2.5 border-t border-stone-200/70 pt-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={dontShowAgain}
            data-testid="radicals-guide-ack-checkbox"
            onClick={() => setDontShowAgain((prev) => !prev)}
            className="flex w-full items-center gap-2.5 rounded-xl px-1 py-1 text-left transition-colors hover:bg-stone-200/40"
          >
            <span
              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                dontShowAgain
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-stone-300 bg-white text-transparent'
              }`}
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            </span>
            <span className="text-xs font-normal text-stone-700">
              {tr('Đã hiểu, không hiện lại lần sau', "Got it, don't show again next time")}
            </span>
          </button>

          <button
            type="button"
            data-testid="radicals-guide-confirm-btn"
            onClick={() => onConfirm(dontShowAgain)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-red-800 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-all hover:bg-red-900 active:scale-[0.98]"
          >
            <Check className="h-4 w-4" />
            <span>{tr('Đã hiểu, vào học ngay', 'Got it, start learning')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
