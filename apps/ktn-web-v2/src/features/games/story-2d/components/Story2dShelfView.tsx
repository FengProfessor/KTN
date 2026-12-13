import React from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, Play, Sparkles } from 'lucide-react';
import { STORY_2D_EPISODES } from '../data/story2dEpisodes';
import type { StoryEpisodeId } from '../types/story2d.types';

interface Story2dShelfViewProps {
  completedEpisodes: StoryEpisodeId[];
  onSelectEpisode: (episodeId: StoryEpisodeId) => void;
  onExit: () => void;
}

export const Story2dShelfView: React.FC<Story2dShelfViewProps> = ({
  completedEpisodes,
  onSelectEpisode,
  onExit,
}) => {
  return (
    <div
      data-testid="story2d-shelf-view"
      className="fixed inset-0 z-[60] overflow-y-auto bg-gradient-to-b from-[#FDFBF7] via-[#FAF3E6] to-[#F5E6D3] text-[#1F2937]"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-amber-900/15 bg-white/95 px-3.5 py-2.5 shadow-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-testid="story2d-shelf-back-btn"
              onClick={onExit}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 active:scale-95"
              aria-label="Quay lại sảnh trò chơi"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="font-display text-base font-black text-[#1F2937] sm:text-xl">
                  Hành Trình Truyện Cổ & Phố Cổ 2D
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-black text-[#CB3D30]">
                  <Sparkles className="h-3 w-3" />4 Tập Song Song
                </span>
              </div>
              <p className="text-xs font-medium text-stone-600">
                Đi dạo từ Phố Bánh Bao buổi sáng tới Thư Viện 3 Truyện Cổ — nghe đọc, nói chuyện và gỡ nút thắt câu chuyện!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-900">
            <BookOpen className="h-4 w-4 text-amber-700" />
            <span>Đã xong {completedEpisodes.length}/4 tập</span>
          </div>
        </header>

        {/* Connected Journey Map Banner */}
        <div className="rounded-2xl border border-amber-300/80 bg-white/90 px-4 py-3 shadow-2xs">
          <p className="text-[11px] font-extrabold tracking-wide text-amber-900 uppercase">
            Sơ đồ nối liền 4 tập truyện
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-stone-700">
            <span className="rounded-lg bg-[#CB3D30] px-2.5 py-1 text-white">
              Tập 1 · Phố Bánh Bao
            </span>
            <span className="text-amber-700">→</span>
            <span className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900">
              Thư Viện Cuối Phố
            </span>
            <span className="text-amber-700">→</span>
            <span className="rounded-lg bg-teal-700 px-2.5 py-1 text-white">
              Tập 2 · Đầm Sen
            </span>
            <span className="rounded-lg bg-amber-600 px-2.5 py-1 text-white">
              Tập 3 · Nhường Lê
            </span>
            <span className="rounded-lg bg-emerald-700 px-2.5 py-1 text-white">
              Tập 4 · Đập Chum
            </span>
          </div>
        </div>

        {/* 4 Episode Storybook Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {STORY_2D_EPISODES.map((ep) => {
            const isDone = completedEpisodes.includes(ep.id);
            return (
              <article
                key={ep.id}
                data-testid={`story2d-card-${ep.id}`}
                className="group flex flex-col justify-between overflow-hidden rounded-3xl border-2 border-amber-900/15 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md"
              >
                <div className="relative h-36 w-full overflow-hidden sm:h-44">
                  <img
                    src={ep.bgImageUrl}
                    alt={ep.titleVi}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-stone-950/75 via-stone-950/20 to-transparent" />

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-black text-stone-900 shadow-xs">
                      Tập {ep.episodeNumber}
                    </span>
                    <span className="rounded-full bg-amber-100/95 px-2.5 py-1 text-[10px] font-extrabold text-amber-900">
                      {ep.levelBadge}
                    </span>
                  </div>

                  {isDone && (
                    <span
                      data-testid={`story2d-done-badge-${ep.id}`}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-white shadow-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Đã hoàn thành
                    </span>
                  )}

                  <div className="absolute right-3 bottom-2.5 left-3 text-white">
                    <p className="text-xs font-bold text-amber-200">{ep.titleZh}</p>
                    <h2 className="font-display text-base leading-tight font-black sm:text-lg">
                      {ep.titleVi}
                    </h2>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5 sm:p-4">
                  <div className="space-y-1.5">
                    <p className="text-xs leading-relaxed font-medium text-stone-700">
                      {ep.subtitleVi}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-bold text-amber-900">
                        Chữ điểm nhấn: {ep.hanziHighlight.char}
                      </span>
                      <span className="rounded-md bg-stone-100 px-2 py-0.5 font-semibold text-stone-600">
                        8 mẫu câu đời thường
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`story2d-play-ep-${ep.id}`}
                    onClick={() => onSelectEpisode(ep.id)}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#CB3D30] px-4 py-2 text-sm font-black text-white shadow-sm transition hover:bg-red-800 active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    <span>{isDone ? 'Chơi lại tập này' : 'Vào truyện ngay'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
