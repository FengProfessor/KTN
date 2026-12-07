import React, { useState } from 'react';
import { Volume2, Play, ChevronRight, Sparkles } from 'lucide-react';
import type { StageSpec } from '../types/thienThu.types';
import { ThienThuAudio } from '../core/ThienThuAudio';

interface ScrollStoryIntroProps {
  stage: StageSpec;
  onStart: () => void;
}

export const ScrollStoryIntro: React.FC<ScrollStoryIntroProps> = ({ stage, onStart }) => {
  const [frameIndex, setFrameIndex] = useState(0);
  const frames = stage.scrollFrames;
  const activeFrame = frames[Math.min(frameIndex, frames.length - 1)];
  const hasNext = frameIndex < frames.length - 1;

  const handleListen = () => {
    ThienThuAudio.speakStoryVi(`${activeFrame.speakerVi}. ${activeFrame.textVi}`);
  };

  return (
    <div
      data-testid="thien-thu-scroll-intro"
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border-2 border-amber-400/80 bg-[#FAF6EE] text-stone-900 shadow-2xl">
        {/* Thanh cuộn gỗ trên đầu */}
        <div
          className={`flex items-center justify-between gap-2 bg-gradient-to-r ${activeFrame.moodBgClass} px-4 py-3 text-white`}
        >
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-200">
              <Sparkles className="h-3 w-3 shrink-0" />
              {stage.realmLabelVi}
            </span>
            <h2 className="mt-1 truncate font-display text-base font-black sm:text-lg">
              {stage.titleVi}
            </h2>
          </div>

          <button
            type="button"
            data-testid="thien-thu-listen-intro-btn"
            onClick={handleListen}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-400/20 px-3 py-1.5 text-xs font-extrabold text-amber-100 ring-1 ring-amber-300/40 transition hover:bg-amber-400/30"
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            <span>Nghe kể</span>
          </button>
        </div>

        {/* Nội dung Tranh Cuộn Giấy Tuyên */}
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-center gap-3 rounded-2xl border border-amber-200/80 bg-white/90 p-3 shadow-2xs">
            <button
              type="button"
              onClick={() => ThienThuAudio.speakHanzi(activeFrame.highlightGlyph)}
              title="Bấm nghe phát âm chữ Hán"
              className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-red-800/80 bg-gradient-to-b from-amber-50 to-amber-100 text-red-900 shadow-xs transition active:scale-95"
            >
              <span className="text-3xl leading-none font-black">{activeFrame.highlightGlyph}</span>
              <span className="mt-0.5 text-[10px] font-bold text-red-800">
                {activeFrame.highlightPinyin}
              </span>
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-wide text-amber-800 uppercase">
                Chữ tâm điểm màn này
              </p>
              <p className="mt-0.5 text-sm leading-snug font-black text-stone-900">
                {activeFrame.highlightMeaningVi}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-stone-500">
                Phương tiện: {stage.vehicleNameVi}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-amber-50/50 p-3.5">
            <p className="text-xs font-extrabold text-red-900">{activeFrame.speakerVi}:</p>
            <p className="mt-1 text-[13px] leading-relaxed font-medium text-stone-800 sm:text-sm">
              “{activeFrame.textVi}”
            </p>
          </div>

          {/* Chấm phân trang tranh cuộn */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {frames.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setFrameIndex(idx)}
                  aria-label={`Trang cuộn ${idx + 1}`}
                  className={`h-2.5 rounded-full transition-all ${
                    idx === frameIndex ? 'w-6 bg-red-800' : 'w-2.5 bg-stone-300'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {hasNext && (
                <button
                  type="button"
                  onClick={() => setFrameIndex((i) => i + 1)}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  <span>Đọc tiếp</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                data-testid="thien-thu-start-stage-btn"
                onClick={() => {
                  ThienThuAudio.stopSpeech();
                  onStart();
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-black text-white shadow-md transition hover:bg-red-900 active:scale-95 sm:text-sm"
              >
                <Play className="h-4 w-4 fill-white" />
                <span>Vào giữ chữ ngay</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
