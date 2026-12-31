import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Headphones,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  SbtInteractiveWorksheet,
  SbtQuestion,
  SbtSection,
} from '../data/hskInteractiveWorksheets';
import type { InlineSbtAudioTrack } from './InlineSbtWorkbookViewer';
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';

interface InteractiveSbtWorksheetProps {
  worksheet: SbtInteractiveWorksheet;
  audioTracks: InlineSbtAudioTrack[];
  isSubmitting: boolean;
  isMockExam?: boolean;
  userEmail?: string | null;
  onSwitchToPdfMode?: () => void;
  onAskInForum?: (prefill: { title: string; topicTag?: string }) => void;
  onSubmitWorksheetResult: (summaryText: string, structuredAnswers?: Record<string, unknown>) => Promise<void> | void;
}

function isMockExamWorksheet(
  worksheet: Pick<SbtInteractiveWorksheet, 'key' | 'titleVi' | 'titleZh'>,
  isMockExamProp?: boolean
): boolean {
  if (isMockExamProp) return true;
  if (worksheet.key?.startsWith('mock:')) return true;
  const title = `${worksheet.titleVi || ''} ${worksheet.titleZh || ''}`.toLowerCase();
  return title.includes('mock') || title.includes('đề thi thử') || title.includes('模拟');
}

function normalizeDraftEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

function getBaseDraftKey(courseId: string, lessonNum: number, isMock: boolean): string {
  return isMock
    ? `ktn_mock_ws_v1_${courseId}`
    : `ktn_sbt_ws_v1_${courseId}_L${lessonNum}`;
}

function getDraftKey(
  courseId: string,
  lessonNum: number,
  options?: { isMock?: boolean; email?: string | null }
): string {
  const baseKey = getBaseDraftKey(courseId, lessonNum, Boolean(options?.isMock));
  const cleanEmail = normalizeDraftEmail(options?.email);
  return cleanEmail ? `${baseKey}:${cleanEmail}` : baseKey;
}

