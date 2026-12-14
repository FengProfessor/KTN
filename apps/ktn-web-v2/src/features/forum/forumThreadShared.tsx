import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Mic,
  Paperclip,
  ThumbsUp,
} from 'lucide-react';
import { resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { trStatic, type AppLanguage } from '@/i18n';
import { formatRelativeTime } from '@/lib/utils';
import type {
  KtnForumAnswer,
  KtnForumAttachment,
  KtnForumQuestion,
} from '@/types/ktn.types';

export function detectAttachmentKind(
  rawType?: string | null,
  rawUrl?: string | null
): 'image' | 'audio' | 'video' | 'file' {
  const t = String(rawType || '').toLowerCase();
  const u = String(rawUrl || '').toLowerCase();
  if (
    t === 'image' ||
    t.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif)(\?|$)/i.test(u)
  ) {
    return 'image';
  }
  if (
    t === 'audio' ||
    t.startsWith('audio/') ||
    /\.(mp3|wav|m4a|ogg|aac)(\?|$)/i.test(u)
  ) {
    return 'audio';
  }
  if (
    t === 'video' ||
    t.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u)
  ) {
    return 'video';
  }
  return 'file';
}

export function formatLessonGroupTitle(
  lessonNum: number,
  lessonTitleSnapshot?: string | null,
  lang: AppLanguage = 'vi'
): string {
  const safeNum = Math.max(1, Number(lessonNum || 1) || 1);
  const baseLabel = lang === 'en' ? `Lesson ${safeNum}` : `Bài ${safeNum}`;
  let cleanSub = String(lessonTitleSnapshot || '').trim();
  if (!cleanSub) return baseLabel;
  cleanSub = cleanSub
    .replace(new RegExp(`^(?:bài|lesson)\\s*${safeNum}(?:\\s*[:\\-–—·.]\\s*|\\s+)`, 'i'), '')
    .trim();
  if (
    !cleanSub ||
    cleanSub.toLowerCase() === baseLabel.toLowerCase() ||
    cleanSub.toLowerCase() === `bài ${safeNum}` ||
    cleanSub.toLowerCase() === `lesson ${safeNum}`
  ) {
    return baseLabel;
  }
  return `${baseLabel}: ${cleanSub}`;
}

export function getCleanQuestionDisplay(
  rawTitle?: string | null,
  rawContent?: string | null
): { displayTitle: string; displayContent: string } {
  const title = String(rawTitle || '').trim();
  const content = String(rawContent || '').trim();
  if (!content) {
    return { displayTitle: title, displayContent: '' };
  }
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const normTitle = norm(title);
  const normContent = norm(content);
  if (!normTitle) {
    return { displayTitle: '', displayContent: content };
  }
  if (normTitle === normContent) {
    return { displayTitle: title, displayContent: '' };
  }
  if (normContent.startsWith(normTitle)) {
    return { displayTitle: '', displayContent: content };
  }
  return { displayTitle: title, displayContent: content };
}

export const ForumEntryTypeBadge: React.FC<{
  isHomework: boolean;
  lang: AppLanguage;
  testId?: string;
}> = ({ isHomework, lang, testId }) =>
  isHomework ? (
    <span
      data-testid={testId}
      className="inline-flex shrink-0 items-center rounded bg-red-800/10 px-1.5 py-px text-[10.5px] font-semibold text-red-900"
    >
      {trStatic('Bài tập', 'Homework', lang)}
    </span>
  ) : (
    <span
      data-testid={testId}
      className="inline-flex shrink-0 items-center rounded bg-stone-100 px-1.5 py-px text-[10.5px] font-medium text-stone-600"
    >
      {trStatic('Hỏi đáp', 'Q&A', lang)}
    </span>
  );

