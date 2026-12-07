import React from 'react';
import { Award, CheckCircle2, HeartHandshake, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { ThienThuAudio } from '../core/ThienThuAudio';
import type { EngineStateSnapshot, StageSpec } from '../types/thienThu.types';

interface StageSummaryAndParentModalProps {
  stage: StageSpec;
  snapshot: EngineStateSnapshot;
  studentName: string;
  hasNextStage: boolean;
  onNextStage: () => void;
  onReplay: () => void;
  onExit: () => void;
}

export const StageSummaryAndParentModal: React.FC<StageSummaryAndParentModalProps> = ({
  stage,
  snapshot,
  studentName,
  hasNextStage,
  onNextStage,
  onReplay,
  onExit,
}) => {
  return (
    <div
      data-testid="thien-thu-victory-modal"
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-sm sm:p-5"
    >
      <div className="my-auto w-full max-w-lg overflow-hidden rounded-3xl border-2 border-amber-400 bg-[#FAF6EE] text-stone-900 shadow-2xl">
        {/* Bia Đá Trấn Giang */}
        <div className="bg-gradient-to-r from-red-900 via-red-800 to-amber-800 px-4 py-3.5 text-white sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/20 px-2.5 py-0.5 text-[10.5px] font-extrabold text-amber-200">
              <Award className="h-3.5 w-3.5" />
              Bia Đá Trấn Giang · Khắc Tên Hộ Tự
            </span>
            {snapshot.prestigeNoPinyin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[10.5px] font-black text-emerald-100">
                <Sparkles className="h-3 w-3" />
                Ấn Trạng Nguyên ×1.5
              </span>
            )}
          </div>
          <h2 className="mt-1.5 font-display text-lg font-black sm:text-xl">
            {studentName} đã thắp sáng {stage.titleVi}!
          </h2>
          <p className="text-xs font-medium text-amber-100/90">
            Điểm giữ chữ: <strong className="text-amber-300">{snapshot.score}</strong> · Chính xác{' '}
            <strong>{snapshot.accuracy}%</strong>
          </p>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          {/* Chữ đã đúc & khắc vào Bia Đá */}
          <div>
            <p className="text-[11px] font-extrabold tracking-wide text-stone-500 uppercase">
              Các chữ Hán con vừa đúc sáng
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {snapshot.forgedHistory.map((item, idx) => (
                <button
                  key={`${item.glyph}_${idx}`}
                  type="button"
                  onClick={() => ThienThuAudio.speakHanzi(item.glyph)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-xs shadow-2xs transition hover:bg-amber-50"
                >
                  <span className="text-lg leading-none font-black text-red-900">
                    {item.glyph}
                  </span>
                  <span className="font-bold text-stone-800">
                    {item.hanViet} ({item.pinyin})
                  </span>
                  <Volume2 className="h-3.5 w-3.5 text-amber-700" />
                </button>
              ))}
            </div>
          </div>

          {/* Thẻ Tre Ký Ức */}
          <div className="rounded-2xl border border-amber-300/70 bg-amber-100/60 p-3 text-xs leading-relaxed font-semibold text-amber-950">
            📜 {stage.memoryBambooSlipVi}
          </div>

          {/* Góc Phụ Huynh */}
          <div
            data-testid="thien-thu-parent-card"
            className="rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-2xs"
          >
            <div className="flex items-center gap-1.5 text-xs font-black text-emerald-900">
              <HeartHandshake className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Góc Phụ Huynh — Hôm nay con học được gì?</span>
            </div>
            <p className="mt-1 text-xs font-bold text-stone-900">{stage.parentReport.headlineVi}</p>
            <ul className="mt-1.5 space-y-1 text-[11.5px] leading-snug text-stone-700">
              {stage.parentReport.bulletsVi.map((b, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900">
              💬 {stage.parentReport.practiceQuestionVi}
            </p>
          </div>

          {/* Thanh hành động */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[42px] rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              Về sảnh trò chơi
            </button>
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Chơi lại ải này</span>
            </button>
            {hasNextStage && (
              <button
                type="button"
                data-testid="thien-thu-next-stage-btn"
                onClick={onNextStage}
                className="min-h-[42px] rounded-xl bg-red-800 px-4 py-2 text-xs font-black text-white shadow-md hover:bg-red-900"
              >
                Sang cõi tiếp theo →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