function readDraftAnswers(baseDraftKey: string, email?: string | null): Record<string, string> {
  try {
    const cleanEmail = normalizeDraftEmail(email);
    const scopedKey = cleanEmail ? `${baseDraftKey}:${cleanEmail}` : baseDraftKey;
    const scopedSaved = localStorage.getItem(scopedKey);
    if (scopedSaved !== null) {
      return scopedSaved ? (JSON.parse(scopedSaved) as Record<string, string>) : {};
    }
    if (scopedKey !== baseDraftKey) {
      const legacySaved = localStorage.getItem(baseDraftKey);
      if (legacySaved !== null) {
        return legacySaved ? (JSON.parse(legacySaved) as Record<string, string>) : {};
      }
    }
    return {};
  } catch {
    return {};
  }
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function isOpenEndedQuestion(q?: SbtQuestion): boolean {
  return Boolean(
    q?.acceptedAnswers?.some((acc) => String(acc || '').trim() === '*')
  );
}

function isAnswerCorrect(q: SbtQuestion, rawVal?: string): boolean {
  const clean = String(rawVal || '').trim();
  if (!clean) return false;
  if (isOpenEndedQuestion(q)) {
    return false;
  }
  return q.acceptedAnswers.some(
    (acc) => String(acc || '').trim().toLowerCase() === clean.toLowerCase()
  );
}

export const InteractiveSbtWorksheet: React.FC<InteractiveSbtWorksheetProps> = ({
  worksheet,
  audioTracks,
  isSubmitting,
  isMockExam,
  userEmail: userEmailProp,
  onSwitchToPdfMode,
  onAskInForum,
  onSubmitWorksheetResult,
}) => {
  const { tr } = useI18n();
  const storeUserEmail = useAuthStore((s) => s.user?.email);
  const activeUserEmail = normalizeDraftEmail(userEmailProp ?? storeUserEmail);
  const isMockMode = isMockExamWorksheet(worksheet, isMockExam);
  const baseDraftKey = getBaseDraftKey(worksheet.courseId, worksheet.lessonNum, isMockMode);
  const draftKey = getDraftKey(worksheet.courseId, worksheet.lessonNum, {
    isMock: isMockMode,
    email: activeUserEmail,
  });

  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    readDraftAnswers(baseDraftKey, activeUserEmail)
  );
  const hydratedDraftKeyRef = useRef(draftKey);
  const [showVietsub, setShowVietsub] = useState<boolean>(true);
  const [isChecked, setIsChecked] = useState<boolean>(false);
  const [openHints, setOpenHints] = useState<Record<string, boolean>>({});
  const [openTranscripts, setOpenTranscripts] = useState<Record<string, boolean>>({});

  // Audio player state
  const sbtAudioTracks = useMemo(() => {
    const sbtOnly = (audioTracks || []).filter(
      (t) => String(t.category || '').toLowerCase() === 'mp3_sbt'
    );
    return sbtOnly.length > 0 ? sbtOnly : audioTracks || [];
  }, [audioTracks]);

  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(() => {
    const firstMatch = worksheet.sections.find((s) => s.audioTrackMatch)?.audioTrackMatch;
    if (!firstMatch) return 0;
    const idx = sbtAudioTracks.findIndex((t) =>
      `${t.name || ''} ${t.filename || ''} ${t.id || ''}`
        .toLowerCase()
        .includes(firstMatch.toLowerCase())
    );
    return idx >= 0 ? idx : 0;
  });
  const [activeQuestionAudio, setActiveQuestionAudio] = useState<{
    qNum: number | string;
    startSec: number;
    endSec: number;
  } | null>(null);
  const activeQuestionAudioRef = useRef(activeQuestionAudio);
  activeQuestionAudioRef.current = activeQuestionAudio;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<{ startSec: number; autoPlay: boolean } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 0.85>(1);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    if (hydratedDraftKeyRef.current !== draftKey) {
      hydratedDraftKeyRef.current = draftKey;
      setAnswers(readDraftAnswers(baseDraftKey, activeUserEmail));
      setIsChecked(false);
      return;
    }
    try {
      localStorage.setItem(draftKey, JSON.stringify(answers));
    } catch {
      // ignore quota error
    }
  }, [answers, draftKey, baseDraftKey, activeUserEmail]);

  const allQuestions = useMemo(
    () => worksheet.sections.flatMap((s) => s.questions),
    [worksheet.sections]
  );
  const autoGradedQuestions = useMemo(
    () => allQuestions.filter((q) => !isOpenEndedQuestion(q)),
    [allQuestions]
  );
  const openEndedQuestions = useMemo(
    () => allQuestions.filter((q) => isOpenEndedQuestion(q)),
    [allQuestions]
  );
  const totalCount = allQuestions.length;
  const autoTotalCount = autoGradedQuestions.length;
  const openTotalCount = openEndedQuestions.length;
  const answeredCount = useMemo(
    () => allQuestions.filter((q) => String(answers[q.id] || '').trim().length > 0).length,
    [allQuestions, answers]
  );
  const openAnsweredCount = useMemo(
    () =>
      openEndedQuestions.filter((q) => String(answers[q.id] || '').trim().length > 0).length,
    [openEndedQuestions, answers]
  );
  const correctCount = useMemo(
    () => autoGradedQuestions.filter((q) => isAnswerCorrect(q, answers[q.id])).length,
    [autoGradedQuestions, answers]
  );

  const skillAnchors = useMemo(() => {
    const map = new Map<SbtSection['skill'], string>();
    for (const sec of worksheet.sections) {
      if (!map.has(sec.skill)) map.set(sec.skill, sec.id);
    }
    return Array.from(map.entries());
  }, [worksheet.sections]);

  const activeTrack = sbtAudioTracks[selectedTrackIdx] || sbtAudioTracks[0] || null;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, activeTrack?.url]);

  useEffect(() => {
    if (!isPlaying || !activeQuestionAudio?.endSec) return;
    const stopAt = activeQuestionAudio.endSec;
    const id = window.setInterval(() => {
      const el = audioRef.current;
      if (!el) return;
      if ((el.currentTime || 0) >= stopAt) {
        el.pause();
        setIsPlaying(false);
        setActiveQuestionAudio(null);
        activeQuestionAudioRef.current = null;
      }
    }, 40);
    return () => window.clearInterval(id);
  }, [isPlaying, activeQuestionAudio]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeTrack?.url) return;
    setAudioError(null);
    if (el.paused) {
      try {
        el.playbackRate = playbackRate;
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setAudioError(tr('Chưa phát được tệp nghe.', 'Unable to play audio track.'));
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekOffset = (deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const next = Math.max(0, maxDur > 0 ? Math.min(maxDur, el.currentTime + deltaSec) : el.currentTime + deltaSec);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handlePlayQuestionAudio = async (q: SbtQuestion) => {
    if (!q.audioSlice || !sbtAudioTracks.length) return;
    setAudioError(null);
    const keyLower = q.audioSlice.trackMatch.toLowerCase();
    const matchedIdx = sbtAudioTracks.findIndex((t) =>
      `${t.name || ''} ${t.filename || ''} ${t.id || ''}`.toLowerCase().includes(keyLower)
    );
    const nextIdx = matchedIdx >= 0 ? matchedIdx : selectedTrackIdx;
    const sliceInfo = {
      qNum: q.num,
      startSec: q.audioSlice.startSec,
      endSec: q.audioSlice.endSec,
    };
    setActiveQuestionAudio(sliceInfo);

    if (nextIdx !== selectedTrackIdx) {
      pendingSeekRef.current = { startSec: q.audioSlice.startSec, autoPlay: true };
      setSelectedTrackIdx(nextIdx);
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    try {
      el.currentTime = q.audioSlice.startSec;
      setCurrentTime(q.audioSlice.startSec);
      el.playbackRate = playbackRate;
      await el.play();
      setIsPlaying(true);
    } catch {
      // Allow state update even if headless/autoplay restricts play()
      setIsPlaying(false);
    }
  };

  const updateAnswer = (qId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const scrollToSection = (secId: string) => {
    const el = document.getElementById(`sbt-section-${secId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleReset = () => {
    setAnswers({});
    setIsChecked(false);
    setOpenHints({});
    setOpenTranscripts({});
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  const handleSubmitToTeacher = async () => {
    const wrongList = autoGradedQuestions
      .filter((q) => !isAnswerCorrect(q, answers[q.id]))
      .map((q) => `${tr('Câu', 'Q')} ${q.num}`)
      .slice(0, 12);
    const pct = autoTotalCount > 0 ? Math.round((correctCount / autoTotalCount) * 100) : 0;
    const scoreLine =
      autoTotalCount > 0
        ? tr(
            `Đã hoàn thành: ${answeredCount}/${totalCount} câu · Tự chấm: ${correctCount}/${autoTotalCount} câu (${pct}%)${
              openTotalCount > 0 ? ` · Tự luận: ${openAnsweredCount}/${openTotalCount} câu` : ''
            }.`,
            `Completed: ${answeredCount}/${totalCount} · Auto-graded: ${correctCount}/${autoTotalCount} (${pct}%)${
              openTotalCount > 0 ? ` · Open-ended: ${openAnsweredCount}/${openTotalCount}` : ''
            }.`
          )
        : tr(
            `Đã hoàn thành: ${answeredCount}/${totalCount} câu tự luận (GV chấm).`,
            `Completed: ${answeredCount}/${totalCount} open-ended items (Teacher review).`
          );
    const summaryLines = [
      tr(`[Bài tập tương tác ${worksheet.titleVi}]`, `[Interactive Worksheet · ${worksheet.titleVi}]`),
      scoreLine,
      wrongList.length > 0
        ? tr(`Câu cần chú ý / xem lại: ${wrongList.join(', ')}.`, `Items to review: ${wrongList.join(', ')}.`)
        : tr('Đạt trọn vẹn tất cả câu tự chấm!', 'All auto-graded items correct!'),
    ];
    const cleanAnswers: Record<string, string> = {};
    for (const [k, v] of Object.entries(answers)) {
      const trimmed = String(v || '').trim();
      if (trimmed) cleanAnswers[k] = trimmed;
    }
    const score10 =
      autoTotalCount > 0 ? Number(((correctCount / autoTotalCount) * 10).toFixed(1)) : null;
    await onSubmitWorksheetResult(summaryLines.join('\n'), {
      bundleKey: `${worksheet.courseId}:${worksheet.lessonNum}`,
      titleVi: worksheet.titleVi,
      mode: 'card_worksheet',
      totalQuestions: totalCount,
      answeredCount,
      autoTotalCount,
      autoCorrectCount: correctCount,
      score10,
      openTotalCount,
      openAnsweredCount,
      answers: cleanAnswers,
    });
  };

  return (
    <div data-testid="interactive-sbt-workspace" className="mt-3 space-y-3">
      {/* Sticky Top Control Bar + Inline Audio Player */}
      <div
        data-testid="interactive-sbt-header"
        className="sticky top-14 z-20 space-y-2 rounded-2xl border border-stone-200 bg-white/95 p-2.5 shadow-sm backdrop-blur-xs sm:p-3"
      >
        {/* Top Meta & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {skillAnchors.map(([skill, secId]) => {
              const Icon =
                skill === 'listening' ? Headphones : skill === 'writing' ? PenLine : BookOpen;
              const label =
                skill === 'listening'
                  ? tr('Nghe', 'Listening')
                  : skill === 'writing'
                  ? tr('Viết', 'Writing')
                  : tr('Đọc', 'Reading');
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => scrollToSection(secId)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-800 hover:border-red-300 hover:bg-red-50 hover:text-red-900"
                >
                  <Icon className="h-3.5 w-3.5 text-red-800" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-bold tabular-nums text-stone-700">
              {answeredCount}/{totalCount} {tr('câu', 'items')}
            </span>
            {totalCount > answeredCount && (
              <button
                type="button"
                data-testid="worksheet-jump-unanswered-btn"
                onClick={() => {
                  const nextUnanswered = allQuestions.find(
                    (item) => !String(answers[item.id] || '').trim()
                  );
                  if (!nextUnanswered) return;
                  const el = document.querySelector(
                    `[data-testid="sbt-question-${nextUnanswered.num}"], [data-testid="sbt-input-q-${nextUnanswered.num}"]`
                  ) as HTMLElement | null;
                  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
              >
                <span>
                  {tr(`Chưa làm (${totalCount - answeredCount})`, `Unanswered (${totalCount - answeredCount})`)}
                </span>
              </button>
            )}
            {isChecked && autoTotalCount > 0 && (
              <span
                data-testid="worksheet-score-badge"
                className={`rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums ${
                  correctCount >= Math.ceil(autoTotalCount * 0.7)
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-amber-100 text-amber-950'
                }`}
              >
                {tr(`Đúng ${correctCount}/${autoTotalCount}`, `Score ${correctCount}/${autoTotalCount}`)}
                {openTotalCount > 0
                  ? tr(` · ${openAnsweredCount}/${openTotalCount} tự luận`, ` · ${openAnsweredCount}/${openTotalCount} open`)
                  : ''}
              </span>
            )}
            <button
              type="button"
              data-testid="worksheet-vietsub-toggle"
              aria-pressed={showVietsub}
              onClick={() => setShowVietsub((v) => !v)}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                showVietsub
                  ? 'border-red-800 bg-red-800 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {showVietsub ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>{tr('Bản dịch', 'Translations')}</span>
            </button>
            {onSwitchToPdfMode && (
              <button
                type="button"
                data-testid="switch-to-pdf-btn"
                onClick={onSwitchToPdfMode}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
              >
                <FileText className="h-3 w-3 text-red-800" />
                <span>{tr('Sách in gốc', 'Original Book')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sticky Audio Player */}
        {sbtAudioTracks.length > 0 && (
          <div
            data-testid="interactive-sbt-audio-bar"
            className="rounded-xl border border-amber-200 bg-amber-50/50 p-2"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
              <div className="flex items-center justify-between gap-2 sm:justify-start">
                <button
                  type="button"
                  data-testid="interactive-audio-play-btn"
                  onClick={handleTogglePlay}
                  disabled={!activeTrack?.url}
                  aria-label={isPlaying ? tr('Tạm dừng', 'Pause') : tr('Phát bài nghe', 'Play audio')}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-800 text-white shadow-xs transition-colors hover:bg-red-900 disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSeekOffset(-5)}
                    className="inline-flex min-h-[34px] items-center gap-0.5 rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>5s</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeekOffset(5)}
                    className="inline-flex min-h-[34px] items-center gap-0.5 rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <span>+5s</span>
                    <RotateCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaybackRate((r) => (r === 1 ? 0.85 : 1))}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-bold tabular-nums text-stone-800 hover:bg-stone-100"
                  >
                    {playbackRate === 0.85 ? '0.85x' : '1x'}
                  </button>
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-stone-800">
                  <span className="truncate">
                    {activeQuestionAudio
                      ? tr(
                          `Đang phát Câu ${activeQuestionAudio.qNum} (${formatClock(activeQuestionAudio.startSec)}–${formatClock(activeQuestionAudio.endSec)})`,
                          `Playing Q${activeQuestionAudio.qNum} (${formatClock(activeQuestionAudio.startSec)}–${formatClock(activeQuestionAudio.endSec)})`
                        )
                      : activeTrack?.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-stone-600">
                    {formatClock(currentTime)} / {formatClock(duration)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? Math.floor(duration) : 100}
                  value={Math.min(Math.floor(currentTime), duration > 0 ? Math.floor(duration) : 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setActiveQuestionAudio(null);
                    if (audioRef.current) audioRef.current.currentTime = v;
                    setCurrentTime(v);
                  }}
                  aria-label={tr('Thanh tua âm thanh', 'Audio seek bar')}
                  className="mt-1 h-1.5 w-full cursor-pointer accent-red-800"
                />
              </div>
            </div>

            {audioError && (
              <p className="mt-1 text-[11px] font-semibold text-red-800">{audioError}</p>
            )}

            <audio
              ref={audioRef}
              data-testid="interactive-sbt-audio-element"
              preload="metadata"
              src={activeTrack?.url || undefined}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              }}
              onCanPlay={async (e) => {
                if (pendingSeekRef.current) {
                  const { startSec, autoPlay } = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  e.currentTarget.currentTime = startSec;
                  setCurrentTime(startSec);
                  if (autoPlay) {
                    try {
                      e.currentTarget.playbackRate = playbackRate;
                      await e.currentTarget.play();
                      setIsPlaying(true);
                    } catch {
                      setIsPlaying(false);
                    }
                  }
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime || 0;
                setCurrentTime(t);
                const curSlice = activeQuestionAudioRef.current;
                if (curSlice && t >= curSlice.endSec) {
                  e.currentTarget.pause();
                  setIsPlaying(false);
                  setActiveQuestionAudio(null);
                  activeQuestionAudioRef.current = null;
                }
              }}
              onEnded={() => {
                setIsPlaying(false);
                setActiveQuestionAudio(null);
              }}
              onPause={() => setIsPlaying(false)}
              onPlay={() => setIsPlaying(true)}
              className="hidden"
            />
          </div>
        )}
      </div>

      {/* Continuous Scrolling Sections */}
      <div className="space-y-4">
        {worksheet.sections.map((section) => {
          const isPhotoBank = Boolean(section.sharedBank?.some((b) => b.imageUrl));
          return (
            <section
              key={section.id}
              id={`sbt-section-${section.id}`}
              data-testid={`sbt-section-${section.id}`}
              className="scroll-mt-32 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4"
            >
              {/* Section Header + Inline Vietnamese Guide */}
              <div className="border-b border-stone-100 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-red-800 px-2 py-0.5 text-[10.5px] font-bold text-white">
                    {section.badge}
                  </span>
                  <h4 className="font-display text-sm font-bold text-stone-900 sm:text-base">
                    {section.titleVi}
                  </h4>
                </div>
                <p className="mt-0.5 text-xs text-stone-500">{section.titleZh}</p>

                {section.guideVi?.trim() && (
                  <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2 text-xs leading-relaxed text-amber-950">
                    <span className="font-bold">{tr('Hướng dẫn làm bài:', 'Instructions:')} </span>
                    <span>{section.guideVi}</span>
                  </div>
                )}

                {section.example && (
                  <div className="mt-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                    <span className="font-bold text-stone-900">{tr('Ví dụ (例如):', 'Example (例如):')} </span>
                    <span className="font-medium text-stone-900">{section.example.promptZh}</span>
                    {section.example.promptPinyin && (
                      <span className="ml-1.5 text-stone-500">({section.example.promptPinyin})</span>
                    )}
                    {showVietsub && section.example.promptVi && (
                      <span className="block text-[11.5px] text-red-900">
                        {tr('Dịch nghĩa:', 'Meaning:')} {section.example.promptVi}
                      </span>
                    )}
                    <span className="mt-0.5 block font-semibold text-emerald-800">
                      → {section.example.answerLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Shared Bank (4 Images OR Word/Sentence/Radical Pool) */}
              {section.sharedBank && section.sharedBank.length > 0 && (
                <div className="mt-3">
                  {isPhotoBank ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {section.sharedBank.map((opt) => (
                        <div
                          key={opt.key}
                          className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50 p-1.5"
                        >
                          <div className="flex items-center gap-1.5 pb-1">
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-800 text-[11px] font-bold text-white">
                              {opt.key}
                            </span>
                            {showVietsub && opt.vietsub && (
                              <span className="truncate text-[11px] font-medium text-stone-700">
                                {opt.vietsub}
                              </span>
                            )}
                          </div>
                          {opt.imageUrl ? (
                            <img
                              src={opt.imageUrl}
                              alt={tr(`Hình ${opt.key}: ${opt.vietsub || ''}`, `Picture ${opt.key}: ${opt.vietsub || ''}`)}
                              className="mx-auto h-28 w-full rounded-lg bg-white object-contain sm:h-36"
                            />
                          ) : (
                            <div className="flex min-h-[84px] flex-col items-center justify-center rounded-lg border border-dashed border-stone-200 bg-white px-2.5 py-3 text-center text-xs text-stone-700">
                              <span className="font-semibold text-stone-800">
                                {opt.vietsub || opt.labelZh || tr(`Hình ${opt.key}`, `Picture ${opt.key}`)}
                              </span>
                              <span className="mt-1 text-[10.5px] text-stone-500">
                                {tr('Xem tranh gốc ở chế độ Trang sách', 'View original illustration in Book view')}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 sm:grid-cols-2">
                      {section.sharedBank.map((opt) => (
                        <div
                          key={opt.key}
                          className="flex items-start gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-stone-200/70"
                        >
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-800 text-[11px] font-bold text-white">
                            {opt.key}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-1.5">
                              <span className="font-bold text-stone-900">{opt.labelZh}</span>
                              {opt.pinyin && (
                                <span className="text-[11px] text-stone-500">{opt.pinyin}</span>
                              )}
                            </div>
                            {showVietsub && opt.vietsub && (
                              <p className="text-[11px] text-red-900">{opt.vietsub}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Question Cards */}
              <div className="mt-3 space-y-3">
                {section.questions.map((q) => {
                  const userVal = answers[q.id] || '';
                  const isOpenEnded = isOpenEndedQuestion(q);
                  const openAnswered = isOpenEnded && userVal.trim().length > 0;
                  const correct = isChecked && !isOpenEnded && isAnswerCorrect(q, userVal);
                  const wrong = isChecked && !isOpenEnded && !isAnswerCorrect(q, userVal);
                  const hintOpen = Boolean(openHints[q.id]);
                  const transcriptOpen = Boolean(openTranscripts[q.id]) || isChecked;

                  return (
                    <div
                      key={q.id}
                      data-testid={`sbt-question-${q.num}`}
                      className={`rounded-xl border p-3 transition-colors ${
                        correct
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : isChecked && isOpenEnded
                          ? openAnswered
                            ? 'border-sky-300 bg-sky-50/45'
                            : 'border-dashed border-amber-300 bg-amber-50/35'
                          : wrong
                          ? userVal.trim().length > 0
                            ? 'border-red-300 bg-red-50/45'
                            : 'border-amber-300 bg-amber-50/40'
                          : 'border-stone-200 bg-stone-50/45'
                      }`}
                    >
                      {/* Question Header + Action Chips */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex min-h-[26px] items-center rounded-lg bg-stone-900 px-2 py-0.5 text-xs font-extrabold text-white">
                            {tr(`Câu ${q.num}`, `Q${q.num}`)}
                          </span>
                          <span className="text-[11px] font-medium text-stone-500">
                            {tr(`Tr.${q.pageNum}`, `p.${q.pageNum}`)}
                          </span>
                          {q.audioSlice && sbtAudioTracks.length > 0 && (
                            <button
                              type="button"
                              data-testid={`sbt-play-q-${q.num}`}
                              onClick={() => handlePlayQuestionAudio(q)}
                              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                                activeQuestionAudio?.qNum === q.num
                                  ? 'bg-red-800 text-white shadow-xs'
                                  : 'border border-red-200 bg-red-50 text-red-900 hover:bg-red-100'
                              }`}
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>{tr(`Nghe câu ${q.num}`, `Play Q${q.num}`)}</span>
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {q.transcriptZh && (
                            <button
                              type="button"
                              data-testid={`sbt-transcript-toggle-${q.num}`}
                              onClick={() =>
                                setOpenTranscripts((p) => ({ ...p, [q.id]: !p[q.id] }))
                              }
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                            >
                              <HelpCircle className="h-3 w-3 text-red-800" />
                              <span>{tr('Lời thoại & bản dịch', 'Transcript & translation')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`sbt-hint-toggle-${q.num}`}
                            onClick={() => setOpenHints((p) => ({ ...p, [q.id]: !p[q.id] }))}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                          >
                            <Lightbulb className="h-3 w-3 text-amber-700" />
                            <span>{tr('Gợi ý', 'Hint')}</span>
                          </button>
                        </div>
                      </div>

                      {/* Hint Panel */}
                      {hintOpen && (
                        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950">
                          <strong>{tr('Mẹo làm nhanh:', 'Quick tip:')}</strong> {q.hintVi}
                        </div>
                      )}

                      {/* Listening Transcript + Vietsub */}
                      {q.transcriptZh && transcriptOpen && (
                        <div
                          data-testid={`sbt-transcript-body-${q.num}`}
                          className="mt-2 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs"
                        >
                          <p className="font-bold text-stone-900 whitespace-pre-line">{q.transcriptZh}</p>
                          {q.transcriptPinyin &&
                            q.transcriptPinyin.trim().toLowerCase() !==
                              (q.transcriptZh || '').trim().toLowerCase() && (
                              <p className="mt-0.5 text-[11px] text-stone-500 whitespace-pre-line">
                                {q.transcriptPinyin}
                              </p>
                            )}
                          {q.transcriptVi && (
                            <p className="mt-0.5 font-medium text-red-900 whitespace-pre-line">
                              {tr('Dịch nghĩa:', 'Meaning:')} {q.transcriptVi}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Prompt Text Block */}
                      {(q.promptZh || q.blankBeforeZh) && (
                        <div className="mt-2.5 space-y-1">
                          {q.type === 'write_pinyin_hanzi' ? (
                            <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-sm">
                              {q.blankPinyin && (
                                <p className="text-xs text-stone-500">{q.blankPinyin}</p>
                              )}
                              <div className="mt-1 flex flex-wrap items-center gap-1 font-bold text-stone-900">
                                <span>{q.blankBeforeZh}</span>
                                <input
                                  type="text"
                                  data-testid={`sbt-input-q-${q.num}`}
                                  value={userVal}
                                  onChange={(e) => updateAnswer(q.id, e.target.value)}
                                  placeholder={tr('Gõ chữ Hán...', 'Type Hanzi...')}
                                  className="h-10 w-24 rounded-lg border-2 border-red-300 bg-red-50/40 px-2 text-center text-base font-bold text-red-950 focus:border-red-800 focus:bg-white focus:outline-none"
                                />
                                <span>{q.blankAfterZh}</span>
                              </div>
                              {(() => {
                                const hanziRegex = /[\u4e00-\u9fff]/g;
                                const ownChars = Array.from(
                                  new Set(
                                    (q.acceptedAnswers || []).flatMap(
                                      (a) => String(a || '').match(hanziRegex) || []
                                    )
                                  )
                                );
                                if (ownChars.length === 0) return null;
                                const distractors = Array.from(
                                  new Set(
                                    allQuestions
                                      .filter((other) => other.id !== q.id)
                                      .flatMap((other) => [
                                        ...(other.acceptedAnswers || []),
                                        other.promptZh || '',
                                      ])
                                      .flatMap((txt) => String(txt || '').match(hanziRegex) || [])
                                      .filter((ch) => !ownChars.includes(ch))
                                  )
                                ).slice(0, 4);
                                const chipPool = Array.from(new Set([...ownChars, ...distractors])).sort(
                                  (a, b) => a.localeCompare(b)
                                );
                                return (
                                  <div
                                    data-testid={`sbt-hanzi-chips-q-${q.num}`}
                                    className="mt-2 flex flex-wrap items-center gap-1.5"
                                  >
                                    <span className="text-[10.5px] font-semibold text-stone-500">
                                      {tr('Chọn nhanh:', 'Quick tap:')}
                                    </span>
                                    {chipPool.map((ch) => (
                                      <button
                                        key={`${q.id}-chip-${ch}`}
                                        type="button"
                                        onClick={() => updateAnswer(q.id, `${userVal}${ch}`)}
                                        className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2 text-base font-bold text-red-950 transition-colors hover:border-red-400 hover:bg-red-100 active:scale-95"
                                      >
                                        {ch}
                                      </button>
                                    ))}
                                    {userVal.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => updateAnswer(q.id, userVal.slice(0, -1))}
                                        className="inline-flex min-h-[34px] items-center rounded-lg border border-stone-200 bg-stone-50 px-2 text-[11px] font-bold text-stone-600 hover:bg-stone-100"
                                      >
                                        {tr('Xóa 1 chữ', 'Backspace')}
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                              {showVietsub && q.promptVi && (
                                <p className="mt-1 text-xs text-red-900">{q.promptVi}</p>
                              )}
                            </div>
                          ) : q.blankBeforeZh ? (
                            <div className="rounded-lg border border-stone-200 bg-white p-2.5">
                              {q.blankPinyin && (
                                <p className="text-[11px] text-stone-500">{q.blankPinyin}</p>
                              )}
                              <p className="mt-0.5 whitespace-pre-line text-sm font-bold text-stone-900">
                                {q.blankBeforeZh}
                                <span className="mx-1 inline-block min-w-[28px] rounded bg-amber-100 px-1.5 text-center text-red-900">
                                  {userVal || '?'}
                                </span>
                                {q.blankAfterZh}
                              </p>
                              {showVietsub && q.promptVi && (
                                <p className="mt-1 text-xs text-red-900">{q.promptVi}</p>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-lg border border-stone-200 bg-white p-2.5">
                              {q.promptPinyin &&
                                q.promptPinyin.trim().toLowerCase() !==
                                  (q.promptZh || '').trim().toLowerCase() && (
                                  <p className="text-[11px] text-stone-500">{q.promptPinyin}</p>
                                )}
                              <p className="mt-0.5 text-sm font-bold text-stone-900">{q.promptZh}</p>
                              {showVietsub && q.promptVi && (
                                <p className="mt-0.5 text-xs text-red-900">{q.promptVi}</p>
                              )}
                              {q.radicalHint && (
                                <p className="mt-1 text-[11px] font-medium text-stone-600">
                                  {q.radicalHint}
                                </p>
                              )}
                              {q.questionZh && (
                                <div className="mt-2 border-t border-stone-100 pt-1.5">
                                  {q.questionPinyin && (
                                    <p className="text-[11px] text-stone-500">{q.questionPinyin}</p>
                                  )}
                                  <p className="text-xs font-extrabold text-stone-900">
                                    {q.questionZh}
                                  </p>
                                  {showVietsub && q.questionVi && (
                                    <p className="text-xs font-semibold text-red-900">
                                      {q.questionVi}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Answer Input Widgets */}
                      {q.type === 'listen_image_mcq' && q.options && (
                        <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:gap-2.5">
                          {q.options.map((opt) => {
                            const selected = userVal === opt.key;
                            const isOptAnswer = isChecked && q.acceptedAnswers.includes(opt.key);
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                data-testid={`sbt-opt-${q.id}-${opt.key}`}
                                onClick={() => updateAnswer(q.id, opt.key)}
                                aria-pressed={selected}
                                className={`group flex flex-col overflow-hidden rounded-xl border-2 bg-white p-1.5 text-left transition-all ${
                                  isOptAnswer
                                    ? 'border-emerald-600 ring-2 ring-emerald-200'
                                    : selected
                                    ? 'border-red-800 ring-2 ring-red-200'
                                    : 'border-stone-200 hover:border-red-300'
                                }`}
                              >
                                <div className="mb-1 flex items-center justify-between gap-1">
                                  <span
                                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                                      selected
                                        ? 'bg-red-800 text-white'
                                        : 'bg-stone-100 text-stone-800'
                                    }`}
                                  >
                                    {opt.key}
                                  </span>
                                  {selected && <Check className="h-4 w-4 text-red-800" />}
                                </div>
                                {opt.imageUrl ? (
                                  <img
                                    src={opt.imageUrl}
                                    alt={tr(`Đáp án ${opt.key}: ${opt.vietsub || ''}`, `Option ${opt.key}: ${opt.vietsub || ''}`)}
                                    className="h-24 w-full rounded-lg object-contain sm:h-32"
                                  />
                                ) : (
                                  <div className="flex min-h-[72px] flex-col items-center justify-center rounded-lg border border-dashed border-stone-200 bg-stone-50 px-2 py-2.5 text-center text-xs text-stone-700">
                                    <span className="font-semibold text-stone-800">
                                      {opt.vietsub || opt.labelZh || tr(`Tranh ${opt.key}`, `Picture ${opt.key}`)}
                                    </span>
                                    <span className="mt-1 text-[10px] text-stone-500">
                                      {tr('Xem tranh gốc ở chế độ Trang sách', 'View original illustration in Book view')}
                                    </span>
                                  </div>
                                )}
                                {showVietsub && opt.imageUrl && opt.vietsub && (
                                  <span className="mt-1 line-clamp-2 text-[10.5px] leading-tight text-stone-600">
                                    {opt.vietsub}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(q.type === 'listen_mcq' ||
                        q.type === 'read_passage_mcq' ||
                        (q.type === 'read_mcq' &&
                          q.options?.some(
                            (o) =>
                              Boolean(o.labelZh && o.labelZh.trim() !== o.key) ||
                              Boolean(o.pinyin && o.pinyin.trim())
                          ))) &&
                        q.options && (
                        <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                          {q.options.map((opt) => {
                            const selected = userVal === opt.key;
                            const isOptAnswer = isChecked && q.acceptedAnswers.includes(opt.key);
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                data-testid={`sbt-opt-${q.id}-${opt.key}`}
                                onClick={() => updateAnswer(q.id, opt.key)}
                                aria-pressed={selected}
                                className={`flex min-h-[46px] items-start gap-2 rounded-xl border-2 bg-white px-2.5 py-2 text-left transition-colors ${
                                  isOptAnswer
                                    ? 'border-emerald-600 bg-emerald-50/70'
                                    : selected
                                    ? 'border-red-800 bg-red-50/60'
                                    : 'border-stone-200 hover:border-red-300'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                                    selected ? 'bg-red-800 text-white' : 'bg-stone-100 text-stone-800'
                                  }`}
                                >
                                  {opt.key}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-stone-900">{opt.labelZh}</p>
                                  {opt.pinyin && (
                                    <p className="text-[11px] text-stone-500">{opt.pinyin}</p>
                                  )}
                                  {showVietsub && opt.vietsub && (
                                    <p className="text-[11px] font-medium text-red-900">
                                      {opt.vietsub}
                                    </p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(q.type === 'listen_image_match' ||
                        q.type === 'read_image_match' ||
                        q.type === 'read_sentence_match' ||
                        q.type === 'read_fill_blank' ||
                        q.type === 'write_radical_combine' ||
                        (q.type === 'read_mcq' &&
                          !q.options?.some(
                            (o) =>
                              Boolean(o.labelZh && o.labelZh.trim() !== o.key) ||
                              Boolean(o.pinyin && o.pinyin.trim())
                          ))) &&
                        q.options && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            {q.options.map((opt) => {
                              const selected = userVal === opt.key;
                              const isOptAnswer = isChecked && q.acceptedAnswers.includes(opt.key);
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  data-testid={`sbt-opt-${q.id}-${opt.key}`}
                                  onClick={() => updateAnswer(q.id, opt.key)}
                                  aria-pressed={selected}
                                  className={`inline-flex min-h-[40px] items-center justify-center rounded-xl border-2 px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                                    isOptAnswer
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : selected
                                      ? 'border-red-800 bg-red-800 text-white shadow-xs'
                                      : 'border-stone-200 bg-white text-stone-800 hover:border-red-300'
                                  }`}
                                >
                                  {opt.vietsub || opt.key}
                                </button>
                              );
                            })}
                          </div>
                        )}

                      {/* Graded Vietnamese Explanation + Q&A Button */}
                      {isChecked && (
                        <div
                          data-testid={`sbt-feedback-${q.num}`}
                          className={`mt-2.5 rounded-xl border p-2.5 text-xs ${
                            correct
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                              : isOpenEnded
                              ? openAnswered
                                ? 'border-sky-200 bg-sky-50/70 text-sky-950'
                                : 'border-amber-200 bg-amber-50/70 text-amber-950'
                              : 'border-red-200 bg-white text-stone-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 font-extrabold ${
                                correct
                                  ? 'text-emerald-800'
                                  : isOpenEnded
                                  ? openAnswered
                                    ? 'text-sky-800'
                                    : 'text-amber-800'
                                  : userVal.trim().length > 0
                                  ? 'text-red-800'
                                  : 'text-amber-800'
                              }`}
                            >
                              {correct ? (
                                <>
                                  <CheckCircle2 className="h-4 w-4" />
                                  <span>{tr('Chính xác!', 'Correct!')}</span>
                                </>
                              ) : isOpenEnded ? (
                                openAnswered ? (
                                  <>
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>{tr('Đã ghi nhận · Giáo viên sẽ góp ý', 'Recorded · Teacher will review')}</span>
                                  </>
                                ) : (
                                  <>
                                    <HelpCircle className="h-4 w-4" />
                                    <span>{tr('Câu tự luận · Tự viết hoặc chụp vở gửi thầy/cô', 'Open-ended · Write or upload notebook photo')}</span>
                                  </>
                                )
                              ) : (
                                <>
                                  <XCircle className="h-4 w-4" />
                                  <span>{tr(`Đáp án đúng: ${q.acceptedAnswers[0]}`, `Correct answer: ${q.acceptedAnswers[0]}`)}</span>
                                </>
                              )}
                            </span>

                            {onAskInForum && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAskInForum({
                                    title: tr(
                                      `[SBT Câu ${q.num} · Bài ${worksheet.lessonNum}] (Tr.${q.pageNum}): `,
                                      `[Workbook Q${q.num} · Lesson ${worksheet.lessonNum}] (p.${q.pageNum}): `
                                    ),
                                    topicTag: q.audioSlice ? tr('Nghe SBT', 'Workbook Listening') : tr('Đọc · Viết SBT', 'Workbook Reading/Writing'),
                                  })
                                }
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-bold text-stone-700 hover:border-red-300 hover:text-red-900"
                              >
                                <MessageSquare className="h-3 w-3" />
                                <span>{tr(`Hỏi thầy/cô câu ${q.num}`, `Ask teacher Q${q.num}`)}</span>
                              </button>
                            )}
                          </div>
                          <p className="mt-1 leading-relaxed">{q.explanationVi}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Bottom Summary, Check Answer & Submit Bar */}
      <div
        data-testid="worksheet-submit-bar"
        className="rounded-2xl border border-stone-200 bg-stone-50 p-3 sm:p-4"
      >
        {isChecked && (
          <div
            data-testid="worksheet-summary-banner"
            className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950"
          >
            <p className="text-sm font-extrabold">
              {autoTotalCount > 0
                ? tr(
                    `Kết quả tự chấm: ${correctCount}/${autoTotalCount} câu đúng (${Math.round(
                      (correctCount / autoTotalCount) * 100
                    )}%)`,
                    `Auto-graded result: ${correctCount}/${autoTotalCount} correct (${Math.round(
                      (correctCount / autoTotalCount) * 100
                    )}%)`
                  )
                : tr(
                    `Đã làm ${openAnsweredCount}/${openTotalCount} câu tự luận (GV chấm)`,
                    `Answered ${openAnsweredCount}/${openTotalCount} open-ended items (Teacher review)`
                  )}
              {autoTotalCount > 0 && openTotalCount > 0
                ? tr(
                    ` · ${openAnsweredCount}/${openTotalCount} câu tự luận (GV chấm)`,
                    ` · ${openAnsweredCount}/${openTotalCount} open-ended (Teacher review)`
                  )
                : ''}
            </p>
            <p className="mt-0.5 text-emerald-900">
              {tr(
                'Xem lời thoại dịch tiếng Việt và giải thích chi tiết ngay dưới từng câu, sau đó bấm nút Nộp bài để giáo viên ghi nhận tiến độ.',
                'View transcripts and detailed explanations under each question, then click Submit so your teacher can record your progress.'
              )}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="worksheet-check-btn"
              onClick={() => setIsChecked(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-amber-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{tr('Kiểm tra đáp án', 'Check answers')}</span>
            </button>

            <button
              type="button"
              data-testid="worksheet-reset-btn"
              onClick={handleReset}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Làm lại', 'Reset')}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="worksheet-submit-teacher-btn"
            disabled={isSubmitting || answeredCount === 0}
            onClick={handleSubmitToTeacher}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-red-900 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {isSubmitting
                ? tr('Đang nộp...', 'Submitting...')
                : tr(
                    `Nộp bài cho giáo viên (${answeredCount}/${totalCount})`,
                    `Submit to teacher (${answeredCount}/${totalCount})`
                  )}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
