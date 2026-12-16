import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  Clock,
  ZoomIn,
  Bell,
  ArrowRight,
  RotateCcw,
  Save,
  AlertCircle,
  ExternalLink,
  Volume2,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { CANONICAL_IZTEACH_COURSE_TITLES } from '@/lib/utils';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnHomework, KtnStudentRecord } from '@/types/ktn.types';

const SCORE_PILLS = [10, 9.5, 9, 8.5, 8, 7];

function getQuickFeedbackChips(tr: (vi: string, en: string) => string): string[] {
  return [
    tr('Phát âm rõ, trôi chảy! Làm tốt lắm.', 'Clear & fluent pronunciation! Great job.'),
    tr('Chữ viết đẹp, trình bày cẩn thận.', 'Neat handwriting & well-organized work.'),
    tr('Chú ý lại thanh 3 và thanh 4 nhé.', 'Pay closer attention to Tone 3 and Tone 4.'),
    tr('Con cần thu âm đọc chậm, rõ từng từ hơn.', 'Read slowly and pronounce each word clearly.'),
  ];
}

export interface TeacherGradingPopupProps {
  open: boolean;
  onClose: () => void;
  /** Either an existing homework row OR an unsubmitted student+session context */
  homework?: KtnHomework | null;
  unsubmittedContext?: {
    classCode: string;
    sessionNum: number;
    homeworkTitle?: string;
    student: KtnStudentRecord;
  } | null;
  hasNextStudent?: boolean;
  onGradedSuccess?: (savedHw: KtnHomework, advanceToNext: boolean) => void;
  onNextStudent?: () => void;
}