export function formatCompactCourseLabel(rawTitle?: string | null): string {
  const s = String(rawTitle || '').trim();
  if (!s) return '';
  let short = s
    .replace(/^(?:Khóa\s*học\s*Tiêu\s*[Cc]huẩn\s*New\s+|Khóa\s*học\s*Tiêu\s*[Cc]huẩn\s+|Standard\s*New\s+|Khóa\s*học\s+)/i, '')
    .trim();
  if (short.length > 18) {
    short = short.replace(/\s*\(3\.0\)\s*$/i, '').replace(/\s+Course$/i, '').trim();
  }
  return short || s;
}

export function getAuthorInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'HV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export interface ParsedHomeworkSummary {
  cleanTitle: string;
  chips: string[];
  notePreview: string;
  hasExpandableDetail: boolean;
}

export function parseHomeworkSummary(
  q: KtnForumQuestion,
  lang: AppLanguage = 'vi'
): ParsedHomeworkSummary {
  const lessonNum = q.lesson_num || q.lesson_number || 1;
  const fallbackTitle = trStatic(`Bài ${lessonNum}`, `Lesson ${lessonNum}`, lang);
  const rawTitle = String(q.title || '').trim();
  const cleanTitle =
    rawTitle.replace(/^\[(?:Chấm bài tập|Bài tập|Homework)\]\s*/i, '').trim() || fallbackTitle;

  const content = String(q.content || '').trim();
  const chips: string[] = [];

  const doneMatch = content.match(/Đã làm:\s*(\d+)\s*\/\s*(\d+)\s*câu/i);
  if (doneMatch) {
    chips.push(
      trStatic(
        `Làm ${doneMatch[1]}/${doneMatch[2]} câu`,
        `${doneMatch[1]}/${doneMatch[2]} done`,
        lang
      )
    );
  }

  const selfGradeMatch =
    content.match(/Tự chấm(?:\s+trên sách)?:\s*(\d+)\s*\/\s*(\d+)\s*câu(?:\s*đúng)?/i) ||
    content.match(/Auto-graded:\s*(\d+)\s*\/\s*(\d+)/i);
  if (selfGradeMatch) {
    chips.push(
      trStatic(
        `Tự chấm ${selfGradeMatch[1]}/${selfGradeMatch[2]}`,
        `Auto-graded ${selfGradeMatch[1]}/${selfGradeMatch[2]}`,
        lang
      )
    );
  }

  const atts = Array.isArray(q.attachments) ? q.attachments : [];
  let imageCount = 0;
  let videoCount = 0;
  let audioCount = 0;
  let fileCount = 0;

  for (const att of atts) {
    const kind = detectAttachmentKind(att.kind || att.type, att.url);
    if (kind === 'image') imageCount += 1;
    else if (kind === 'video') videoCount += 1;
    else if (kind === 'audio') audioCount += 1;
    else fileCount += 1;
  }

  if (imageCount > 0) chips.push(trStatic(`${imageCount} ảnh`, `${imageCount} img`, lang));
  if (videoCount > 0) chips.push(trStatic(`${videoCount} video`, `${videoCount} video`, lang));
  if (audioCount > 0) chips.push(trStatic(`${audioCount} ghi âm`, `${audioCount} audio`, lang));
  if (fileCount > 0) chips.push(trStatic(`${fileCount} tệp`, `${fileCount} file`, lang));

  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/^(?:\[Bài tập trực tiếp|📊|Đã làm:|Tự chấm|Câu cần ôn lại:|Học viên đã nộp|Học viên vừa nộp)/i.test(
          line
        )
    );

  const noteRaw = (lines[0] || '')
    .replace(/^Ghi chú của học viên:\s*/i, '')
    .replace(/^Ghi chú:\s*/i, '')
    .trim();
  const notePreview =
    noteRaw.length > 120 ? `${noteRaw.slice(0, 117).trimEnd()}...` : noteRaw;

  const hasExpandableDetail =
    atts.length > 0 ||
    /Câu cần ôn lại:/i.test(content) ||
    content.split(/\r?\n/).length > 1 ||
    content.length > 90;

  return {
    cleanTitle,
    chips,
    notePreview,
    hasExpandableDetail,
  };
}

