import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  MessageCircle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  EP2_FROG_CLUES,
  STORY_2D_EPISODES,
  getStoryEpisodeById,
} from '../data/story2dEpisodes';
import { Story2dAudio } from '../core/Story2dAudio';
import { Story2dEngine } from '../core/Story2dEngine';
import { Story2dCanvasRenderer } from '../renderer/Story2dCanvasRenderer';
import type { Story2dSnapshot, StoryBeatId, StoryEpisodeId } from '../types/story2d.types';
import { Story2dCompletionModal } from './Story2dCompletionModal';
import { Story2dDialoguePanel } from './Story2dDialoguePanel';
import { Story2dShelfView } from './Story2dShelfView';

interface Story2dAdventureGameProps {
  initialEpisodeId?: StoryEpisodeId | null;
  onBack: () => void;
}

declare global {
  interface Window {
    __KTN_STORY2D_HOOKS__?: {
      selectEpisode: (id: StoryEpisodeId) => void;
      openShelf: () => void;
      getState: () => Story2dSnapshot;
      advanceTime: (ms: number) => Story2dSnapshot;
      teleportTo: (x: number, y?: number) => Story2dSnapshot;
      jumpToBeat: (beat: StoryBeatId) => Story2dSnapshot;
      setBasketLocation: (loc: 'roof' | 'table') => void;
      triggerInteract: () => Story2dSnapshot;
      chooseOption: (optionId: string) => Story2dSnapshot;
      submitCoin: (amount: number) => Story2dSnapshot;
      pickPear: (choice: 'big' | 'small') => Story2dSnapshot;
      retryPear: () => Story2dSnapshot;
      triggerCalmObserve: () => Story2dSnapshot;
      triggerSmash: () => Story2dSnapshot;
      setInput: (input: { left?: boolean; right?: boolean; jumpHeld?: boolean }) => void;
    };
  }
}