export const TeacherGradingPopup: React.FC<TeacherGradingPopupProps> = ({
  open,
  onClose,
  homework,
  unsubmittedContext,
  hasNextStudent = false,
  onGradedSuccess,
  onNextStudent,
}) => {
  const { tr } = useI18n();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);
  const setActiveLightboxAttachment = useUiStore((s) => s.setActiveLightboxAttachment);

  const quickChips = useMemo(() => getQuickFeedbackChips(tr), [tr]);

  const [scoreInput, setScoreInput] = useState<string>('');
  const [feedbackInput, setFeedbackInput] = useState<string>('');
  const [statusInput, setStatusInput] = useState<'graded' | 'revision_requested'>('graded');
  const [audioUrlInput, setAudioUrlInput] = useState<string>('');
  const [showOfflineForm, setShowOfflineForm] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isReminding, setIsReminding] = useState<boolean>(false);
  const [remindedDone, setRemindedDone] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setRemindedDone(false);
    setShowOfflineForm(false);
    if (homework) {
      setScoreInput(
        homework.score !== null && homework.score !== undefined ? String(homework.score) : ''
      );
      setFeedbackInput(homework.teacher_feedback || '');
      setStatusInput(homework.status === 'revision_requested' ? 'revision_requested' : 'graded');
      setAudioUrlInput(homework.teacher_audio_url || '');
    } else {
      setScoreInput('');
      setFeedbackInput('');
      setStatusInput('graded');
      setAudioUrlInput('');
    }
  }, [open, homework?.id, unsubmittedContext?.student?.email, unsubmittedContext?.sessionNum]);

  const isDirty = useMemo(() => {
    if (!open) return false;
    const origScore =
      homework?.score !== null && homework?.score !== undefined ? String(homework.score) : '';
    const origFeedback = homework?.teacher_feedback || '';
    const origAudio = homework?.teacher_audio_url || '';
    return (
      scoreInput !== origScore ||
      feedbackInput !== origFeedback ||
      audioUrlInput !== origAudio
    );
  }, [open, homework, scoreInput, feedbackInput, audioUrlInput]);

  const requestSafeClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      if (
        typeof window !== 'undefined' &&
        !window.confirm(tr('Bạn có nhận xét/điểm chưa lưu. Đóng cửa sổ chấm bài?', 'You have unsaved grading changes. Close dialog?'))
      ) {
        return;
      }
    }
    onClose();
  }, [isSaving, isDirty, onClose, tr]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestSafeClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, requestSafeClose]);

  if (!open || (!homework && !unsubmittedContext)) return null;

  const isUnsubmittedMode = !homework && Boolean(unsubmittedContext);
  const studentName = homework?.student_name || unsubmittedContext?.student.name || '';
  const studentEmail = homework?.student_email || unsubmittedContext?.student.email || '';
  const classCode =
    homework?.class_code ||
    unsubmittedContext?.classCode ||
    (String(homework?.course_id || '').toUpperCase().startsWith('CLASS_')
      ? String(homework?.course_id).slice(6).toUpperCase()
      : '');
  const sessionNum =
    unsubmittedContext?.sessionNum ||
    (homework ? (homework.lesson_num >= 100 ? Math.floor(homework.lesson_num / 100) : homework.lesson_num) : 1);
  const webCourseShortTitle =
    !classCode && homework?.course_id
      ? CANONICAL_IZTEACH_COURSE_TITLES[String(homework.course_id).toLowerCase()]?.shortTitle ||
        tr('Khóa học Web', 'Web Course')
      : '';

  const submittedAttachments = (() => {
    if (!homework) return [];
    const fromArr = Array.isArray(homework.attachments)
      ? homework.attachments
          .filter((a) => Boolean(a && (a.fileUrl || a.cdnUrl)))
          .map((a, idx) => {
            const raw = String(a.fileUrl || a.cdnUrl || '');
            const url = resolveUploadedMediaUrl(raw);
            const mime = String(a.mediaType || '').toLowerCase();
            return {
              key: `${raw}-${idx}`,
              title: a.title || tr(`Tệp ${idx + 1}`, `File ${idx + 1}`),
              url,
              isImage: mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic)(\?|$)/i.test(url),
              isAudio: mime.startsWith('audio/') || /\.(wav|mp3|m4a|webm|ogg|aac)(\?|$)/i.test(url),
              isVideo: mime.startsWith('video/') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url),
            };
          })
      : [];
    if (fromArr.length > 0) return fromArr;
    if (homework.file_url) {
      const url = resolveUploadedMediaUrl(homework.file_url);
      const mime = String(homework.file_type || '').toLowerCase();
      return [
        {
          key: url,
          title: tr('Tệp bài làm', 'Submitted file'),
          url,
          isImage: mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic)(\?|$)/i.test(url),
          isAudio: mime.startsWith('audio/') || /\.(wav|mp3|m4a|webm|ogg|aac)(\?|$)/i.test(url),
          isVideo: mime.startsWith('video/') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url),
        },
      ];
    }
    return [];
  })();

  const textAnswer =
    homework?.workbook_answers && typeof homework.workbook_answers === 'object'
      ? String((homework.workbook_answers as Record<string, unknown>).textAnswer || '')
      : '';

  const handleSendReminder = async () => {
    if (!unsubmittedContext) return;
    setIsReminding(true);
    setErrorMsg('');
    try {
      if (!isDemoMode) {
        await ktnApi.remindHomework({
          classCode: unsubmittedContext.classCode,
          sessionNum: unsubmittedContext.sessionNum,
          studentEmail: unsubmittedContext.student.email,
          homeworkTitle: unsubmittedContext.homeworkTitle,
        });
      }
      setRemindedDone(true);
      addToast({
        title: tr('Đã gửi nhắc nộp bài', 'Homework reminder sent'),
        description: `${studentName} (${classCode} · ${tr('Buổi', 'Session')} ${sessionNum})`,
        variant: 'success',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Không gửi được nhắc nhở.', 'Could not send reminder.')
      );
    } finally {
      setIsReminding(false);
    }
  };

  const handleSaveGrade = async (advanceToNext: boolean) => {
    setErrorMsg('');
    const parsedScore = scoreInput.trim() === '' ? null : Number(scoreInput);
    if (
      parsedScore !== null &&
      (!Number.isFinite(parsedScore) ||
        parsedScore < 0 ||
        parsedScore > 10 ||
        Math.round(parsedScore * 2) !== parsedScore * 2)
    ) {
      setErrorMsg(
        tr(
          'Điểm số phải từ 0 đến 10 (bước 0.5).',
          'Score must be between 0 and 10 (0.5 step).'
        )
      );
      return;
    }

    setIsSaving(true);
    try {
      let savedHw: KtnHomework;
      if (isDemoMode) {
        savedHw = {
          ...(homework || {
            id: `HW-OFFLINE-${classCode}-S${sessionNum}-${studentEmail}`,
            student_email: studentEmail,
            student_name: studentName,
            class_code: classCode,
            course_id: `CLASS_${classCode}`,
            lesson_num: sessionNum * 100 + 1,
            lesson_title: unsubmittedContext?.homeworkTitle || `Buổi ${sessionNum}`,
            file_url: '',
            file_type: 'offline',
            attachments: [],
            submitted_at: new Date().toISOString(),
          }),
          status: statusInput,
          score: parsedScore,
          teacher_feedback: feedbackInput.trim(),
          teacher_audio_url: audioUrlInput.trim(),
          graded_at: new Date().toISOString(),
        };
      } else if (homework) {
        const res = await ktnApi.gradeHomework({
          id: homework.id,
          score: parsedScore,
          status: statusInput,
          teacherFeedback: feedbackInput.trim(),
          teacherAudioUrl: audioUrlInput.trim() || undefined,
          classCode: homework.class_code || classCode || null,
          expectedFileUrl: homework.file_url || undefined,
        });
        savedHw = res.homework;
      } else if (unsubmittedContext) {
        const lessonNumForOffline = sessionNum * 100 + 1;
        const res = await ktnApi.gradeHomework({
          id: `HW-${unsubmittedContext.student.email}-CLASS_${unsubmittedContext.classCode}-L${lessonNumForOffline}`,
          score: parsedScore,
          status: statusInput,
          teacherFeedback: feedbackInput.trim() || tr('Đã hoàn thành bài tập ngoại tuyến', 'Completed homework offline'),
          teacherAudioUrl: audioUrlInput.trim() || undefined,
          classCode: unsubmittedContext.classCode,
          courseId: `CLASS_${unsubmittedContext.classCode}`,
          lessonNum: lessonNumForOffline,
          lessonTitle: unsubmittedContext.homeworkTitle || `Buổi ${sessionNum}`,
          studentEmail: unsubmittedContext.student.email,
          studentName: unsubmittedContext.student.name,
          studentCode: unsubmittedContext.student.code,
          submissionMode: 'offline_graded',
          allowOfflineUpsert: true,
        });
        savedHw = res.homework;
      } else {
        return;
      }

      addToast({
        title: tr('Đã lưu kết quả chấm bài', 'Saved grading result'),
        description: `${studentName}${parsedScore !== null ? ` · ${parsedScore}/10` : ''}`,
        variant: 'success',
      });
      onGradedSuccess?.(savedHw, advanceToNext);
      if (advanceToNext) {
        onNextStudent?.();
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Chưa lưu được kết quả chấm bài.', 'Failed to save grading result.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      data-testid="teacher-grading-popup-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestSafeClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="teacher-grading-popup"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Ultra-thin focused header */}
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-50/90 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-display text-sm font-extrabold text-stone-900">
                {studentName}
              </span>
              {classCode ? (
                <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                  {classCode} · {tr('Buổi', 'Session')} {sessionNum}
                </span>
              ) : (
                webCourseShortTitle && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                    {webCourseShortTitle} · {tr('Bài', 'Lesson')} {sessionNum}
                  </span>
                )
              )}
              {homework ? (
                homework.status === 'graded' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    {tr('Đã chấm', 'Graded')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    <Clock className="h-3 w-3" />
                    {tr('Chờ chấm', 'Pending')}
                  </span>
                )
              ) : (
                <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                  {tr('Chưa nộp', 'Not submitted')}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-stone-500">
              {homework?.lesson_title || unsubmittedContext?.homeworkTitle || `${tr('Buổi', 'Session')} ${sessionNum}`}
            </p>
          </div>
          <button
            type="button"
            data-testid="close-grading-popup-btn"
            onClick={requestSafeClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
            aria-label={tr('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Unsubmitted view */}
          {isUnsubmittedMode && !showOfflineForm && (
            <div data-testid="grading-popup-unsubmitted-view" className="space-y-3 py-2">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-center">
                <p className="text-sm font-bold text-stone-800">
                  {tr('Học viên chưa nộp BTVN buổi này', 'Student has not submitted this session homework')}
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  {tr(
                    'Cô có thể gửi thông báo nhắc nộp bài hoặc ghi nhận con đã làm trực tiếp trên giấy/lớp.',
                    'Send a reminder notification or record offline completion directly.'
                  )}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-testid="remind-unsubmitted-hw-btn"
                    disabled={isReminding || remindedDone}
                    onClick={handleSendReminder}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-amber-700 disabled:opacity-60"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {remindedDone
                      ? tr('Đã gửi nhắc nhở ✓', 'Reminder sent ✓')
                      : isReminding
                      ? tr('Đang gửi...', 'Sending...')
                      : tr('Nhắc nộp bài', 'Remind to submit')}
                  </button>
                  <button
                    type="button"
                    data-testid="record-offline-hw-btn"
                    onClick={() => setShowOfflineForm(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    {tr('Ghi nhận làm ngoại tuyến', 'Record offline completion')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Submitted attachments preview (maximizes visual clarity for grading) */}
          {homework && (
            <div className="space-y-2.5">
              {submittedAttachments.length > 0 ? (
                <div className="space-y-2">
                  {submittedAttachments.map((att) => (
                    <div
                      key={att.key}
                      data-testid="grading-popup-attachment-item"
                      className="rounded-lg border border-stone-200 bg-stone-50 p-2"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-semibold text-stone-700">{att.title}</span>
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-bold text-red-800 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {tr('Mở', 'Open')}
                        </a>
                      </div>
                      {att.isImage && (
                        <div className="relative flex justify-center bg-white/80 p-1">
                          <img
                            src={att.url}
                            alt={att.title}
                            onClick={() =>
                              setActiveLightboxAttachment({
                                name: att.title,
                                url: att.url,
                                kind: 'image',
                              })
                            }
                            className="max-h-72 cursor-zoom-in rounded-lg object-contain"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setActiveLightboxAttachment({
                                name: att.title,
                                url: att.url,
                                kind: 'image',
                              })
                            }
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white"
                          >
                            <ZoomIn className="h-3 w-3" />
                            {tr('Phóng to', 'Zoom')}
                          </button>
                        </div>
                      )}
                      {att.isAudio && (
                        <audio controls preload="metadata" src={att.url} className="h-9 w-full" />
                      )}
                      {att.isVideo && (
                        <video
                          controls
                          preload="metadata"
                          src={att.url}
                          className="max-h-64 w-full rounded-lg bg-black"
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : null}

              {(textAnswer || homework.student_note) && (
                <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-800">
                  {textAnswer && (
                    <p className="whitespace-pre-wrap font-medium text-stone-900">{textAnswer}</p>
                  )}
                  {homework.student_note &&
                    homework.student_note.trim() !== textAnswer.trim() && (
                      <p className="mt-1 text-[11px] text-stone-600">
                        <strong>{tr('Ghi chú HS:', 'Note:')}</strong> {homework.student_note}
                      </p>
                    )}
                </div>
              )}
            </div>
          )}

          {/* Grading controls form */}
          {(Boolean(homework) || showOfflineForm) && (
            <div data-testid="teacher-grading-form" className="space-y-3 border-t border-stone-200 pt-3">
              {/* 1-tap score pills + status */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[11px] font-bold text-stone-600">
                    {tr('Điểm:', 'Score:')}
                  </span>
                  {SCORE_PILLS.map((val) => {
                    const active = scoreInput !== '' && Number(scoreInput) === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        data-testid={`teacher-score-pill-${val}`}
                        onClick={() => setScoreInput(String(val))}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.5"
                    data-testid="teacher-score-input"
                    value={scoreInput}
                    onChange={(e) => setScoreInput(e.target.value)}
                    placeholder="0–10"
                    className="ml-1 w-16 rounded-lg border border-stone-300 px-2 py-1 text-xs font-bold text-stone-900"
                  />
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    data-testid="grade-status-graded-btn"
                    onClick={() => setStatusInput('graded')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                      statusInput === 'graded'
                        ? 'bg-emerald-700 text-white'
                        : 'text-stone-600 hover:bg-white'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {tr('Đạt', 'Pass')}
                  </button>
                  <button
                    type="button"
                    data-testid="grade-status-revision-btn"
                    onClick={() => setStatusInput('revision_requested')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                      statusInput === 'revision_requested'
                        ? 'bg-amber-600 text-white'
                        : 'text-stone-600 hover:bg-white'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {tr('Nộp lại', 'Revise')}
                  </button>
                </div>
              </div>

              {/* Quick feedback chips */}
              <div className="flex flex-wrap gap-1.5">
                {quickChips.map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`teacher-feedback-chip-${idx}`}
                    onClick={() =>
                      setFeedbackInput((prev) => (prev.trim() ? `${prev.trim()} ${chip}` : chip))
                    }
                    className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-red-300 hover:bg-red-50 hover:text-red-900"
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                data-testid="teacher-feedback-input"
                value={feedbackInput}
                onChange={(e) => setFeedbackInput(e.target.value)}
                placeholder={tr(
                  'Nhận xét cho con & phụ huynh...',
                  'Feedback for student & parents...'
                )}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-700 focus:outline-none"
              />

              <div className="flex items-center gap-2">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                <input
                  type="url"
                  value={audioUrlInput}
                  onChange={(e) => setAudioUrlInput(e.target.value)}
                  placeholder={tr(
                    'Link ghi âm nhận xét (tùy chọn)',
                    'Audio feedback link (optional)'
                  )}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-stone-800"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {isUnsubmittedMode && (
                  <button
                    type="button"
                    onClick={() => setShowOfflineForm(false)}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-bold text-stone-600 hover:bg-stone-100"
                  >
                    {tr('Quay lại', 'Back')}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="teacher-save-grade-btn"
                  disabled={isSaving}
                  onClick={() => handleSaveGrade(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-800 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSaving ? tr('Đang lưu...', 'Saving...') : tr('Lưu', 'Save')}
                </button>
                {hasNextStudent && onNextStudent && (
                  <button
                    type="button"
                    data-testid="teacher-save-and-next-btn"
                    disabled={isSaving}
                    onClick={() => handleSaveGrade(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {tr('Lưu & Học sinh kế tiếp', 'Save & Next')}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
