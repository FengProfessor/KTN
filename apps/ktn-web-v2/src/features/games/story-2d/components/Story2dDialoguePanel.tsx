import React from 'react';
import { Coins, Hammer, Sparkles, Volume2 } from 'lucide-react';
import type { DialogueNode, FunnyReactionState } from '../types/story2d.types';
import { Story2dAudio } from '../core/Story2dAudio';

interface Story2dDialoguePanelProps {
  dialogue: DialogueNode;
  funnyReaction: FunnyReactionState | null;
  pearChoiceStage: 'idle' | 'picking' | 'empathy_prompt' | 'shared';
  smashAimPos: number;
  onChooseOption: (optionId: string) => void;
  onSubmitCoin: (amount: number) => void;
  onPickPear: (choice: 'big' | 'small') => void;
  onRetryPear: () => void;
  onTriggerSmash: () => void;
  onContinue: () => void;
}

export const Story2dDialoguePanel: React.FC<Story2dDialoguePanelProps> = ({
  dialogue,
  funnyReaction,
  pearChoiceStage,
  smashAimPos,
  onChooseOption,
  onSubmitCoin,
  onPickPear,
  onRetryPear,
  onTriggerSmash,
  onContinue,
}) => {
  return (
    <div
      data-testid="story2d-dialogue-panel"
      className="pointer-events-auto mx-auto w-full max-w-xl rounded-3xl border-2 border-amber-700/35 bg-[#FDFBF7]/95 p-3.5 text-[#1F2937] shadow-2xl backdrop-blur-md sm:p-4"
    >
      {/* Speaker Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[#CB3D30] px-2.5 py-0.5 text-[11px] font-black text-white">
              {dialogue.speakerName}
            </span>
            <span className="text-[11px] font-bold text-amber-900">{dialogue.speakerRole}</span>
          </div>
        </div>
        <button
          type="button"
          data-testid="story2d-speak-npc-btn"
          onClick={() => Story2dAudio.speakLine(dialogue.hanzi, true)}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-900 hover:bg-amber-100 active:scale-95"
        >
          <Volume2 className="h-3.5 w-3.5" />
          <span>Nghe lại</span>
        </button>
      </div>

      {/* Pinyin above Hanzi + Vietnamese subtitle */}
      <div className="mt-2 rounded-2xl border border-amber-200 bg-white px-3.5 py-2.5">
        <p className="text-xs font-bold tracking-wide text-amber-800 sm:text-sm">
          {dialogue.pinyin}
        </p>
        <p className="mt-0.5 text-lg leading-snug font-black text-stone-900 sm:text-xl">
          {dialogue.hanzi}
        </p>
        <p className="mt-1 text-xs leading-snug font-semibold text-stone-600 sm:text-sm">
          {dialogue.vi}
        </p>
      </div>

      {/* Highlight Hanzi Celebration (1 minimal sparkle per episode) */}
      {dialogue.hanziHighlight && (
        <div
          data-testid="story2d-hanzi-highlight-box"
          className="mt-2 flex items-center gap-3 rounded-2xl border border-amber-400 bg-gradient-to-r from-amber-50 to-orange-50 px-3 py-2"
        >
          <div className="flex h-11 min-w-[58px] shrink-0 items-center justify-center rounded-xl bg-[#CB3D30] px-2 text-sm font-black whitespace-nowrap text-amber-100 shadow-xs">
            {dialogue.hanziHighlight.char}
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-black text-red-900">
              Điểm nhấn chữ Hán: {dialogue.hanziHighlight.char} ({dialogue.hanziHighlight.pinyin}) — {dialogue.hanziHighlight.meaningVi}
            </p>
            <p className="text-[11px] font-medium text-stone-700">
              {dialogue.hanziHighlight.storyNoteVi}
            </p>
          </div>
        </div>
      )}

      {/* Funny Non-Punishing Reaction Banner */}
      {funnyReaction && (
        <div
          data-testid="story2d-funny-reaction"
          className="mt-2 rounded-2xl border border-amber-400 bg-amber-50 px-3 py-2 text-xs text-amber-950"
        >
          <p className="font-black">{funnyReaction.speaker}:</p>
          <p className="font-bold text-amber-900">
            {funnyReaction.hanzi}{' '}
            <span className="font-normal text-stone-600">({funnyReaction.pinyin})</span>
          </p>
          <p className="mt-0.5 font-medium text-stone-700">{funnyReaction.vi}</p>
        </div>
      )}

      {/* Dialogue Options */}
      {dialogue.options && dialogue.options.length > 0 && (
        <div className="mt-2.5 flex flex-col gap-2">
          {dialogue.options.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`story2d-opt-${opt.id}`}
              onClick={() => onChooseOption(opt.id)}
              className="flex min-h-[50px] w-full items-center justify-between gap-2 rounded-2xl border-2 border-stone-200 bg-white px-3 py-2 text-left transition hover:border-[#CB3D30] hover:bg-red-50/50 active:scale-[0.99]"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-amber-800">{opt.pinyin}</p>
                <p className="text-sm font-black text-stone-900 sm:text-base">{opt.hanzi}</p>
                <p className="text-xs font-medium text-stone-600">{opt.vi}</p>
              </div>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-sm font-black text-amber-900">
                {opt.emoji ?? idx + 1}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Ep1 Coin Challenge */}
      {dialogue.coinChallenge && (
        <div className="mt-2.5 space-y-2">
          <p className="text-xs font-black text-amber-900">
            Chạm đúng đồng xu 5 đồng để trả Bác Vương nhé:
          </p>
          <div className="grid grid-cols-3 gap-2">
            {dialogue.coinChallenge.choices.map((amt) => (
              <button
                key={amt}
                type="button"
                data-testid={`story2d-coin-${amt}`}
                onClick={() => onSubmitCoin(amt)}
                className="flex min-h-[50px] flex-col items-center justify-center rounded-2xl border-2 border-amber-400 bg-amber-50 px-2 py-2 font-black text-amber-950 transition hover:bg-amber-100 active:scale-95"
              >
                <span className="inline-flex items-center gap-1 text-base">
                  <Coins className="h-4 w-4 text-amber-600" />
                  {amt} 块
                </span>
                <span className="text-[11px] font-bold text-stone-600">{amt} đồng</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Ep3 Pear Sharing Platter */}
      {dialogue.pearSharingChallenge && (
        <div className="mt-2.5 space-y-2">
          {pearChoiceStage === 'empathy_prompt' ? (
            <button
              type="button"
              data-testid="story2d-retry-pear-btn"
              onClick={onRetryPear}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#D97706] px-4 py-2 text-sm font-black text-white shadow-sm hover:bg-amber-700 active:scale-95"
            >
              <Sparkles className="h-4 w-4" />
              <span>Đổi lại phần lê cho cả nhà vui cùng nhé</span>
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="story2d-pear-big"
                onClick={() => onPickPear('big')}
                className="flex min-h-[76px] flex-col items-center justify-center rounded-2xl border-2 border-amber-300 bg-white p-2.5 text-center transition hover:border-amber-500 hover:bg-amber-50 active:scale-95"
              >
                <span className="text-2xl">🍐</span>
                <span className="mt-1 text-xs font-black text-stone-900">Tự ăn quả TO NHẤT</span>
                <span className="text-[11px] font-bold text-amber-800">这个很大</span>
              </button>

              <button
                type="button"
                data-testid="story2d-pear-small"
                onClick={() => onPickPear('small')}
                className="flex min-h-[76px] flex-col items-center justify-center rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-2.5 text-center transition hover:bg-emerald-100 active:scale-95"
              >
                <span className="text-xl">🍐</span>
                <span className="mt-1 text-xs font-black text-emerald-950">
                  Ăn quả NHỎ, nhường quả to
                </span>
                <span className="text-[11px] font-bold text-emerald-800">
                  我吃小的 · 大的给爷爷和哥哥
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ep4 Vat Smash Aim Bar */}
      {dialogue.smashChallenge && (
        <div className="mt-2.5 space-y-2.5">
          <div className="relative h-5 w-full overflow-hidden rounded-full border border-stone-300 bg-stone-200">
            <div className="absolute inset-y-0 left-[35%] w-[30%] bg-emerald-400/70" />
            <div
              className="absolute top-0 bottom-0 w-3 -translate-x-1/2 rounded-full bg-[#CB3D30] shadow-sm"
              style={{ left: `${Math.round(smashAimPos * 100)}%` }}
            />
          </div>
          <button
            type="button"
            data-testid="story2d-smash-vat-btn"
            onClick={onTriggerSmash}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#CB3D30] px-4 py-2 text-sm font-black text-white shadow-md hover:bg-red-800 active:scale-95"
          >
            <Hammer className="h-4 w-4" />
            <span>Ném đá lớn đập vỡ chum ngay!</span>
          </button>
        </div>
      )}

      {/* Continue Button for Linear Nodes */}
      {!dialogue.options &&
        !dialogue.coinChallenge &&
        !dialogue.pearSharingChallenge &&
        !dialogue.smashChallenge && (
          <button
            type="button"
            data-testid="story2d-dialogue-continue-btn"
            onClick={onContinue}
            className="mt-2.5 inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#CB3D30] px-4 py-2 text-sm font-black text-white shadow-sm hover:bg-red-800 active:scale-95"
          >
            {dialogue.continueLabel ?? 'Đi tiếp câu chuyện'}
          </button>
        )}
    </div>
  );
};
