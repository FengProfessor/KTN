import React from 'react';
import { ArrowRight, BookOpen, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import type { StoryEpisodeSpec } from '../types/story2d.types';
import { Story2dAudio } from '../core/Story2dAudio';

interface Story2dCompletionModalProps {
  episode: StoryEpisodeSpec;
  hasNextEpisode: boolean;
  onNextEpisode: () => void;
  onReplay: () => void;
  onBackToShelf: () => void;
}

export const Story2dCompletionModal: React.FC<Story2dCompletionModalProps> = ({
  episode,
  hasNextEpisode,
  onNextEpisode,
  onReplay,
  onBackToShelf,
}) => {
  return (
    <div
      data-testid="story2d-completion-modal"
      className="fixed inset-0 z-[75] flex items-center justify-center overflow-y-auto bg-stone-950/65 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="my-auto w-full max-w-2xl rounded-3xl border-2 border-amber-400 bg-[#FDFBF7] p-4 text-[#1F2937] shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            Hoàn Thành Tập {episode.episodeNumber}
          </span>
          <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-black text-[#CB3D30]">
            {episode.idiomZh} · {episode.idiomPinyin}
          </span>
        </div>

        <h2 className="mt-2 font-display text-lg font-black text-stone-900 sm:text-2xl">
          {episode.titleVi}
        </h2>
        <p className="mt-1 text-xs leading-relaxed font-semibold text-stone-700 sm:text-sm">
          {episode.moralDescVi}
        </p>

        {/* Highlight character summary */}
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5">
          <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-[#CB3D30] text-lg font-black text-amber-100">
            {episode.hanziHighlight.char}
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-black text-red-900">
              {episode.hanziHighlight.char} ({episode.hanziHighlight.pinyin}) — {episode.hanziHighlight.meaningVi}
            </p>
            <p className="text-stone-700">{episode.hanziHighlight.storyNoteVi}</p>
          </div>
        </div>

        {/* Sổ Lưu Niệm 8 Câu Nói */}
        <div className="mt-3.5">
          <p className="flex items-center gap-1.5 text-xs font-black text-stone-800">
            <BookOpen className="h-4 w-4 text-[#CB3D30]" />
            <span>Sổ Lưu Niệm Câu Nói — Chạm để nghe lại giọng đọc tiếng Trung</span>
          </p>
          <div className="mt-2 grid max-h-[260px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:max-h-none sm:grid-cols-2 sm:overflow-visible">
            {episode.phrases.map((ph) => (
              <button
                key={ph.id}
                type="button"
                data-testid={`story2d-phrase-${ph.id}`}
                onClick={() => Story2dAudio.speakLine(ph.hanzi, true)}
                className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-left transition hover:border-amber-400 hover:bg-amber-50/40 active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-amber-800">{ph.pinyin}</p>
                  <p className="text-sm font-black text-stone-900">{ph.hanzi}</p>
                  <p className="text-[11px] font-medium text-stone-600">{ph.vi}</p>
                </div>
                <Volume2 className="h-4 w-4 shrink-0 text-[#CB3D30]" />
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {hasNextEpisode && (
            <button
              type="button"
              data-testid="story2d-next-ep-btn"
              onClick={onNextEpisode}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#CB3D30] px-4 py-2 text-sm font-black text-white shadow-sm hover:bg-red-800 active:scale-95"
            >
              <span>Chơi tập tiếp theo</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            data-testid="story2d-replay-ep-btn"
            onClick={onReplay}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border-2 border-stone-300 bg-white px-4 py-2 text-sm font-black text-stone-800 hover:bg-stone-50 active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Chơi lại</span>
          </button>
          <button
            type="button"
            data-testid="story2d-back-shelf-btn"
            onClick={onBackToShelf}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-black text-amber-950 hover:bg-amber-100 active:scale-95"
          >
            <BookOpen className="h-4 w-4" />
            <span>Về tủ truyện</span>
          </button>
        </div>
      </div>
    </div>
  );
};