export const ForumCompactMediaStrip: React.FC<{
  videoUrl?: string | null;
  audioUrl?: string | null;
  attachments?: KtnForumAttachment[];
  videoTestId?: string;
  audioTestId?: string;
  lang: AppLanguage;
}> = ({ videoUrl, audioUrl, attachments = [], videoTestId, audioTestId, lang }) => {
  const hasAny =
    Boolean(videoUrl) ||
    Boolean(audioUrl) ||
    (Array.isArray(attachments) && attachments.length > 0);
  if (!hasAny) return null;

  return (
    <div className="mt-1.5 space-y-1.5">
      {videoUrl && (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-stone-950 max-w-sm">
          <video
            controls
            playsInline
            preload="none"
            data-testid={videoTestId}
            src={resolveUploadedMediaUrl(videoUrl)}
            className="max-h-44 w-full object-contain"
          />
        </div>
      )}

      {audioUrl && (
        <div className="flex max-w-sm items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50/50 px-2 py-1">
          <Mic className="h-3.5 w-3.5 shrink-0 text-red-800" />
          <audio
            controls
            preload="none"
            data-testid={audioTestId}
            src={resolveUploadedMediaUrl(audioUrl)}
            className="h-7 min-w-0 flex-1"
          />
        </div>
      )}

      {Array.isArray(attachments) && attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {attachments.map((att, idx) => {
            const mediaUrl = resolveUploadedMediaUrl(att.url);
            const kind = detectAttachmentKind(att.kind || att.type, mediaUrl);
            if (kind === 'image') {
              return (
                <a
                  key={att.id || idx}
                  href={mediaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block overflow-hidden rounded-lg border border-stone-200 bg-white p-0.5 hover:border-red-300"
                >
                  <img
                    src={mediaUrl}
                    loading="lazy"
                    alt={att.name || trStatic('Ảnh đính kèm', 'Attached image', lang)}
                    className="h-20 w-auto max-w-[140px] rounded object-cover"
                  />
                </a>
              );
            }
            if (kind === 'video') {
              return (
                <video
                  key={att.id || idx}
                  controls
                  playsInline
                  preload="none"
                  src={mediaUrl}
                  className="max-h-36 w-full max-w-[260px] rounded-lg border border-stone-200 bg-black object-contain"
                />
              );
            }
            if (kind === 'audio') {
              return (
                <audio
                  key={att.id || idx}
                  controls
                  preload="none"
                  src={mediaUrl}
                  className="h-7 w-full max-w-[260px]"
                />
              );
            }
            return (
              <a
                key={att.id || idx}
                href={mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
              >
                <Paperclip className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[180px]">
                  {att.name || trStatic('Tệp đính kèm', 'Attachment', lang)}
                </span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-70" />
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ForumHomeworkSummaryRow: React.FC<{
  question: KtnForumQuestion;
  lang: AppLanguage;
  expanded: boolean;
  onToggleExpand: () => void;
}> = ({ question, lang, expanded, onToggleExpand }) => {
  const parsed = parseHomeworkSummary(question, lang);

  return (
    <div className="mt-0.5">
      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12.5px] leading-[1.45] text-stone-600">
        {parsed.chips.length > 0 ? (
          <span>
            {parsed.chips.map((chip, idx) => (
              <React.Fragment key={`${chip}-${idx}`}>
                {idx > 0 && <span className="mx-1 text-stone-300">·</span>}
                <span className="font-medium text-stone-700">{chip}</span>
              </React.Fragment>
            ))}
          </span>
        ) : (
          parsed.notePreview && (
            <span className="line-clamp-1 text-stone-600">{parsed.notePreview}</span>
          )
        )}
        {parsed.hasExpandableDetail && (
          <button
            type="button"
            data-testid={`forum-hw-detail-toggle-${question.id}`}
            onClick={onToggleExpand}
            className="inline-flex items-center gap-0.5 font-medium text-red-800 touch-manipulation transition-[transform,color] duration-100 hover:underline active:scale-[0.97]"
          >
            <span>
              {expanded
                ? trStatic('Thu gọn', 'Collapse', lang)
                : trStatic('Xem bài nộp', 'View submission', lang)}
            </span>
            {expanded ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        )}
      </div>

      {parsed.chips.length > 0 && parsed.notePreview && !expanded && (
        <p className="mt-0.5 line-clamp-1 text-[12px] leading-[1.45] text-stone-500">
          {parsed.notePreview}
        </p>
      )}

      {expanded && (
        <div className="mt-1.5 border-l-2 border-stone-200 pl-2.5 text-[12.5px] leading-[1.5] text-stone-700">
          {question.content && (
            <p className="whitespace-pre-line">{question.content}</p>
          )}
          <ForumCompactMediaStrip
            attachments={question.attachments}
            lang={lang}
          />
        </div>
      )}
    </div>
  );
};

function dedupeAdjacentIdenticalAnswers(answers: KtnForumAnswer[]): KtnForumAnswer[] {
  if (!Array.isArray(answers) || answers.length <= 1) return answers || [];
  const normText = (s?: string | null) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const normAttUrls = (atts?: KtnForumAttachment[]) =>
    (Array.isArray(atts) ? atts : [])
      .map((a) => String(a?.url || '').trim())
      .filter(Boolean)
      .join('|');

  const out: KtnForumAnswer[] = [];
  for (const ans of answers) {
    const prev = out[out.length - 1];
    if (prev) {
      const sameAuthor =
        String(prev.author_email || prev.author_name || '').toLowerCase() ===
          String(ans.author_email || ans.author_name || '').toLowerCase() &&
        String(prev.author_role || '') === String(ans.author_role || '');
      const samePayload =
        normText(prev.content) === normText(ans.content) &&
        String(prev.video_url || '') === String(ans.video_url || '') &&
        String(prev.audio_url || '') === String(ans.audio_url || '') &&
        (prev.homework_score ?? null) === (ans.homework_score ?? null) &&
        normAttUrls(prev.attachments) === normAttUrls(ans.attachments);
      if (sameAuthor && samePayload) {
        if (ans.is_accepted && !prev.is_accepted) {
          out[out.length - 1] = { ...prev, is_accepted: true };
        }
        continue;
      }
    }
    out.push(ans);
  }
  return out;
}

export const ForumCommentThread: React.FC<{
  questionId: string;
  answers: KtnForumAnswer[];
  lang: AppLanguage;
  forceExpandAll?: boolean;
  answerCardTestIdPrefix: string;
  videoTestIdPrefix: string;
  audioTestIdPrefix: string;
  showHelpfulCountInHeader?: boolean;
  renderAnswerHeaderActions?: (
    ans: KtnForumAnswer,
    isTeacherAnswer: boolean
  ) => React.ReactNode;
  renderAnswerFooter?: (
    ans: KtnForumAnswer,
    isTeacherAnswer: boolean
  ) => React.ReactNode;
  composerSlot?: React.ReactNode;
}> = ({
  questionId,
  answers,
  lang,
  forceExpandAll = false,
  answerCardTestIdPrefix,
  videoTestIdPrefix,
  audioTestIdPrefix,
  showHelpfulCountInHeader = false,
  renderAnswerHeaderActions,
  renderAnswerFooter,
  composerSlot,
}) => {
  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const cleanAnswers = dedupeAdjacentIdenticalAnswers(answers || []);

  if (cleanAnswers.length === 0 && !composerSlot) {
    return null;
  }

  let visibleAnswers = cleanAnswers;
  let hiddenCount = 0;

  if (cleanAnswers.length > 2 && !commentsExpanded && !forceExpandAll) {
    const keepIndices = new Set<number>();
    const acceptedIdx = cleanAnswers.findIndex((a) => Boolean(a.is_accepted));
    if (acceptedIdx >= 0) {
      keepIndices.add(acceptedIdx);
    }
    for (let i = cleanAnswers.length - 1; i >= 0 && keepIndices.size < 2; i--) {
      keepIndices.add(i);
    }
    visibleAnswers = cleanAnswers.filter((_, idx) => keepIndices.has(idx));
    hiddenCount = cleanAnswers.length - visibleAnswers.length;
  }

  return (
    <div className="mt-1.5 ml-1 space-y-1.5 border-l border-stone-200 pl-2.5 sm:ml-2 sm:pl-3">
      {hiddenCount > 0 && (
        <button
          type="button"
          data-testid={`forum-expand-comments-${questionId}`}
          onClick={() => setCommentsExpanded(true)}
          className="text-[11px] font-medium text-stone-500 touch-manipulation transition-[transform,color] duration-100 hover:text-red-800 hover:underline active:scale-[0.97]"
        >
          {trStatic(
            `Xem thêm ${hiddenCount} bình luận trước`,
            `Show ${hiddenCount} earlier comments`,
            lang
          )}
        </button>
      )}

      {visibleAnswers.map((ans) => {
        const isTeacherAnswer =
          ans.author_role === 'teacher' || ans.author_role === 'admin';
        const displayName =
          ans.teacher_name ||
          ans.author_name ||
          ans.teacher_email ||
          (isTeacherAnswer
            ? trStatic('Giáo viên KTN', 'KTN Teacher', lang)
            : trStatic('Học viên', 'Student', lang));

        const cardCls = isTeacherAnswer
          ? 'rounded-r-md border-l-2 border-red-800 bg-stone-50/85 py-1.5 pr-2 pl-2.5'
          : 'py-0.5';

        const headerActionNode = renderAnswerHeaderActions
          ? renderAnswerHeaderActions(ans, isTeacherAnswer)
          : null;
        const footerNode = renderAnswerFooter
          ? renderAnswerFooter(ans, isTeacherAnswer)
          : null;

        return (
          <div
            key={ans.id}
            data-testid={`${answerCardTestIdPrefix}-${ans.id}`}
            className={cardCls}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span
                  className={
                    isTeacherAnswer
                      ? 'text-[12.5px] font-bold text-stone-950'
                      : 'text-[12px] font-semibold text-stone-800'
                  }
                >
                  {displayName}
                </span>

                {isTeacherAnswer && (
                  <span className="text-[10.5px] font-semibold text-red-800">
                    {ans.author_role === 'admin'
                      ? trStatic('Quản trị', 'Admin', lang)
                      : trStatic('Giáo viên', 'Teacher', lang)}
                  </span>
                )}

                {ans.homework_score !== null &&
                  ans.homework_score !== undefined && (
                    <span className="text-[11px] font-semibold text-stone-900">
                      · {ans.homework_score}/10
                    </span>
                  )}

                {ans.is_accepted && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-stone-600">
                    · <CheckCircle2 className="h-3 w-3 shrink-0 text-stone-700" />
                    {trStatic('Hiểu bài', 'Accepted')}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 text-[11px] text-stone-400">
                {showHelpfulCountInHeader && isTeacherAnswer && (
                  <span className="inline-flex items-center gap-0.5 text-stone-500">
                    <ThumbsUp className="h-3 w-3" />
                    {ans.helpful_count || 0}
                  </span>
                )}
                {headerActionNode}
                <span>{formatRelativeTime(ans.created_at)}</span>
              </div>
            </div>

            {ans.content && (
              <p
                className={
                  isTeacherAnswer
                    ? 'mt-0.5 whitespace-pre-line text-[13px] leading-[1.45] text-stone-800'
                    : 'mt-0.5 whitespace-pre-line text-[12.5px] leading-[1.45] text-stone-600'
                }
              >
                {ans.content}
              </p>
            )}

            <ForumCompactMediaStrip
              videoUrl={ans.video_url}
              audioUrl={ans.audio_url}
              attachments={ans.attachments}
              videoTestId={`${videoTestIdPrefix}-${ans.id}`}
              audioTestId={`${audioTestIdPrefix}-${ans.id}`}
              lang={lang}
            />

            {footerNode && <div className="mt-1">{footerNode}</div>}
          </div>
        );
      })}

      {composerSlot}
    </div>
  );
};