export const Story2dAdventureGame: React.FC<Story2dAdventureGameProps> = ({
  initialEpisodeId = null,
  onBack,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Story2dCanvasRenderer | null>(null);
  const engineRef = useRef<Story2dEngine | null>(null);

  if (!engineRef.current) {
    engineRef.current = new Story2dEngine({
      initialEpisodeId: initialEpisodeId ?? 'ep1_baozi',
      startOnShelf: !initialEpisodeId,
    });
  }
  if (!rendererRef.current) {
    rendererRef.current = new Story2dCanvasRenderer();
  }

  const [snapshot, setSnapshot] = useState<Story2dSnapshot>(() => engineRef.current!.getSnapshot());
  const [muted, setMuted] = useState<boolean>(() => Story2dAudio.isMuted());
  const [notebookOpen, setNotebookOpen] = useState(false);

  const activeEpisode = getStoryEpisodeById(snapshot.episodeId);
  const epIdx = STORY_2D_EPISODES.findIndex((e) => e.id === activeEpisode.id);
  const nextEpisode = epIdx >= 0 && epIdx < STORY_2D_EPISODES.length - 1 ? STORY_2D_EPISODES[epIdx + 1] : null;

  useEffect(() => {
    const engine = engineRef.current!;
    const renderer = rendererRef.current!;
    engine.setOnSnapshot((snap) => setSnapshot(snap));
    renderer.preloadBackgrounds(STORY_2D_EPISODES.map((ep) => ep.bgImageUrl));

    window.__KTN_STORY2D_HOOKS__ = {
      selectEpisode: (id) => engine.loadEpisode(id, { openPlaying: true }),
      openShelf: () => engine.openShelf(),
      getState: () => engine.getSnapshot(),
      advanceTime: (ms) => {
        engine.advanceTime(ms);
        return engine.getSnapshot();
      },
      teleportTo: (x, y) => {
        engine.teleportTo(x, y);
        return engine.getSnapshot();
      },
      jumpToBeat: (beat) => {
        engine.jumpToBeat(beat);
        return engine.getSnapshot();
      },
      setBasketLocation: (loc) => engine.setBasketLocation(loc),
      triggerInteract: () => {
        engine.triggerInteract();
        return engine.getSnapshot();
      },
      chooseOption: (optionId) => {
        engine.chooseDialogueOption(optionId);
        return engine.getSnapshot();
      },
      submitCoin: (amount) => {
        engine.submitCoinChoice(amount);
        return engine.getSnapshot();
      },
      pickPear: (choice) => {
        engine.pickPearShare(choice);
        return engine.getSnapshot();
      },
      retryPear: () => {
        engine.retryPearShare();
        return engine.getSnapshot();
      },
      triggerCalmObserve: () => {
        engine.triggerCalmObserve();
        return engine.getSnapshot();
      },
      triggerSmash: () => {
        engine.triggerVatSmash();
        return engine.getSnapshot();
      },
      setInput: (input) => engine.setInput(input),
    };

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      engine.tickFrame(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (w > 0 && h > 0) {
          const targetW = Math.round(w * dpr);
          const targetH = Math.round(h * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderer.render(ctx, w, h, engine.getRenderState());
          }
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      Story2dAudio.stopSpeech();
      engine.setOnSnapshot(undefined);
      delete window.__KTN_STORY2D_HOOKS__;
    };
  }, []);

  // Keyboard controls
  useEffect(() => {
    const engine = engineRef.current!;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        engine.setInput({ left: true });
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        engine.setInput({ right: true });
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') {
        e.preventDefault();
        engine.pressJump();
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
        engine.triggerInteract();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        engine.setInput({ left: false });
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        engine.setInput({ right: false });
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') {
        engine.releaseJump();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  if (snapshot.view === 'shelf') {
    return (
      <Story2dShelfView
        completedEpisodes={snapshot.completedEpisodes}
        onSelectEpisode={(id) => engineRef.current!.loadEpisode(id, { openPlaying: true })}
        onExit={() => {
          Story2dAudio.stopSpeech();
          onBack();
        }}
      />
    );
  }

  return (
    <div
      data-testid="story2d-stage"
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#FDFBF7] select-none"
    >
      {/* Interactive 2D Storybook Scene */}
      <canvas
        ref={canvasRef}
        data-testid="story2d-canvas"
        className="h-full w-full touch-none"
      />

      {/* Top HUD Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-2.5 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-900/20 bg-[#FDFBF7]/95 px-3 py-2 shadow-md backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              data-testid="story2d-open-shelf-btn"
              onClick={() => engineRef.current!.openShelf()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 active:scale-95"
              aria-label="Về tủ 4 tập truyện"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate font-display text-xs font-black text-stone-900 sm:text-sm">
                Tập {activeEpisode.episodeNumber}: {activeEpisode.titleVi}
              </p>
              <div className="mt-0.5 flex items-center gap-1">
                {activeEpisode.beats.map((b) => {
                  const active = b.id === snapshot.beatIndex;
                  const done = b.id < snapshot.beatIndex;
                  return (
                    <span
                      key={b.id}
                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                        active
                          ? 'bg-[#CB3D30] text-white'
                          : done
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-200/80 text-stone-600'
                      }`}
                    >
                      {b.shortLabelVi.split(' · ')[0]}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeEpisode.id === 'ep2_tadpoles' && (
              <span
                data-testid="story2d-clue-pill"
                className="rounded-xl border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-black text-teal-900"
              >
                Sổ Manh Mối: {snapshot.cluesUnlocked.length}/4
              </span>
            )}
            {activeEpisode.id === 'ep3_kongrong' && (
              <span
                data-testid="story2d-pear-pill"
                className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-900"
              >
                🍐 {snapshot.pearsCollected}/4 quả
              </span>
            )}
            {activeEpisode.id === 'ep4_simaguang' &&
              snapshot.beatIndex === 2 &&
              !snapshot.vatSmashed && (
                <button
                  type="button"
                  data-testid="story2d-calm-btn"
                  onClick={() => engineRef.current!.triggerCalmObserve()}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-700 px-2.5 text-[11px] font-black text-white shadow-xs hover:bg-emerald-800 active:scale-95"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Bình tĩnh quan sát</span>
                </button>
              )}

            <button
              type="button"
              data-testid="story2d-notebook-btn"
              onClick={() => setNotebookOpen((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-xs font-black text-amber-950 hover:bg-amber-100 active:scale-95"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sổ Câu Nói</span>
            </button>

            <button
              type="button"
              data-testid="story2d-sound-btn"
              onClick={() => setMuted(Story2dAudio.toggleMute())}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                muted
                  ? 'border-stone-300 bg-stone-100 text-stone-400'
                  : 'border-red-800/20 bg-[#CB3D30] text-white'
              }`}
              aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Current Objective Strip */}
        <div className="mx-auto max-w-2xl rounded-full border border-amber-300/80 bg-[#FDFBF7]/95 px-3.5 py-1 text-center text-xs font-bold text-stone-800 shadow-xs">
          {snapshot.objectiveVi}
        </div>

        {/* Gentle Toast */}
        {snapshot.toastVi && (
          <div
            data-testid="story2d-toast"
            className="mx-auto max-w-md rounded-2xl border border-amber-400 bg-amber-50/95 px-3.5 py-1.5 text-center text-xs font-black text-amber-950 shadow-md"
          >
            {snapshot.toastVi}
          </div>
        )}

        {/* Single Floating Hanzi Highlight Card when revealed */}
        {snapshot.hanziReveal && !snapshot.activeDialogue && (
          <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-2.5 rounded-2xl border-2 border-amber-400 bg-white/95 px-3 py-2 shadow-lg">
            <div className="flex h-10 min-w-[54px] shrink-0 items-center justify-center rounded-xl bg-[#CB3D30] px-2 text-sm font-black whitespace-nowrap text-amber-100">
              {snapshot.hanziReveal.char}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-black text-red-900">
                {snapshot.hanziReveal.char} ({snapshot.hanziReveal.pinyin}) — {snapshot.hanziReveal.meaningVi}
              </p>
              <p className="text-[11px] text-stone-600">{snapshot.hanziReveal.storyNoteVi}</p>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current!.dismissHanziReveal()}
              className="rounded-lg p-1 text-stone-400 hover:text-stone-700"
              aria-label="Đóng thẻ chữ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Phrasebook / Clue Notebook Drawer */}
      {notebookOpen && (
        <div
          data-testid="story2d-notebook-drawer"
          className="pointer-events-auto absolute top-24 right-3 z-30 w-[calc(100%-24px)] max-w-sm rounded-3xl border-2 border-amber-400 bg-[#FDFBF7] p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-black text-stone-900">
              {activeEpisode.id === 'ep2_tadpoles'
                ? 'Sổ Manh Mối & 8 Câu Nói'
                : '8 Câu Nói Đời Thường Trong Tập'}
            </h3>
            <button
              type="button"
              onClick={() => setNotebookOpen(false)}
              className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {activeEpisode.id === 'ep2_tadpoles' && (
            <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-teal-200 bg-teal-50/70 p-2">
              {EP2_FROG_CLUES.map((clue) => {
                const unlocked = snapshot.cluesUnlocked.includes(clue.id);
                return (
                  <div
                    key={clue.id}
                    className={`rounded-xl border px-2 py-1.5 text-xs ${
                      unlocked
                        ? 'border-teal-400 bg-white font-black text-teal-950'
                        : 'border-dashed border-stone-300 bg-stone-100/70 text-stone-400'
                    }`}
                  >
                    <p>{unlocked ? `${clue.hanzi} (${clue.radicalChar})` : '???'}</p>
                    <p className="text-[10px] font-semibold">{unlocked ? clue.vi : 'Chưa mở khóa'}</p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-2.5 max-h-60 space-y-1.5 overflow-y-auto pr-1">
            {activeEpisode.phrases.map((ph) => (
              <button
                key={ph.id}
                type="button"
                onClick={() => Story2dAudio.speakLine(ph.hanzi, true)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-left hover:border-amber-400"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-amber-800">{ph.pinyin}</p>
                  <p className="text-xs font-black text-stone-900">{ph.hanzi}</p>
                  <p className="text-[11px] text-stone-600">{ph.vi}</p>
                </div>
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#CB3D30]" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Dialogue Overlay (Hides touch bar cleanly when open) */}
      {snapshot.activeDialogue && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 px-3 sm:bottom-5">
          <Story2dDialoguePanel
            dialogue={snapshot.activeDialogue}
            funnyReaction={snapshot.funnyReaction}
            pearChoiceStage={snapshot.pearChoiceStage}
            smashAimPos={snapshot.smashAimPos}
            onChooseOption={(optId) => engineRef.current!.chooseDialogueOption(optId)}
            onSubmitCoin={(amt) => engineRef.current!.submitCoinChoice(amt)}
            onPickPear={(choice) => engineRef.current!.pickPearShare(choice)}
            onRetryPear={() => engineRef.current!.retryPearShare()}
            onTriggerSmash={() => engineRef.current!.triggerVatSmash()}
            onContinue={() => engineRef.current!.continueDialogue()}
          />
        </div>
      )}

      {/* Bottom Touch Controls (Exploration mode only — zero overlap!) */}
      {!snapshot.activeDialogue && snapshot.view === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-end justify-between gap-2 px-3 sm:bottom-5 sm:px-6">
          {/* Left / Right D-pad */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              data-testid="story2d-btn-left"
              onPointerDown={() => engineRef.current!.setInput({ left: true })}
              onPointerUp={() => engineRef.current!.setInput({ left: false })}
              onPointerLeave={() => engineRef.current!.setInput({ left: false })}
              onPointerCancel={() => engineRef.current!.setInput({ left: false })}
              aria-label="Đi sang trái"
              className="flex h-14 w-14 touch-none items-center justify-center rounded-2xl border-2 border-white/80 bg-stone-900/70 text-white shadow-lg backdrop-blur-xs active:scale-95 active:bg-[#CB3D30]"
            >
              <ChevronLeft className="h-7 w-7" />
            </button>
            <button
              type="button"
              data-testid="story2d-btn-right"
              onPointerDown={() => engineRef.current!.setInput({ right: true })}
              onPointerUp={() => engineRef.current!.setInput({ right: false })}
              onPointerLeave={() => engineRef.current!.setInput({ right: false })}
              onPointerCancel={() => engineRef.current!.setInput({ right: false })}
              aria-label="Đi sang phải"
              className="flex h-14 w-14 touch-none items-center justify-center rounded-2xl border-2 border-white/80 bg-stone-900/70 text-white shadow-lg backdrop-blur-xs active:scale-95 active:bg-[#CB3D30]"
            >
              <ChevronRight className="h-7 w-7" />
            </button>
          </div>

          {/* Interact + Jump */}
          <div className="pointer-events-auto flex items-center gap-2">
            {snapshot.nearbyPrompt && (
              <button
                type="button"
                data-testid="story2d-btn-interact"
                onClick={() => engineRef.current!.triggerInteract()}
                className="inline-flex h-14 items-center gap-1.5 rounded-2xl border-2 border-amber-200 bg-[#D97706] px-4 text-xs font-black text-white shadow-lg hover:bg-amber-700 active:scale-95 sm:text-sm"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>{snapshot.nearbyPrompt.actionLabelVi}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="story2d-btn-jump"
              onPointerDown={() => engineRef.current!.pressJump()}
              onPointerUp={() => engineRef.current!.releaseJump()}
              onPointerCancel={() => engineRef.current!.releaseJump()}
              aria-label="Nhảy lên"
              className="inline-flex h-14 min-w-[68px] touch-none items-center justify-center gap-1 rounded-2xl border-2 border-white/80 bg-[#CB3D30] px-3.5 text-xs font-black text-white shadow-lg active:scale-95 sm:text-sm"
            >
              <ArrowUp className="h-5 w-5" />
              <span>Nhảy</span>
            </button>
          </div>
        </div>
      )}

      {/* Episode Completion Summary Modal */}
      {snapshot.view === 'completed' && (
        <Story2dCompletionModal
          episode={activeEpisode}
          hasNextEpisode={Boolean(nextEpisode)}
          onNextEpisode={() => {
            if (nextEpisode) {
              engineRef.current!.loadEpisode(nextEpisode.id, { openPlaying: true });
            }
          }}
          onReplay={() => engineRef.current!.loadEpisode(activeEpisode.id, { openPlaying: true })}
          onBackToShelf={() => engineRef.current!.openShelf()}
        />
      )}
    </div>
  );
};

export default Story2dAdventureGame;
