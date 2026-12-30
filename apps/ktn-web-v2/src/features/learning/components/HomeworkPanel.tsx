import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Upload,
  Mic,
  Send,
  FileAudio,
  FileText,
  Image as ImageIcon,
  Award,
  RotateCcw,
  Loader2,
  Sparkles,
  Trash2,
  Settings2,
  BookOpen,
  X,
  ZoomIn,
  MessageSquare,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  KtnHomework,
  KtnHomeworkAssignment,
  KtnLearningMaterial,
  KtnUserSession,
} from '@/types/ktn.types';
import {
  InlineSbtWorkbookViewer,
  type InlineSbtAudioTrack,
  type InlineSbtContext,
} from './InlineSbtWorkbookViewer';
import { InteractiveSbtWorksheet } from './InteractiveSbtWorksheet';
import type { SbtInteractiveWorksheet } from '../data/hskInteractiveWorksheets';
import { InteractivePdfOverlayWorkbook } from './InteractivePdfOverlayWorkbook';
import {
  HSK2_COURSE_ID,
  HSK3_COURSE_ID,
  getCachedHskLessonBundle,
  getCachedHskMockBundle,
  getCachedHskSgkBundle,
  hasHskLessonBundle,
  hasHskMockBundle,
  hasHskSgkBundle,
  loadHskLessonBundle,
  loadHskMockBundle,
  loadHskSgkBundle,
  type HskLessonBundle,
} from '../data/hskLessonBundles';
import {
  getWorkbookRolloutFlags,
  isCourseOverlayEnabled,
} from '../config/workbookRolloutConfig';
import {
  VoiceRecorder,
  getAudioExtensionFromMime,
  normalizeAudioMimeType,
} from '@/features/chat/components/VoiceRecorder';
import { ktnApi, resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { formatChatTimestamp, formatFileSize } from '@/lib/utils';
import {
  AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC,
  AUTO_COMPRESS_VIDEO_MIN_BYTES,
  LONG_VIDEO_DURATION_SEC,
  MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES,
  compressImageIfNeeded,
  compressShortVideoIfNeeded,
  formatVideoDuration,
  isVideoFile,
  probeVideoMetadata,
} from '@/lib/mediaCompression';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n, trStatic, type AppLanguage } from '@/i18n';

const CARD_MODE_OPTION_TYPES = new Set([
  'listen_image_mcq',
  'listen_mcq',
  'listen_image_match',
  'read_image_match',
  'read_sentence_match',
  'read_fill_blank',
  'read_mcq',
  'read_passage_mcq',
  'write_radical_combine',
]);

export function canRenderCardMode(ws?: SbtInteractiveWorksheet | null): boolean {
  if (!ws || !Array.isArray(ws.sections) || ws.sections.length === 0) return false;
  const totalQuestions = ws.sections.reduce(
    (sum, sec) => sum + (Array.isArray(sec.questions) ? sec.questions.length : 0),
    0
  );
  if (totalQuestions === 0) return false;
  return ws.sections.every(
    (sec) =>
      Array.isArray(sec.questions) &&
      sec.questions.length > 0 &&
      sec.questions.every((q) => {
        if (q.type === 'write_pinyin_hanzi') {
          return Boolean(
            (q.promptZh && q.promptZh.trim()) || (q.blankBeforeZh && q.blankBeforeZh.trim())
          );
        }
        return (
          CARD_MODE_OPTION_TYPES.has(q.type) &&
          Array.isArray(q.options) &&
          q.options.length > 0
        );
      })
  );
}

interface HomeworkPanelProps {
  courseId: string;
  unitId?: string | null;
  lessonNum: number;
  lessonTitle: string;
  classCode: string;
  homeworkAssignment?: KtnHomeworkAssignment | null;
  existingSubmission: KtnHomework | null;
  isSubmitting: boolean;
  canManageHomeworkConfig?: boolean;
  sbtMaterial?: KtnLearningMaterial | null;
  sgkMaterial?: KtnLearningMaterial | null;
  preferredBookTab?: 'sbt' | 'sgk' | 'mock';
  preferredBookNonce?: number;
  audioTracks?: InlineSbtAudioTrack[];
  user?: KtnUserSession | null;
  onOpenFullPdf?: (material: KtnLearningMaterial, pdfPage?: number) => void;
  onOpenMaterials?: () => void;
  onAskInForum?: (prefill: { title: string; topicTag?: string }) => void;
  onOpenForumQuestion?: (questionId?: string) => void;
  onHomeworkConfigSaved?: (config: KtnHomeworkAssignment) => void;
  onSubmitHomework: (params: {
    file?: File | Blob | null;
    fileName?: string;
    files?: Array<{ blob: File | Blob; name: string }>;
    note: string;
    submissionMode?: 'file' | 'text';
    textAnswer?: string;
    workbookAnswers?: Record<string, unknown>;
    onProgress?: (pct: number) => void;
  }) => Promise<void>;
}

const MAX_HOMEWORK_DRAFT_LEN = 4000;

function getLegacyHomeworkDraftKey(courseId: string, lessonNum: number): string {
  return `ktn_hw_draft_${courseId}_L${lessonNum}`;
}

function getHomeworkDraftKey(courseId: string, lessonNum: number, userEmail?: string | null): string {
  const normEmail = String(userEmail || '').trim().toLowerCase();
  if (!normEmail) return getLegacyHomeworkDraftKey(courseId, lessonNum);
  return `ktn_hw_draft_${normEmail}_${courseId}_L${lessonNum}`;
}

function getAllowedTypeLabels(lang: AppLanguage): Record<string, string> {
  return {
    audio: trStatic('🎤 Thu âm giọng đọc', '🎤 Voice Recording', lang),
    image: trStatic('📷 Ảnh chụp vở viết / SBT', '📷 Notebook / Workbook Photo', lang),
    pdf: trStatic('📄 Tệp PDF', '📄 PDF File', lang),
    video: trStatic('🎬 Video ngắn', '🎬 Short Video', lang),
    text: trStatic('✍️ Trả lời bằng chữ', '✍️ Text Answer', lang),
  };
}

export const HomeworkPanel: React.FC<HomeworkPanelProps> = ({
  courseId,
  unitId,
  lessonNum,
  lessonTitle,
  classCode,
  homeworkAssignment,
  existingSubmission,
  isSubmitting,
  canManageHomeworkConfig = false,
  sbtMaterial = null,
  sgkMaterial = null,
  preferredBookTab = 'sbt',
  preferredBookNonce = 0,
  audioTracks = [],
  user = null,
  onOpenFullPdf,
  onOpenMaterials: _onOpenMaterials,
  onAskInForum,
  onOpenForumQuestion,
  onHomeworkConfigSaved,
  onSubmitHomework,
}) => {
  const { lang, tr } = useI18n();
  const allowedTypeLabels = getAllowedTypeLabels(lang);
  const setActiveLightboxAttachment = useUiStore((s) => s.setActiveLightboxAttachment);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const isStaffPreview = user?.role === 'teacher' || user?.role === 'admin';
  const draftStorageKey = getHomeworkDraftKey(courseId, lessonNum, user?.email);
  const legacyDraftStorageKey = getLegacyHomeworkDraftKey(courseId, lessonNum);
  const [note, setNote] = useState(() => {
    if (existingSubmission?.student_note) return existingSubmission.student_note;
    try {
      const scoped = localStorage.getItem(draftStorageKey);
      if (scoped !== null) return scoped;
      if (draftStorageKey !== legacyDraftStorageKey) {
        const legacy = localStorage.getItem(legacyDraftStorageKey) || '';
        if (legacy) {
          localStorage.setItem(draftStorageKey, legacy);
          localStorage.removeItem(legacyDraftStorageKey);
          return legacy;
        }
      }
      return '';
    } catch {
      return '';
    }
  });
  const [selectedFiles, setSelectedFiles] = useState<
    Array<{
      blob: File | Blob;
      name: string;
      size: number;
      mimeType: string;
      previewUrl?: string;
      isVoiceRecording?: boolean;
    }>
  >([]);
  const selectedFile = selectedFiles[0] || null;
  const [showRecorder, setShowRecorder] = useState(false);
  const [isRecorderActive, setIsRecorderActive] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadProgressPct, setUploadProgressPct] = useState<number | null>(null);
  const [hwCompressStatus, setHwCompressStatus] = useState<{
    fileName: string;
    percent: number;
    rawSizeBytes?: number;
  } | null>(null);
  const hwCompressAbortRef = useRef<AbortController | null>(null);
  const [isRevising, setIsRevising] = useState(false);
  const [voluntaryOpen, setVoluntaryOpen] = useState(false);
  const [studyGuideOpen, setStudyGuideOpen] = useState(false);
  const [activeSbtCtx, setActiveSbtCtx] = useState<InlineSbtContext | null>(null);
  const [sbtViewMode, setSbtViewMode] = useState<'auto' | 'overlay' | 'worksheet' | 'pdf'>('auto');
  const [mockViewMode, setMockViewMode] = useState<'overlay' | 'worksheet'>('overlay');
  const [activeBookTab, setActiveBookTab] = useState<'sbt' | 'sgk' | 'mock'>(preferredBookTab);
  const [loadedBundle, setLoadedBundle] = useState<HskLessonBundle | null>(() =>
    getCachedHskLessonBundle(courseId, lessonNum)
  );
  const [isLoadingBundle, setIsLoadingBundle] = useState<boolean>(
    () => hasHskLessonBundle(courseId, lessonNum) && !getCachedHskLessonBundle(courseId, lessonNum)
  );
  const [loadedSgkBundle, setLoadedSgkBundle] = useState<HskLessonBundle | null>(() =>
    getCachedHskSgkBundle(courseId, lessonNum)
  );
  const [isLoadingSgkBundle, setIsLoadingSgkBundle] = useState<boolean>(
    () => hasHskSgkBundle(courseId, lessonNum) && !getCachedHskSgkBundle(courseId, lessonNum)
  );
  const [loadedMockBundle, setLoadedMockBundle] = useState<HskLessonBundle | null>(() =>
    getCachedHskMockBundle(courseId, lessonNum)
  );
  const [isLoadingMockBundle, setIsLoadingMockBundle] = useState<boolean>(
    () => hasHskMockBundle(courseId, lessonNum) && !getCachedHskMockBundle(courseId, lessonNum)
  );
  const [showExtraAttachmentForm, setShowExtraAttachmentForm] = useState(false);
  const isSubmittingRef = useRef(false);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  // Admin / Teacher Homework Config Editor State
  const [localAssignment, setLocalAssignment] = useState<KtnHomeworkAssignment | null>(null);
  const [isEditingConfig, setIsEditingConfig] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [cfgAssigned, setCfgAssigned] = useState(true);
  const [cfgMandatory, setCfgMandatory] = useState(true);
  const [cfgTitle, setCfgTitle] = useState('');
  const [cfgInstructions, setCfgInstructions] = useState('');
  const [cfgRelatedPages, setCfgRelatedPages] = useState('');
  const [cfgAllowedTypes, setCfgAllowedTypes] = useState<Array<'audio' | 'image' | 'pdf' | 'video' | 'text'>>([
    'audio',
    'image',
    'pdf',
  ]);
  const [cfgMaxFiles, setCfgMaxFiles] = useState(5);
  const [cfgDeadline, setCfgDeadline] = useState('');
  const [cfgCriteria, setCfgCriteria] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const clearPreviewUrls = () => {
    for (const u of previewUrlsRef.current) {
      if (u.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    }
    previewUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      hwCompressAbortRef.current?.abort();
      clearPreviewUrls();
    };
  }, []);

  useEffect(() => {
    setSbtViewMode('auto');
    setActiveBookTab(preferredBookTab);
    const cached = getCachedHskLessonBundle(courseId, lessonNum);
    setLoadedBundle(cached);
    if (cached || !hasHskLessonBundle(courseId, lessonNum)) {
      setIsLoadingBundle(false);
    } else {
      let cancelled = false;
      setIsLoadingBundle(true);
      loadHskLessonBundle(courseId, lessonNum)
        .then((bundle) => {
          if (!cancelled) setLoadedBundle(bundle);
        })
        .catch(() => {
          if (!cancelled) setLoadedBundle(null);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingBundle(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [courseId, lessonNum, preferredBookTab, preferredBookNonce]);

  useEffect(() => {
    const cachedSgk = getCachedHskSgkBundle(courseId, lessonNum);
    setLoadedSgkBundle(cachedSgk);
    if (cachedSgk || !hasHskSgkBundle(courseId, lessonNum)) {
      setIsLoadingSgkBundle(false);
      return;
    }
    let cancelled = false;
    setIsLoadingSgkBundle(true);
    loadHskSgkBundle(courseId, lessonNum)
      .then((bundle) => {
        if (!cancelled) setLoadedSgkBundle(bundle);
      })
      .catch(() => {
        if (!cancelled) setLoadedSgkBundle(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSgkBundle(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, lessonNum]);

  useEffect(() => {
    const cachedMock = getCachedHskMockBundle(courseId, lessonNum);
    setLoadedMockBundle(cachedMock);
    if (cachedMock || !hasHskMockBundle(courseId, lessonNum)) {
      setIsLoadingMockBundle(false);
      return;
    }
    let cancelledMock = false;
    setIsLoadingMockBundle(true);
    loadHskMockBundle(courseId, lessonNum)
      .then((bundle) => {
        if (!cancelledMock) setLoadedMockBundle(bundle);
      })
      .catch(() => {
        if (!cancelledMock) setLoadedMockBundle(null);
      })
      .finally(() => {
        if (!cancelledMock) setIsLoadingMockBundle(false);
      });
    return () => {
      cancelledMock = true;
    };
  }, [courseId, lessonNum]);

  useEffect(() => {
    if (existingSubmission?.student_note) {
      setNote(existingSubmission.student_note);
    } else {
      try {
        setNote(localStorage.getItem(draftStorageKey) || '');
      } catch {
        setNote('');
      }
    }
    clearPreviewUrls();
    setSelectedFiles([]);
    setShowRecorder(false);
    setIsRecorderActive(false);
    setSubmitError(null);
    setUploadProgressPct(null);
    setIsRevising(false);
    setVoluntaryOpen(false);
    setSbtViewMode('auto');
    setShowExtraAttachmentForm(false);
    setLocalAssignment(null);
    setIsEditingConfig(false);
    setConfigError(null);
  }, [courseId, unitId, lessonNum, existingSubmission?.id, existingSubmission?.student_note, draftStorageKey]);

  const updateNoteWithDraft = (nextNote: string) => {
    setNote(nextNote);
    if (!existingSubmission || isRevising) {
      try {
        if (nextNote.trim()) {
          localStorage.setItem(draftStorageKey, nextNote.slice(0, MAX_HOMEWORK_DRAFT_LEN));
        } else {
          localStorage.removeItem(draftStorageKey);
        }
      } catch {
        // ignore storage quota errors
      }
    }
  };

  useEffect(() => {
    if (!isSubmitting && uploadProgressPct === null) return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isSubmitting, uploadProgressPct]);

  const effectiveAssignment: KtnHomeworkAssignment = localAssignment ||
    homeworkAssignment || {
      assigned: true,
      mandatory: true,
      title: tr(`Bài tập ${lessonTitle}`, `Homework: ${lessonTitle}`),
      instructions: tr(
        `Hoàn thành bài luyện tập của ${lessonTitle}: thu âm đọc bài khóa hoặc chụp ảnh vở viết / sách bài tập gửi giáo viên nhận xét.`,
        `Complete the practice for ${lessonTitle}: record yourself reading the lesson or upload photos of your notebook/workbook for teacher review.`
      ),
      relatedPages: null,
      allowedTypes: ['audio', 'image', 'pdf', 'text'],
      maxFiles: 5,
      deadline: null,
      completionCriteria: tr(
        'Nộp tệp thu âm rõ tiếng hoặc ảnh bài viết rõ nét.',
        'Submit a clear audio recording or sharp photos of your work.'
      ),
    };

  const isAssigned = effectiveAssignment.assigned !== false;
  const allowsTextOnly = Boolean(effectiveAssignment.allowedTypes?.includes('text'));
  const effectiveMaxFiles = Math.max(
    1,
    Math.min(10, Number(effectiveAssignment.maxFiles) || 5)
  );
  const status = existingSubmission?.status || 'not_submitted';

  const openConfigEditor = () => {
    setCfgAssigned(effectiveAssignment.assigned !== false);
    setCfgMandatory(effectiveAssignment.mandatory !== false);
    setCfgTitle(
      effectiveAssignment.title || tr(`Bài tập ${lessonTitle}`, `Homework: ${lessonTitle}`)
    );
    setCfgInstructions(effectiveAssignment.instructions || '');
    setCfgRelatedPages(effectiveAssignment.relatedPages || '');
    setCfgAllowedTypes(
      Array.isArray(effectiveAssignment.allowedTypes) && effectiveAssignment.allowedTypes.length > 0
        ? (effectiveAssignment.allowedTypes as Array<'audio' | 'image' | 'pdf' | 'video' | 'text'>)
        : ['audio', 'image', 'pdf', 'text']
    );
    setCfgMaxFiles(effectiveAssignment.maxFiles || 5);
    setCfgDeadline(effectiveAssignment.deadline || '');
    setCfgCriteria(effectiveAssignment.completionCriteria || '');
    setConfigError(null);
    setIsEditingConfig(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setConfigError(null);
    try {
      const res = await ktnApi.saveCourseHomeworkConfig({
        courseId,
        lessonNumber: lessonNum,
        unitId: unitId || null,
        assigned: cfgAssigned,
        mandatory: cfgAssigned ? cfgMandatory : false,
        title: cfgTitle.trim() || tr(`Bài tập ${lessonTitle}`, `Homework: ${lessonTitle}`),
        instructions: cfgInstructions.trim(),
        relatedPages: cfgRelatedPages.trim() || null,
        allowedTypes: cfgAllowedTypes.length > 0 ? cfgAllowedTypes : ['audio', 'image', 'pdf', 'text'],
        maxFiles: Math.max(1, Math.min(10, Number(cfgMaxFiles) || 5)),
        deadline: cfgDeadline.trim() || null,
        completionCriteria: cfgCriteria.trim() || null,
      });
      if (res.config) {
        setLocalAssignment(res.config);
        onHomeworkConfigSaved?.(res.config);
      }
      setIsEditingConfig(false);
    } catch (err) {
      if (isDemoMode) {
        const fallbackCfg: KtnHomeworkAssignment = {
          assigned: cfgAssigned,
          mandatory: cfgAssigned ? cfgMandatory : false,
          title: cfgTitle.trim() || tr(`Bài tập ${lessonTitle}`, `Homework: ${lessonTitle}`),
          instructions: cfgInstructions.trim(),
          relatedPages: cfgRelatedPages.trim() || null,
          allowedTypes: cfgAllowedTypes.length > 0 ? cfgAllowedTypes : ['audio', 'image', 'pdf', 'text'],
          maxFiles: Math.max(1, Math.min(10, Number(cfgMaxFiles) || 5)),
          deadline: cfgDeadline.trim() || null,
          completionCriteria: cfgCriteria.trim() || null,
        };
        setLocalAssignment(fallbackCfg);
        onHomeworkConfigSaved?.(fallbackCfg);
        setIsEditingConfig(false);
      } else {
        setConfigError(
          err instanceof Error
            ? err.message
            : tr(
                'Không thể lưu cài đặt bài tập. Vui lòng thử lại.',
                'Unable to save homework settings. Please try again.'
              )
        );
      }
    } finally {
      setIsSavingConfig(false);
    }
  };

  const attachVoiceRecording = (blob: Blob, durationSec: number, previewUrl: string) => {
    const cleanMime = normalizeAudioMimeType(blob.type);
    const ext = getAudioExtensionFromMime(cleanMime);
    const cleanCoursePrefix = courseId.slice(0, 6);
    const fileName = `ThuAm-${cleanCoursePrefix}-Bai${lessonNum}-${durationSec}s.${ext}`;
    const normalizedFile = new File([blob], fileName, { type: cleanMime });
    const maxAllowed = effectiveMaxFiles;
    const ownedPreviewUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(normalizedFile)
        : previewUrl;
    if (ownedPreviewUrl) previewUrlsRef.current.add(ownedPreviewUrl);
    setSelectedFiles((prev) => {
      for (const oldItem of prev) {
        if (oldItem.isVoiceRecording && oldItem.previewUrl && oldItem.previewUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(oldItem.previewUrl);
          } catch {
            // ignore
          }
          previewUrlsRef.current.delete(oldItem.previewUrl);
        }
      }
      return [
        {
          blob: normalizedFile,
          name: fileName,
          size: normalizedFile.size,
          mimeType: cleanMime,
          previewUrl: ownedPreviewUrl,
          isVoiceRecording: true,
        },
        ...prev.filter((f) => !f.isVoiceRecording).slice(0, maxAllowed - 1),
      ];
    });
    setSubmitError(null);
  };

  const processPickedFiles = async (picked: File[]) => {
    if (picked.length === 0) return;

    const maxAllowed = effectiveMaxFiles;
    const nextItems: Array<{
      blob: File | Blob;
      name: string;
      size: number;
      mimeType: string;
      previewUrl?: string;
    }> = [];
    const skippedReasons: string[] = [];

    for (const rawFile of picked) {
      if (rawFile.size <= 0) {
        skippedReasons.push(
          tr(
            `"${rawFile.name}" bị rỗng (0 byte).`,
            `"${rawFile.name}" is empty (0 bytes).`
          )
        );
        continue;
      }

      let processedFile: File = rawFile;
      if (isVideoFile(rawFile)) {
        if (rawFile.size > MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES) {
          skippedReasons.push(
            tr(
              `"${rawFile.name}" vượt quá giới hạn tối đa 500MB (nên tải lên Google Drive / VooV Cloud rồi dán link).`,
              `"${rawFile.name}" exceeds 500MB limit (please upload to Google Drive / VooV Cloud and paste the link).`
            )
          );
          continue;
        }
        const meta = await probeVideoMetadata(rawFile);
        const dur = meta?.durationSec ?? null;
        if (dur !== null && dur > LONG_VIDEO_DURATION_SEC) {
          skippedReasons.push(
            tr(
              `"${rawFile.name}" dài ${formatVideoDuration(dur)} (> 30 phút, nên đăng Google Drive / VooV Cloud rồi gửi link).`,
              `"${rawFile.name}" is ${formatVideoDuration(dur)} (> 30 min, please upload to Google Drive / VooV Cloud and share the link).`
            )
          );
          continue;
        }
        if (
          rawFile.size > AUTO_COMPRESS_VIDEO_MIN_BYTES &&
          (dur === null || dur <= AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC)
        ) {
          hwCompressAbortRef.current?.abort();
          const ac = new AbortController();
          hwCompressAbortRef.current = ac;
          setHwCompressStatus({ fileName: rawFile.name, percent: 1, rawSizeBytes: rawFile.size });
          const compRes = await compressShortVideoIfNeeded(rawFile, {
            signal: ac.signal,
            onProgress: (pct) => setHwCompressStatus({ fileName: rawFile.name, percent: pct, rawSizeBytes: rawFile.size }),
          });
          if (hwCompressAbortRef.current === ac) hwCompressAbortRef.current = null;
          setHwCompressStatus(null);
          processedFile = compRes.file;
        }
      }

      if (!isVideoFile(processedFile)) {
        const imgRes = await compressImageIfNeeded(processedFile, { minBytes: 500 * 1024 });
        processedFile = imgRes.file;
      }

      const cleanMimeCheck = (processedFile.type || '').split(';')[0].trim().toLowerCase();
      const isImgCheck = cleanMimeCheck.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(processedFile.name);
      const isAudCheck = !isVideoFile(processedFile) && (cleanMimeCheck.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac)$/i.test(processedFile.name));
      if (isImgCheck && processedFile.size > 25 * 1024 * 1024) {
        skippedReasons.push(
          tr(
            `Ảnh "${rawFile.name}" vượt quá giới hạn 25MB/ảnh sau xử lý.`,
            `Image "${rawFile.name}" exceeds the 25MB limit.`
          )
        );
        continue;
      }
      if (isAudCheck && processedFile.size > 50 * 1024 * 1024) {
        skippedReasons.push(
          tr(
            `Tệp âm thanh "${rawFile.name}" vượt quá giới hạn 50MB.`,
            `Audio "${rawFile.name}" exceeds the 50MB limit.`
          )
        );
        continue;
      }
      const isVidCheck = isVideoFile(processedFile);
      const maxSizeMb = isVidCheck ? 95 : 100;
      if (processedFile.size > maxSizeMb * 1024 * 1024) {
        skippedReasons.push(
          tr(
            isVidCheck
              ? `Video "${rawFile.name}" vượt quá giới hạn 95MB.`
              : `Tệp "${rawFile.name}" vượt quá giới hạn 100MB.`,
            isVidCheck
              ? `Video "${rawFile.name}" exceeds the 95MB limit.`
              : `File "${rawFile.name}" exceeds the 100MB limit.`
          )
        );
        continue;
      }

      const safePickedName =
        String(processedFile.name || rawFile.name || 'bai-tap')
          .replace(/\.{2,}/g, '.')
          .trim() || 'bai-tap';
      if (
        processedFile === rawFile &&
        processedFile.size <= 25 * 1024 * 1024 &&
        typeof processedFile.arrayBuffer === 'function'
      ) {
        try {
          const snapshotBuf = await processedFile.arrayBuffer();
          if (!snapshotBuf || snapshotBuf.byteLength <= 0) {
            skippedReasons.push(
              tr(
                `Tệp "${rawFile.name}" chưa tải xong về thiết bị (0 byte). Em vui lòng lưu tệp về máy rồi chọn lại.`,
                `File "${rawFile.name}" could not be read (0 bytes). Please download it locally and re-select.`
              )
            );
            continue;
          }
          processedFile = new File([snapshotBuf], safePickedName, {
            type: processedFile.type || '',
            lastModified: processedFile.lastModified || Date.now(),
          });
        } catch {
          skippedReasons.push(
            tr(
              `Không đọc được tệp "${rawFile.name}" trên thiết bị (có thể tệp đang nằm trên đám mây chưa tải về máy). Em vui lòng lưu tệp về máy rồi chọn lại.`,
              `Unable to read "${rawFile.name}" from device storage. Please save it locally and try again.`
            )
          );
          continue;
        }
      }

      const cleanMime = (processedFile.type || 'application/octet-stream').split(';')[0].trim();
      const isPreviewable = cleanMime.startsWith('audio/') || cleanMime.startsWith('image/');
      const previewUrl =
        isPreviewable && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(processedFile)
          : undefined;
      if (previewUrl) previewUrlsRef.current.add(previewUrl);
      nextItems.push({
        blob: processedFile,
        name: safePickedName,
        size: processedFile.size,
        mimeType: cleanMime,
        previewUrl,
      });
    }

    const totalAfterAdd = selectedFiles.length + nextItems.length;
    if (nextItems.length > 0) {
      setSelectedFiles((prev) => [...prev, ...nextItems].slice(0, maxAllowed));
      if (totalAfterAdd > maxAllowed) {
        skippedReasons.push(
          tr(
            `Chỉ giữ tối đa ${maxAllowed} tệp đính kèm.`,
            `Only up to ${maxAllowed} files can be attached.`
          )
        );
      }
    }

    if (skippedReasons.length > 0) {
      setSubmitError(
        tr(
          `Một số tệp không hợp lệ đã bị bỏ qua: ${skippedReasons.join(' ')}`,
          `Some invalid files were skipped: ${skippedReasons.join(' ')}`
        )
      );
    } else {
      setSubmitError(null);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    await processPickedFiles(picked);
  };

  const removeSelectedFileAt = (idx: number) => {
    setSelectedFiles((prev) => {
      const removed = prev[idx];
      if (removed?.previewUrl && removed.previewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(removed.previewUrl);
        } catch {
          // ignore
        }
        previewUrlsRef.current.delete(removed.previewUrl);
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const clearDraftAndSelectedFiles = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    clearPreviewUrls();
    setSelectedFiles([]);
    setShowRecorder(false);
    setIsRecorderActive(false);
    setIsRevising(false);
    setVoluntaryOpen(false);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting) return;
    if (isStaffPreview) {
      setSubmitError(
        tr(
          'Chế độ Giáo viên xem thử — không ghi nhận nộp BTVN học viên',
          'Teacher preview mode — student homework submission is disabled'
        )
      );
      return;
    }
    setSubmitError(null);

    const fileToUpload = selectedFile?.blob || null;
    const fileNameToUpload = selectedFile?.name || '';

    // Block submission if student is actively recording (even if note is non-empty!)
    if (showRecorder && (isRecorderActive || !fileToUpload)) {
      setSubmitError(
        tr(
          'Em đang mở khung thu âm. Vui lòng bấm "Dừng thu" để hoàn tất bản thu trước khi bấm Nộp bài tập.',
          'The recorder is open. Please click "Stop Recording" to finalize your audio before submitting.'
        )
      );
      return;
    }

    // Phase 5.1: NEVER create fake WAV from text note!
    if (!fileToUpload) {
      if (allowsTextOnly && note.trim()) {
        isSubmittingRef.current = true;
        try {
          await onSubmitHomework({
            file: null,
            fileName: '',
            files: [],
            note: note.trim(),
            submissionMode: 'text',
            textAnswer: note.trim(),
          });
          clearDraftAndSelectedFiles();
        } catch (err) {
          setSubmitError(
            err instanceof Error
              ? err.message
              : tr(
                  'Chưa nộp được câu trả lời. Vui lòng kiểm tra kết nối và thử lại.',
                  'Unable to submit your answer. Please check your connection and try again.'
                )
          );
        } finally {
          isSubmittingRef.current = false;
          setUploadProgressPct(null);
        }
        return;
      }

      setSubmitError(
        tr(
          'Vui lòng thu âm giọng đọc hoặc chọn tệp bài làm thật (ảnh vở viết, âm thanh, PDF) trước khi nhấn Nộp bài.',
          'Please record your reading or select an actual file (notebook photo, audio, PDF) before submitting.'
        )
      );
      return;
    }

    isSubmittingRef.current = true;
    setUploadProgressPct(5);
    try {
      await onSubmitHomework({
        file: fileToUpload,
        fileName: fileNameToUpload,
        files: selectedFiles.map((f) => ({ blob: f.blob, name: f.name })),
        note: note.trim() || tr(`Nộp bài tập ${lessonTitle}`, `Homework submission: ${lessonTitle}`),
        submissionMode: 'file',
        onProgress: (pct) => setUploadProgressPct(pct),
      });
      clearDraftAndSelectedFiles();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : tr(
              'Chưa nộp được bài tập do lỗi kết nối. Tệp/bản thu âm của em vẫn được giữ nguyên trên máy để thử lại.',
              'Could not submit homework due to a connection error. Your file/recording is preserved locally so you can retry.'
            )
      );
    } finally {
      isSubmittingRef.current = false;
      setUploadProgressPct(null);
    }
  };

  const renderStatusBadge = () => {
    if (status === 'graded') {
      const hasNumericScore =
        typeof existingSubmission?.score === 'number' &&
        Number.isFinite(existingSubmission.score);
      return (
        <span
          data-testid="homework-status-graded"
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900"
        >
          <Award className="h-4 w-4 text-emerald-700" />
          {hasNumericScore
            ? `${tr('Đã chấm điểm:', 'Graded:')} ${existingSubmission.score}/10`
            : tr('Đã chấm', 'Graded')}
        </span>
      );
    }
    if (status === 'revision_requested') {
      return (
        <span
          data-testid="homework-status-revision"
          className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-900"
        >
          <AlertCircle className="h-3.5 w-3.5 text-red-700" />
          {tr('Cần bổ sung', 'Revision')}
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span
          data-testid="homework-status-submitted"
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-900"
        >
          <Clock className="h-3.5 w-3.5 text-blue-700" />
          {tr('Chờ chấm', 'Pending')}
        </span>
      );
    }
    if (!isAssigned) {
      return (
        <span
          data-testid="homework-status-optional"
          className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700"
        >
          {tr('Tự luyện', 'Optional')}
        </span>
      );
    }
    return (
      <span
        data-testid="homework-status-unsubmitted"
        className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-700" />
        {tr('Chưa nộp', 'Not submitted')}
      </span>
    );
  };

  const rolloutFlags = getWorkbookRolloutFlags();
  const isOverlayCourseAllowed = isCourseOverlayEnabled(courseId, rolloutFlags);
  const activeBundleKey = `${String(courseId || '').trim().toLowerCase()}:${Number(lessonNum) || 0}`;
  const matchedBundle = loadedBundle?.key === activeBundleKey ? loadedBundle : null;
  const matchedSgkBundle = loadedSgkBundle?.key === `sgk:${activeBundleKey}` ? loadedSgkBundle : null;
  const matchedMockBundle = loadedMockBundle?.key === `mock:${activeBundleKey}` ? loadedMockBundle : null;
  const hasInteractiveSgk = Boolean(
    rolloutFlags.enableSgkInteractiveReader &&
      sgkMaterial?.url &&
      hasHskSgkBundle(courseId, lessonNum)
  );
  const hasInteractiveMock = Boolean(
    isOverlayCourseAllowed &&
      sbtMaterial?.url &&
      hasHskMockBundle(courseId, lessonNum)
  );
  const rawOverlayConfig = matchedBundle?.overlay ?? null;
  const pdfOverlayConfig = isOverlayCourseAllowed ? rawOverlayConfig : null;
  const interactiveWorksheet = matchedBundle?.worksheet ?? null;
  const isCardModeSupported = canRenderCardMode(interactiveWorksheet);
  const resolvedMode: 'overlay' | 'worksheet' | 'pdf' = (() => {
    if (sbtViewMode === 'overlay' && pdfOverlayConfig && sbtMaterial?.url) return 'overlay';
    if (sbtViewMode === 'worksheet' && interactiveWorksheet && isCardModeSupported) {
      return 'worksheet';
    }
    if (sbtViewMode === 'pdf') return 'pdf';
    if (pdfOverlayConfig && sbtMaterial?.url) return 'overlay';
    if (interactiveWorksheet && isOverlayCourseAllowed && isCardModeSupported) {
      return 'worksheet';
    }
    return 'pdf';
  })();
  const isUsingInteractiveWorksheet = Boolean(
    isAssigned && (resolvedMode === 'overlay' || resolvedMode === 'worksheet')
  );

  const showSubmissionForm =
    (isAssigned || voluntaryOpen) &&
    (status === 'not_submitted' || status === 'revision_requested' || isRevising);

  const rawSubmittedFileUrl = existingSubmission?.file_url || '';
  const submittedFileUrl = rawSubmittedFileUrl
    ? resolveUploadedMediaUrl(rawSubmittedFileUrl)
    : '';
  const isSubmittedAudio =
    Boolean(submittedFileUrl) &&
    (String(existingSubmission?.file_type || '').startsWith('audio/') ||
      /\.(wav|mp3|m4a|webm|ogg)(\?|$)/i.test(rawSubmittedFileUrl) ||
      /\.(wav|mp3|m4a|webm|ogg)(\?|$)/i.test(submittedFileUrl));
  const isSubmittedImage =
    Boolean(submittedFileUrl) &&
    (String(existingSubmission?.file_type || '').startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)(\?|$)/i.test(rawSubmittedFileUrl) ||
      /\.(png|jpe?g|webp|gif)(\?|$)/i.test(submittedFileUrl));

  const sbtQuestionCount = interactiveWorksheet
    ? interactiveWorksheet.sections.reduce((sum, sec) => sum + sec.questions.length, 0)
    : 0;
  const cleanCourseId = String(courseId || '').trim().toLowerCase();
  const isHsk2Course = cleanCourseId === HSK2_COURSE_ID;
  const isHsk3Course = cleanCourseId === HSK3_COURSE_ID;
  const mockQuestionCount = matchedMockBundle
    ? matchedMockBundle.worksheet.sections.reduce((sum, sec) => sum + sec.questions.length, 0)
    : isHsk3Course
    ? 70
    : isHsk2Course
    ? 60
    : 40;

  return (
    <div
      data-testid="homework-submission-panel"
      className="rounded-2xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-stone-100 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-red-800">
              {tr('Bài tập', 'Homework')} • {classCode || tr('Khóa học Video', 'Video Course')}
            </span>
            {isAssigned && effectiveAssignment.mandatory !== false && (
              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                {tr('Bắt buộc', 'Required')}
              </span>
            )}
          </div>
          <h3
            className={`mt-0.5 font-display text-sm font-bold text-stone-900 sm:text-base ${
              !isAssigned || !effectiveAssignment.title || effectiveAssignment.title === lessonTitle
                ? 'hidden sm:block'
                : ''
            }`}
          >
            {isAssigned ? effectiveAssignment.title || lessonTitle : lessonTitle}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {renderStatusBadge()}
          {canManageHomeworkConfig && (
            <button
              type="button"
              data-testid="homework-config-edit-btn"
              onClick={openConfigEditor}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>{tr('Cài đặt bài tập', 'Homework Settings')}</span>
            </button>
          )}
        </div>
      </div>

      {isStaffPreview && (
        <div
          data-testid="homework-staff-preview-notice"
          className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
        >
          {tr(
            'Chế độ Giáo viên xem thử — không ghi nhận nộp BTVN học viên',
            'Teacher preview mode — student homework submission is disabled'
          )}
        </div>
      )}

      {/* Admin / Teacher Inline Homework Config Editor */}
      {isEditingConfig && (
        <form
          data-testid="homework-config-editor-form"
          onSubmit={handleSaveConfig}
          className="mt-3 space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-xs"
        >
          <div className="flex items-center justify-between border-b border-amber-200 pb-2">
            <span className="font-bold text-amber-950">
              {tr(
                'Thiết lập yêu cầu bài tập cho bài học này',
                'Configure homework requirements for this lesson'
              )}
            </span>
            <button
              type="button"
              onClick={() => setIsEditingConfig(false)}
              className="rounded p-1 text-stone-500 hover:bg-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
              <input
                type="checkbox"
                checked={cfgAssigned}
                onChange={(e) => setCfgAssigned(e.target.checked)}
                className="rounded border-stone-300 text-red-800"
              />
              {tr('Có giao bài tập cần nộp', 'Require homework submission')}
            </label>

            {cfgAssigned && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
                <input
                  type="checkbox"
                  checked={cfgMandatory}
                  onChange={(e) => setCfgMandatory(e.target.checked)}
                  className="rounded border-stone-300 text-red-800"
                />
                {tr('Bài tập bắt buộc', 'Mandatory homework')}
              </label>
            )}
          </div>

          <div>
            <label className="block font-bold text-stone-800">
              {tr('Tên bài tập:', 'Homework title:')}
            </label>
            <input
              type="text"
              data-testid="homework-config-title-input"
              value={cfgTitle}
              onChange={(e) => setCfgTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-stone-800">
              {tr('Hướng dẫn / Yêu cầu cụ thể:', 'Instructions / Specific requirements:')}
            </label>
            <textarea
              rows={3}
              data-testid="homework-config-instructions-input"
              value={cfgInstructions}
              onChange={(e) => setCfgInstructions(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <label className="block font-bold text-stone-800">
                {tr('Trang SGK/SBT liên quan:', 'Textbook/Workbook pages:')}
              </label>
              <input
                type="text"
                value={cfgRelatedPages}
                onChange={(e) => setCfgRelatedPages(e.target.value)}
                placeholder={tr('VD: SGK trang 17 • SBT trang 11', 'e.g. TB p.17 • WB p.11')}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-800">
                {tr('Số file tối đa:', 'Max files:')}
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={cfgMaxFiles}
                onChange={(e) => setCfgMaxFiles(Number(e.target.value) || 5)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-800">
                {tr('Hạn nộp (tùy chọn):', 'Deadline (optional):')}
              </label>
              <input
                type="text"
                value={cfgDeadline}
                onChange={(e) => setCfgDeadline(e.target.value)}
                placeholder={tr('VD: Trước buổi học tiếp theo', 'e.g. Before next class')}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <span className="block font-bold text-stone-800">
              {tr('Hình thức nộp được phép:', 'Allowed submission formats:')}
            </span>
            <div className="mt-1 flex flex-wrap gap-2">
              {(['audio', 'image', 'pdf', 'video', 'text'] as const).map((t) => (
                <label
                  key={t}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1"
                >
                  <input
                    type="checkbox"
                    checked={cfgAllowedTypes.includes(t)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCfgAllowedTypes((prev) => Array.from(new Set([...prev, t])));
                      } else {
                        setCfgAllowedTypes((prev) => prev.filter((x) => x !== t));
                      }
                    }}
                  />
                  <span>{allowedTypeLabels[t]}</span>
                </label>
              ))}
            </div>
          </div>

          {configError && (
            <div
              data-testid="homework-config-error"
              className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 text-xs font-semibold text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{configError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsEditingConfig(false)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-stone-700"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="homework-config-save-btn"
              disabled={isSavingConfig}
              className="rounded-lg bg-red-800 px-3.5 py-1.5 font-bold text-white hover:bg-red-900"
            >
              {isSavingConfig
                ? tr('Đang lưu...', 'Saving...')
                : tr('Lưu yêu cầu bài tập', 'Save Homework Settings')}
            </button>
          </div>
        </form>
      )}

      {/* Top Compact Status Banner for Interactive Worksheet when already submitted/graded */}
      {existingSubmission && isUsingInteractiveWorksheet && (() => {
        const linkedForumQId = String(
          existingSubmission.workbook_answers?._forumQuestionId || ''
        ).trim();
        const isCourseForumSub = !String(courseId || '').toUpperCase().startsWith('CLASS_');
        return (
        <div
          data-testid="homework-top-submitted-banner"
          className={`mt-3 flex flex-col gap-2 rounded-xl border px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between ${
            status === 'graded'
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
              : status === 'revision_requested'
              ? 'border-red-200 bg-red-50/80 text-red-950'
              : 'border-sky-200 bg-sky-50/80 text-sky-950'
          }`}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-1">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="font-bold">
              {status === 'graded'
                ? typeof existingSubmission.score === 'number' &&
                  Number.isFinite(existingSubmission.score)
                  ? tr(
                      `Đã chấm điểm: ${existingSubmission.score}/10`,
                      `Graded: ${existingSubmission.score}/10`
                    )
                  : tr('Đã chấm', 'Graded')
                : status === 'revision_requested'
                ? tr('Giáo viên nhắc cần sửa và nộp lại', 'Teacher requested revision')
                : isCourseForumSub
                ? tr(
                    `Đã đăng lên Diễn đàn (Bài tập) lúc ${formatChatTimestamp(existingSubmission.submitted_at)} · Chờ thầy/cô chấm`,
                    `Posted to Forum (Homework) at ${formatChatTimestamp(existingSubmission.submitted_at)} · Waiting for teacher grading`
                  )
                : tr(
                    `Đã nộp bài lúc ${formatChatTimestamp(existingSubmission.submitted_at)} · Chờ giáo viên chấm`,
                    `Submitted ${formatChatTimestamp(existingSubmission.submitted_at)} · Pending review`
                  )}
            </span>
            {existingSubmission.teacher_feedback && (
              <span className="truncate font-medium opacity-85">
                — {existingSubmission.teacher_feedback}
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {isCourseForumSub && onOpenForumQuestion && (
              <button
                type="button"
                data-testid="homework-open-forum-btn"
                onClick={() => onOpenForumQuestion(linkedForumQId || undefined)}
                className="inline-flex min-h-[30px] items-center rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-50"
              >
                {tr('Xem trên Diễn đàn →', 'View in Forum →')}
              </button>
            )}
            <button
              type="button"
              data-testid="homework-scroll-to-summary-btn"
              onClick={() => {
                document
                  .querySelector('[data-testid="homework-submitted-summary-card"]')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="min-h-[30px] shrink-0 rounded-lg border border-current/20 bg-white/80 px-2.5 py-1 text-[11px] font-bold hover:bg-white"
            >
              {tr('Xem bài đã nộp ↓', 'View submission ↓')}
            </button>
          </div>
        </div>
        );
      })()}

      {submitError && isUsingInteractiveWorksheet && !showExtraAttachmentForm && resolvedMode === 'worksheet' && (
        <div
          data-testid="homework-submit-error"
          role="alert"
          className="mt-2.5 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-medium text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Case 1 vs Case 2 Requirements Section */}
      {isAssigned ? (
        <div
          data-testid="homework-requirements-card"
          className="mt-3"
        >
          {(localAssignment ||
            effectiveAssignment.updatedBy ||
            (!effectiveAssignment.structuredTasks?.length && !sbtMaterial?.url && !interactiveWorksheet)) && (
            <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-3 text-xs">
              <p className="font-bold text-stone-900">
                {tr('Yêu cầu bài tập:', 'Instructions:')}
              </p>
              <p
                data-testid="homework-instructions-text"
                className="mt-1 whitespace-pre-line leading-relaxed text-stone-700"
              >
                {effectiveAssignment.instructions}
              </p>
            </div>
          )}

          {(hasInteractiveSgk || hasInteractiveMock) && (
            <div
              data-testid="book-mode-switcher"
              className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 p-1.5"
            >
              <button
                type="button"
                data-testid="switch-book-sbt-btn"
                onClick={() => setActiveBookTab('sbt')}
                className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  activeBookTab === 'sbt'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'bg-white text-stone-700 hover:bg-red-50 hover:text-red-900'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>
                  {sbtQuestionCount > 0
                    ? tr(`Làm bài tập · ${sbtQuestionCount} câu`, `Do workbook · ${sbtQuestionCount} Qs`)
                    : tr('Làm bài tập', 'Do workbook')}
                </span>
              </button>
              {hasInteractiveMock && (
                <button
                  type="button"
                  data-testid="switch-book-mock-btn"
                  onClick={() => setActiveBookTab('mock')}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                    activeBookTab === 'mock'
                      ? 'bg-red-800 text-white shadow-2xs'
                      : 'bg-white text-stone-700 hover:bg-red-50 hover:text-red-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    {tr(`Đề thi thử cuối khóa (${mockQuestionCount} câu)`, `Final mock exam (${mockQuestionCount} Qs)`)}
                  </span>
                </button>
              )}
              {hasInteractiveSgk && (
                <button
                  type="button"
                  data-testid="switch-book-sgk-btn"
                  onClick={() => setActiveBookTab('sgk')}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                    activeBookTab === 'sgk'
                      ? 'bg-red-800 text-white shadow-2xs'
                      : 'bg-white text-stone-700 hover:bg-red-50 hover:text-red-900'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{tr('Đọc giáo trình nghe theo dòng (SGK)', 'Read textbook with line-by-line audio')}</span>
                </button>
              )}
            </div>
          )}

          {hasInteractiveMock && activeBookTab === 'mock' ? (
            isLoadingMockBundle && !matchedMockBundle ? (
              <div
                data-testid="hsk-mock-bundle-loading"
                className="mt-3 flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-xs font-semibold text-stone-700"
              >
                <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                <span>
                  {tr(
                    `Đang tải đề thi thử ${mockQuestionCount} câu & file nghe...`,
                    `Loading ${mockQuestionCount}-question mock exam & audio...`
                  )}
                </span>
              </div>
            ) : matchedMockBundle &&
              mockViewMode === 'worksheet' &&
              canRenderCardMode(matchedMockBundle.worksheet) ? (
              <div className="space-y-2">
                {sbtMaterial?.url && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="switch-to-overlay-btn"
                      onClick={() => setMockViewMode('overlay')}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{tr('Quay lại làm trực tiếp trên trang sách', 'Back to interactive book page')}</span>
                    </button>
                  </div>
                )}
                <InteractiveSbtWorksheet
                  key={`mock-ws:${activeBundleKey}`}
                  worksheet={matchedMockBundle.worksheet}
                  audioTracks={audioTracks}
                  isSubmitting={isSubmitting}
                  onSwitchToPdfMode={sbtMaterial?.url ? () => setMockViewMode('overlay') : undefined}
                  onAskInForum={onAskInForum}
                  onSubmitWorksheetResult={async (summaryText, structuredAnswers) => {
                    setSubmitError(null);
                    try {
                      await onSubmitHomework({
                        submissionMode: 'text',
                        textAnswer: summaryText,
                        note: summaryText,
                        workbookAnswers: structuredAnswers ? { ...structuredAnswers, bookTab: 'mock' } : undefined,
                      });
                    } catch (err) {
                      setSubmitError(
                        err instanceof Error
                          ? err.message
                          : tr('Chưa nộp được bài tập. Vui lòng thử lại.', 'Could not submit homework. Please try again.')
                      );
                      throw err;
                    }
                  }}
                />
              </div>
            ) : matchedMockBundle && sbtMaterial?.url ? (
              <InteractivePdfOverlayWorkbook
                key={`mock:${activeBundleKey}`}
                overlayConfig={matchedMockBundle.overlay}
                worksheet={matchedMockBundle.worksheet}
                sbtMaterial={sbtMaterial}
                audioTracks={audioTracks}
                audioCategoryFilter="mp3_sbt"
                rolloutFlags={rolloutFlags}
                user={user}
                isSubmitting={isSubmitting}
                submittedAt={existingSubmission?.submitted_at || null}
                submitError={submitError}
                attachedFiles={selectedFiles}
                onPickPhotoFiles={(files) => {
                  void processPickedFiles(Array.from(files));
                }}
                onAttachVoiceRecording={attachVoiceRecording}
                onRemoveAttachedFile={removeSelectedFileAt}
                onOpenFullPdf={onOpenFullPdf}
                onSwitchToCardMode={
                  canRenderCardMode(matchedMockBundle.worksheet)
                    ? () => setMockViewMode('worksheet')
                    : undefined
                }
                onAskInForum={onAskInForum}
                onSubmitWorksheetResult={async (summaryText, structuredAnswers) => {
                  setSubmitError(null);
                  const wbPayload = structuredAnswers ? { ...structuredAnswers, bookTab: 'mock' } : undefined;
                  try {
                    if (selectedFiles.length > 0) {
                      await onSubmitHomework({
                        submissionMode: 'file',
                        files: selectedFiles.map((f) => ({ blob: f.blob, name: f.name })),
                        file: selectedFiles[0].blob,
                        fileName: selectedFiles[0].name,
                        note: summaryText,
                        textAnswer: summaryText,
                        workbookAnswers: wbPayload,
                      });
                      clearPreviewUrls();
                      setSelectedFiles([]);
                    } else {
                      await onSubmitHomework({
                        submissionMode: 'text',
                        textAnswer: summaryText,
                        note: summaryText,
                        workbookAnswers: wbPayload,
                      });
                    }
                  } catch (err) {
                    setSubmitError(
                      err instanceof Error
                        ? err.message
                        : tr('Chưa nộp được bài tập. Vui lòng thử lại.', 'Could not submit homework. Please try again.')
                    );
                    throw err;
                  }
                }}
              />
            ) : null
          ) : hasInteractiveSgk && activeBookTab === 'sgk' ? (
            isLoadingSgkBundle && !matchedSgkBundle ? (
              <div
                data-testid="hsk-sgk-bundle-loading"
                className="mt-3 flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-xs font-semibold text-stone-700"
              >
                <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                <span>{tr('Đang mở giáo trình luyện nghe theo dòng...', 'Opening textbook with line-by-line audio...')}</span>
              </div>
            ) : matchedSgkBundle && sgkMaterial?.url ? (
              <InteractivePdfOverlayWorkbook
                key={`sgk:${activeBundleKey}`}
                overlayConfig={matchedSgkBundle.overlay}
                worksheet={matchedSgkBundle.worksheet}
                sbtMaterial={sgkMaterial}
                audioTracks={audioTracks}
                audioCategoryFilter="mp3_sgk"
                rolloutFlags={rolloutFlags}
                hideSubmitBar={
                  !(matchedSgkBundle.worksheet?.sections || []).some(
                    (sec) => Array.isArray(sec.questions) && sec.questions.length > 0
                  )
                }
                user={user}
                isSubmitting={isSubmitting}
                submittedAt={existingSubmission?.submitted_at || null}
                submitError={submitError}
                onOpenFullPdf={onOpenFullPdf}
                onAskInForum={onAskInForum}
                onSubmitWorksheetResult={async (summaryText, structuredAnswers) => {
                  setSubmitError(null);
                  try {
                    await onSubmitHomework({
                      submissionMode: 'text',
                      textAnswer: summaryText,
                      note: summaryText,
                      workbookAnswers: structuredAnswers
                        ? { ...structuredAnswers, bookTab: 'sgk' }
                        : { bookTab: 'sgk' },
                    });
                  } catch (err) {
                    setSubmitError(
                      err instanceof Error
                        ? err.message
                        : tr('Chưa nộp được bài tập. Vui lòng thử lại.', 'Could not submit homework. Please try again.')
                    );
                    throw err;
                  }
                }}
              />
            ) : null
          ) : isLoadingBundle && !pdfOverlayConfig && !interactiveWorksheet ? (
            <div
              data-testid="hsk-bundle-loading"
              className="mt-3 flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-xs font-semibold text-stone-700"
            >
              <Loader2 className="h-4 w-4 animate-spin text-red-800" />
              <span>{tr('Đang tải bài tập tương tác và âm thanh từng câu...', 'Loading interactive workbook and question audio...')}</span>
            </div>
          ) : resolvedMode === 'overlay' && pdfOverlayConfig && sbtMaterial?.url ? (
            <InteractivePdfOverlayWorkbook
              key={activeBundleKey}
              overlayConfig={pdfOverlayConfig}
              worksheet={interactiveWorksheet}
              sbtMaterial={sbtMaterial}
              audioTracks={audioTracks}
              audioCategoryFilter="mp3_sbt"
              rolloutFlags={rolloutFlags}
              user={user}
              isSubmitting={isSubmitting}
              submittedAt={existingSubmission?.submitted_at || null}
              submitError={submitError}
              attachedFiles={selectedFiles}
              onPickPhotoFiles={(files) => {
                void processPickedFiles(Array.from(files));
              }}
              onAttachVoiceRecording={attachVoiceRecording}
              onRemoveAttachedFile={removeSelectedFileAt}
              onOpenFullPdf={onOpenFullPdf}
              onSwitchToCardMode={
                isCardModeSupported
                  ? () => setSbtViewMode('worksheet')
                  : undefined
              }
              onAskInForum={onAskInForum}
              onSubmitWorksheetResult={async (summaryText, structuredAnswers) => {
                setSubmitError(null);
                const wbPayload = structuredAnswers ? { ...structuredAnswers, bookTab: 'sbt' } : undefined;
                try {
                  if (selectedFiles.length > 0) {
                    await onSubmitHomework({
                      submissionMode: 'file',
                      files: selectedFiles.map((f) => ({ blob: f.blob, name: f.name })),
                      file: selectedFiles[0].blob,
                      fileName: selectedFiles[0].name,
                      note: summaryText,
                      textAnswer: summaryText,
                      workbookAnswers: wbPayload,
                    });
                    clearPreviewUrls();
                    setSelectedFiles([]);
                  } else {
                    await onSubmitHomework({
                      submissionMode: 'text',
                      textAnswer: summaryText,
                      note: summaryText,
                      workbookAnswers: wbPayload,
                    });
                  }
                } catch (err) {
                  setSubmitError(
                    err instanceof Error
                      ? err.message
                      : tr('Chưa nộp được bài tập. Vui lòng thử lại.', 'Could not submit homework. Please try again.')
                  );
                  throw err;
                }
              }}
            />
          ) : resolvedMode === 'worksheet' && interactiveWorksheet ? (
            <div className="space-y-2">
              {pdfOverlayConfig && sbtMaterial?.url && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="switch-to-overlay-btn"
                    onClick={() => setSbtViewMode('overlay')}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{tr('Quay lại làm trực tiếp trên trang sách', 'Back to interactive book page')}</span>
                  </button>
                </div>
              )}
              <InteractiveSbtWorksheet
                key={activeBundleKey}
                worksheet={interactiveWorksheet}
                audioTracks={audioTracks}
                isSubmitting={isSubmitting}
                onSwitchToPdfMode={() => setSbtViewMode('pdf')}
                onAskInForum={onAskInForum}
                onSubmitWorksheetResult={async (summaryText, structuredAnswers) => {
                  setSubmitError(null);
                  try {
                    await onSubmitHomework({
                      submissionMode: 'text',
                      textAnswer: summaryText,
                      note: summaryText,
                      workbookAnswers: structuredAnswers ? { ...structuredAnswers, bookTab: 'sbt' } : undefined,
                    });
                  } catch (err) {
                    setSubmitError(
                      err instanceof Error
                        ? err.message
                        : tr('Chưa nộp được bài tập. Vui lòng thử lại.', 'Could not submit homework. Please try again.')
                    );
                    throw err;
                  }
                }}
              />
            </div>
          ) : (
            (Boolean(effectiveAssignment.structuredTasks?.length) || Boolean(sbtMaterial?.url)) && (
              <div className="space-y-2">
                {interactiveWorksheet && sbtViewMode === 'pdf' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="switch-to-worksheet-btn"
                      onClick={() => setSbtViewMode('auto')}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{tr('Quay lại bài tập trên trang sách', 'Back to book page exercises')}</span>
                    </button>
                  </div>
                )}
                <InlineSbtWorkbookViewer
                  courseId={courseId}
                  lessonNum={lessonNum}
                  sbtMaterial={sbtMaterial}
                  audioTracks={audioTracks}
                  tasks={effectiveAssignment.structuredTasks || []}
                  mockExam={effectiveAssignment.mockExam}
                  sbtStartPage={effectiveAssignment.sbtStartPage}
                  sbtEndPage={effectiveAssignment.sbtEndPage}
                  sbtPdfOffset={effectiveAssignment.sbtPdfOffset}
                  user={user}
                  onOpenFullPdf={onOpenFullPdf}
                  onActiveContextChange={setActiveSbtCtx}
                />
              </div>
            )
          )}

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {effectiveAssignment.studyGuide ? (
              <button
                type="button"
                data-testid="homework-study-guide-toggle"
                onClick={() => setStudyGuideOpen((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                <BookOpen className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Hướng dẫn làm bài', 'Study guide')}</span>
                {studyGuideOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-stone-500" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-stone-500" />
                )}
              </button>
            ) : (
              <span className="text-xs font-medium text-stone-500">
                {effectiveAssignment.relatedPages || ''}
              </span>
            )}

            {onAskInForum && (
              <button
                type="button"
                data-testid="homework-ask-forum-btn"
                onClick={() => {
                  const ctxPage = activeSbtCtx?.printedPage;
                  const ctxTag = activeSbtCtx?.topicTag || tr('Nghe SBT', 'Listening');
                  const pageSuffix = ctxPage ? tr(` (Trang ${ctxPage})`, ` (Page ${ctxPage})`) : '';
                  onAskInForum({
                    title: `[${ctxTag}] ${tr('Bài', 'Lesson')} ${lessonNum}${pageSuffix}: `,
                    topicTag: ctxTag,
                  });
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>
                  {activeSbtCtx?.printedPage
                    ? tr(`Hỏi thầy/cô trang ${activeSbtCtx.printedPage}`, `Ask teacher p.${activeSbtCtx.printedPage}`)
                    : tr('Hỏi giáo viên bài tập này', 'Ask teacher about homework')}
                </span>
              </button>
            )}
          </div>

          {effectiveAssignment.studyGuide && studyGuideOpen && (
            <div
              data-testid="homework-study-guide-body"
              className="mt-2.5 space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs leading-relaxed text-stone-700"
            >
              {effectiveAssignment.studyGuide.steps.length > 0 && (
                <div className="space-y-1">
                  <p className="font-bold text-stone-900">
                    {tr('Các bước tự luyện:', 'Recommended steps:')}
                  </p>
                  <ul className="space-y-1 text-stone-700">
                    {effectiveAssignment.studyGuide.steps.map((st, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-800" />
                        <span>{st}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {effectiveAssignment.studyGuide.tips.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-amber-950">
                  <p className="font-bold">{tr('Lưu ý:', 'Tips:')}</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {effectiveAssignment.studyGuide.tips.map((tp, idx) => (
                      <li key={idx}>• {tp}</li>
                    ))}
                  </ul>
                </div>
              )}
              {effectiveAssignment.studyGuide.submissionGuide && (
                <p className="text-stone-700">
                  <strong className="text-stone-900">{tr('Cách nộp:', 'Submission:')}</strong>{' '}
                  {effectiveAssignment.studyGuide.submissionGuide}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          data-testid="homework-unassigned-notice"
          className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs"
        >
          <p className="font-bold text-stone-900">
            {tr('Chưa có bài tập cần nộp cho bài này.', 'No homework required for this lesson.')}
          </p>
          <p className="mt-1 leading-relaxed text-stone-600">
            {effectiveAssignment.instructions ||
              tr(
                'Mục này là video hướng dẫn / chữa bài tập. Học viên tự đối chiếu đáp án và ôn luyện theo tài liệu đính kèm, không bắt buộc nộp bài.',
                'This video is a guided walkthrough / exercise review. Check your answers and practice with attached materials — no submission required.'
              )}
          </p>
          {!voluntaryOpen && !existingSubmission && (
            <button
              type="button"
              data-testid="homework-optional-submit-toggle-btn"
              onClick={() => setVoluntaryOpen(true)}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <Mic className="h-3.5 w-3.5 text-red-800" />
              {tr(
                'Gửi bản thu âm / ảnh luyện tập thêm cho giáo viên (Tự chọn)',
                'Send extra practice audio / photo to teacher (Optional)'
              )}
            </button>
          )}
        </div>
      )}

      {/* Existing Graded / Submitted Card */}
      {existingSubmission && (() => {
        const rawList = Array.isArray(existingSubmission.attachments)
          ? existingSubmission.attachments
              .filter((att) => Boolean(att && (att.fileUrl || att.cdnUrl)))
              .map((att, idx) => {
                const rawUrl = String(att.fileUrl || att.cdnUrl || '');
                const resolved = resolveUploadedMediaUrl(rawUrl);
                const mime = String(att.mediaType || '').toLowerCase();
                return {
                  key: `${rawUrl}-${idx}`,
                  title: att.title || tr(`Tệp đính kèm ${idx + 1}`, `Attachment ${idx + 1}`),
                  resolvedUrl: resolved,
                  isAudio: mime.startsWith('audio/') || /\.(wav|mp3|m4a|webm|ogg|aac)(\?|$)/i.test(rawUrl) || /\.(wav|mp3|m4a|webm|ogg|aac)(\?|$)/i.test(resolved),
                  isImage: mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic)(\?|$)/i.test(rawUrl) || /\.(png|jpe?g|webp|gif|bmp|heic)(\?|$)/i.test(resolved),
                  isVideo: mime.startsWith('video/') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(rawUrl) || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(resolved),
                };
              })
          : [];
        const allSubmittedAttachments =
          rawList.length > 0
            ? rawList
            : submittedFileUrl
            ? [
                {
                  key: submittedFileUrl,
                  title: existingSubmission.attachments?.[0]?.title || tr('Tệp đã nộp', 'Submitted file'),
                  resolvedUrl: submittedFileUrl,
                  isAudio: isSubmittedAudio,
                  isImage: isSubmittedImage,
                  isVideo: String(existingSubmission.file_type || '').startsWith('video/') || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(submittedFileUrl),
                },
              ]
            : [];
        const primaryAtt = allSubmittedAttachments[0] || null;
        const linkedSummaryForumQId = String(
          existingSubmission.workbook_answers?._forumQuestionId || ''
        ).trim();
        const isCourseForumSummary = !String(courseId || '').toUpperCase().startsWith('CLASS_');
        return (
        <div
          data-testid="homework-submitted-summary-card"
          className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>{tr('Đã nộp:', 'Submitted:')} {formatChatTimestamp(existingSubmission.submitted_at)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isCourseForumSummary && onOpenForumQuestion && (
                <button
                  type="button"
                  data-testid="homework-summary-open-forum-btn"
                  onClick={() => onOpenForumQuestion(linkedSummaryForumQId || undefined)}
                  className="text-xs font-bold text-red-800 hover:underline"
                >
                  {tr('Xem trên Diễn đàn →', 'View in Forum →')}
                </button>
              )}
              {primaryAtt && (
                <a
                  data-testid="homework-submitted-file-link"
                  href={primaryAtt.resolvedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-red-800 underline hover:text-red-950"
                >
                  {tr('Xem / Tải bài làm', 'View / Download')} ({primaryAtt.title})
                </a>
              )}
            </div>
          </div>

          {allSubmittedAttachments.length > 0 && (
            <div className="mt-2 space-y-2.5">
              {allSubmittedAttachments.map((att, attIdx) => (
                <div
                  key={att.key}
                  data-testid="homework-submitted-attachment-item"
                  className="rounded-lg border border-stone-200/80 bg-white p-2"
                >
                  {allSubmittedAttachments.length > 1 && (
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold text-stone-700">{att.title}</span>
                      <a
                        href={att.resolvedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 font-bold text-red-800 underline"
                      >
                        {tr('Mở tệp', 'Open')}
                      </a>
                    </div>
                  )}

                  {att.isAudio && (
                    <audio
                      data-testid={attIdx === 0 ? 'homework-submitted-audio-player' : undefined}
                      controls
                      preload="metadata"
                      src={att.resolvedUrl}
                      className="h-9 w-full max-w-sm"
                    />
                  )}

                  {att.isVideo && (
                    <video
                      controls
                      playsInline
                      preload="none"
                      src={att.resolvedUrl}
                      className="max-h-56 w-full max-w-md rounded-lg border border-stone-200 bg-black"
                    />
                  )}

                  {att.isImage && (
                    <div className="flex flex-wrap items-end gap-2">
                      <img loading="lazy" decoding="async"
                        data-testid={attIdx === 0 ? 'homework-submitted-image-preview' : undefined}
                        src={att.resolvedUrl}
                        alt={att.title}
                        onClick={() =>
                          setActiveLightboxAttachment({
                            name: att.title,
                            url: att.resolvedUrl,
                            kind: 'image',
                          })
                        }
                        className="max-h-48 cursor-zoom-in rounded-lg border border-stone-200 object-contain transition-opacity hover:opacity-90"
                      />
                      <button
                        type="button"
                        data-testid={attIdx === 0 ? 'homework-submitted-image-zoom-btn' : undefined}
                        onClick={() =>
                          setActiveLightboxAttachment({
                            name: att.title,
                            url: att.resolvedUrl,
                            kind: 'image',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        <ZoomIn className="h-3.5 w-3.5 text-red-800" />
                        {tr('Phóng to ảnh', 'Zoom image')}
                      </button>
                    </div>
                  )}

                  {!att.isAudio && !att.isImage && !att.isVideo && attIdx > 0 && (
                    <a
                      href={att.resolvedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-red-800 underline"
                    >
                      {att.title}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {existingSubmission.student_note && (
            <p className="mt-2 rounded-lg border border-stone-200/80 bg-white p-2 text-xs text-stone-700">
              <strong>{tr('Ghi chú của học viên:', 'Student note:')}</strong> {existingSubmission.student_note}
            </p>
          )}

          {/* Teacher Score & Feedback */}
          {(existingSubmission.status === 'graded' ||
            existingSubmission.status === 'revision_requested' ||
            existingSubmission.teacher_feedback) && (
            <div
              data-testid="teacher-grading-result-card"
              className={`mt-2.5 rounded-xl border p-3 ${
                existingSubmission.status === 'revision_requested'
                  ? 'border-red-200 bg-red-50/80'
                  : 'border-emerald-200 bg-emerald-50/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-800">
                  {tr('Nhận xét của giáo viên', 'Teacher Feedback')}
                </span>
                {existingSubmission.score !== null && existingSubmission.score !== undefined && (
                  <span
                    data-testid="homework-score-badge"
                    className="rounded-lg bg-emerald-700 px-2.5 py-0.5 font-display text-xs font-bold text-white shadow-2xs"
                  >
                    {tr('Điểm:', 'Score:')} {existingSubmission.score} / 10
                  </span>
                )}
              </div>
              <p
                data-testid="homework-feedback-text"
                className="mt-1 whitespace-pre-wrap text-xs leading-relaxed font-medium text-stone-800"
              >
                {existingSubmission.teacher_feedback || tr('Giáo viên đã chấm bài.', 'Graded by teacher.')}
              </p>
              {(() => {
                const forumMeta = (existingSubmission.workbook_answers as Record<string, any> | undefined)?._gradedViaForum;
                const gradedVideo = String(forumMeta?.videoUrl || '').trim();
                const gradedAudio = String(existingSubmission.teacher_audio_url || forumMeta?.audioUrl || '').trim();
                const gradedAttachments = Array.isArray(forumMeta?.attachments)
                  ? (forumMeta.attachments as Array<Record<string, any>>)
                      .map((att, idx) => {
                        const rawUrl = String(att?.url || att?.fileUrl || att?.cdnUrl || '').trim();
                        if (!rawUrl) return null;
                        const resolvedUrl = resolveUploadedMediaUrl(rawUrl);
                        const mimeOrKind = String(att?.kind || att?.fileType || att?.type || att?.mediaType || '').toLowerCase();
                        const name = String(
                          att?.name || att?.title || tr(`Tệp đính kèm ${idx + 1}`, `Attachment ${idx + 1}`)
                        ).trim();
                        const isImage =
                          mimeOrKind === 'image' ||
                          mimeOrKind.startsWith('image/') ||
                          /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif)(\?|$)/i.test(rawUrl) ||
                          /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif)(\?|$)/i.test(name);
                        const isAudio =
                          mimeOrKind === 'audio' ||
                          mimeOrKind.startsWith('audio/') ||
                          /\.(mp3|wav|m4a|ogg|aac|webm)(\?|$)/i.test(rawUrl);
                        const isVideo =
                          mimeOrKind === 'video' ||
                          mimeOrKind.startsWith('video/') ||
                          /\.(mp4|mov|m4v|webm)(\?|$)/i.test(rawUrl);
                        return {
                          key: String(att?.id || `${rawUrl}-${idx}`),
                          name,
                          resolvedUrl,
                          isImage,
                          isAudio,
                          isVideo,
                        };
                      })
                      .filter((x): x is NonNullable<typeof x> => Boolean(x))
                  : [];

                if (!gradedVideo && !gradedAudio && gradedAttachments.length === 0) return null;
                return (
                  <div className="mt-2 space-y-2">
                    {gradedVideo && (
                      <video
                        controls
                        playsInline
                        preload="none"
                        data-testid="homework-feedback-video"
                        src={resolveUploadedMediaUrl(gradedVideo)}
                        className="max-h-56 w-full max-w-md rounded-lg border border-stone-200 bg-black"
                      />
                    )}
                    {gradedAudio && (
                      <audio
                        controls
                        preload="none"
                        data-testid="homework-feedback-audio"
                        src={resolveUploadedMediaUrl(gradedAudio)}
                        className="h-8 w-full max-w-sm"
                      />
                    )}
                    {gradedAttachments.length > 0 && (
                      <div
                        data-testid="homework-feedback-attachments"
                        className="flex flex-wrap items-center gap-2"
                      >
                        {gradedAttachments.map((att) =>
                          att.isImage ? (
                            <button
                              key={att.key}
                              type="button"
                              onClick={() =>
                                setActiveLightboxAttachment({
                                  name: att.name,
                                  url: att.resolvedUrl,
                                  kind: 'image',
                                })
                              }
                              className="group relative overflow-hidden rounded-lg border border-stone-200 bg-white p-0.5 hover:border-red-300"
                            >
                              <img
                                src={att.resolvedUrl}
                                alt={att.name}
                                loading="lazy"
                                className="h-20 w-auto max-w-[160px] cursor-zoom-in rounded object-cover transition-opacity group-hover:opacity-90"
                              />
                            </button>
                          ) : att.isAudio ? (
                            <audio
                              key={att.key}
                              controls
                              preload="none"
                              src={att.resolvedUrl}
                              className="h-8 w-full max-w-sm"
                            />
                          ) : att.isVideo ? (
                            <video
                              key={att.key}
                              controls
                              playsInline
                              preload="none"
                              src={att.resolvedUrl}
                              className="max-h-48 w-full max-w-sm rounded-lg border border-stone-200 bg-black"
                            />
                          ) : (
                            <a
                              key={att.key}
                              href={att.resolvedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={att.name}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-50"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="max-w-[200px] truncate">{att.name}</span>
                            </a>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {!showSubmissionForm && (
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                data-testid="resubmit-homework-toggle-btn"
                onClick={() => {
                  const isGradedOrScored =
                    existingSubmission?.status === 'graded' ||
                    (existingSubmission?.score !== null && existingSubmission?.score !== undefined);
                  if (isGradedOrScored && typeof window !== 'undefined' && typeof window.confirm === 'function') {
                    const ok = window.confirm(
                      tr(
                        'Bài tập này đã được chấm điểm. Nếu nộp lại, điểm số và nhận xét hiện tại của giáo viên sẽ bị đặt lại để chờ chấm lại. Em có chắc muốn nộp lại không?',
                        'This homework has already been graded. Resubmitting will reset the current score and teacher feedback for re-grading. Are you sure you want to resubmit?'
                      )
                    );
                    if (!ok) return;
                  }
                  setIsRevising(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {tr('Nộp lại', 'Resubmit')}
              </button>
            </div>
          )}
        </div>
        );
      })()}

      {/* Submission Form (or compact optional attachment toggle on Interactive Worksheet) */}
      {showSubmissionForm &&
        isUsingInteractiveWorksheet &&
        !showExtraAttachmentForm &&
        !(resolvedMode === 'overlay' && pdfOverlayConfig?.pages.some((p) => Boolean(p.inlineAction))) && (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              data-testid="toggle-extra-attachment-btn"
              onClick={() => setShowExtraAttachmentForm(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{tr('Nộp thêm ảnh vở viết / Thu âm (tùy chọn)', 'Attach notebook photo / audio (optional)')}</span>
            </button>
          </div>
        )}

      {showSubmissionForm && (!isUsingInteractiveWorksheet || showExtraAttachmentForm) && (
        <form onSubmit={handleFormSubmit} className="mt-3 space-y-3">
          {submitError && (
            <div
              data-testid="homework-submit-error"
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-medium text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Voice Recording or File Picker */}
          <div className="space-y-2">
            {showRecorder ? (
              <VoiceRecorder
                submitLabel={tr('Dùng bản thu này', 'Use This Recording')}
                onRecordingStateChange={(active) => setIsRecorderActive(active)}
                onClearRecording={() => setSelectedFiles([])}
                onCancel={() => {
                  clearPreviewUrls();
                  setSelectedFiles([]);
                  setIsRecorderActive(false);
                  setShowRecorder(false);
                }}
                onRecordingReady={(blob, durationSec, previewUrl) => {
                  attachVoiceRecording(blob, durationSec, previewUrl);
                  setIsRecorderActive(false);
                }}
                onSendVoice={(blob, durationSec, previewUrl) => {
                  attachVoiceRecording(blob, durationSec, previewUrl);
                  setIsRecorderActive(false);
                  setShowRecorder(false);
                }}
              />
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  data-testid="homework-start-record-btn"
                  onClick={() => {
                    setSubmitError(null);
                    setShowRecorder(true);
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-900 transition-colors hover:bg-red-100"
                >
                  <Mic className="h-4 w-4 shrink-0 text-red-700" />
                  <span>
                    {selectedFile ? tr('Thu lại', 'Re-record') : tr('Thu âm', 'Record')}
                  </span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  data-testid="homework-file-input"
                  accept="audio/*,video/*,image/*,.pdf"
                  onChange={handleFilePick}
                  className="hidden"
                />

                <button
                  type="button"
                  data-testid="homework-pick-file-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-50"
                >
                  <Upload className="h-4 w-4 shrink-0 text-stone-600" />
                  <span>
                    {selectedFiles.length > 0
                      ? tr(
                          `Thêm tệp (${selectedFiles.length}/${effectiveMaxFiles})`,
                          `Add file (${selectedFiles.length}/${effectiveMaxFiles})`
                        )
                      : tr('Chọn ảnh / tệp', 'Choose file')}
                  </span>
                </button>
              </div>
            )}

            {/* Video Auto-Compression Progress Banner */}
            {hwCompressStatus && (
              <div
                data-testid="hw-video-compressing-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-700" />
                  <span className="truncate">
                    {tr('Đang tự động giảm dung lượng video:', 'Compressing video:')}{' '}
                    {hwCompressStatus.fileName} ({hwCompressStatus.percent}%)
                  </span>
                </div>
                {Number(hwCompressStatus.rawSizeBytes || 0) <= 500 * 1024 * 1024 && (
                  <button
                    type="button"
                    data-testid="hw-video-skip-compress-btn"
                    onClick={() => hwCompressAbortRef.current?.abort()}
                    className="shrink-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    {tr('Bỏ qua nén, dùng video gốc', 'Skip compression')}
                  </button>
                )}
              </div>
            )}

            {/* Selected File Preview(s) */}
            {selectedFiles.length > 0 && (
              <div className="space-y-2">
                {selectedFiles.map((fileItem, fIdx) => (
                  <div
                    key={`${fileItem.name}-${fIdx}`}
                    data-testid={fIdx === 0 ? 'homework-selected-file-card' : `homework-selected-file-card-${fIdx}`}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {fileItem.mimeType.startsWith('image/') && fileItem.previewUrl ? (
                        <img loading="lazy" decoding="async"
                          src={fileItem.previewUrl}
                          alt={fileItem.name}
                          onClick={() =>
                            setActiveLightboxAttachment({
                              name: fileItem.name,
                              url: fileItem.previewUrl!,
                              kind: 'image',
                            })
                          }
                          className="h-12 w-12 shrink-0 cursor-zoom-in rounded-lg border border-emerald-300 object-cover"
                        />
                      ) : fileItem.mimeType.startsWith('audio/') ? (
                        <FileAudio className="h-5 w-5 shrink-0 text-emerald-700" />
                      ) : fileItem.mimeType.includes('pdf') ? (
                        <FileText className="h-5 w-5 shrink-0 text-red-800" />
                      ) : (
                        <ImageIcon className="h-5 w-5 shrink-0 text-emerald-700" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-stone-900">{fileItem.name}</p>
                        <p className="text-[11px] text-stone-600">
                          {formatFileSize(fileItem.size)} · {tr('Sẵn sàng', 'Ready')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {fileItem.previewUrl && fileItem.mimeType.startsWith('audio/') && (
                        <audio
                          data-testid={fIdx === 0 ? 'homework-selected-audio-preview' : `homework-selected-audio-preview-${fIdx}`}
                          controls
                          src={fileItem.previewUrl}
                          className="h-8 max-w-[180px]"
                        />
                      )}
                      <button
                        type="button"
                        data-testid={fIdx === 0 ? 'homework-remove-file-btn' : `homework-remove-file-btn-${fIdx}`}
                        onClick={() => removeSelectedFileAt(fIdx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        <Trash2 className="h-3 w-3 text-red-700" />
                        {tr('Xóa tệp', 'Remove')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {uploadProgressPct !== null && (
            <div data-testid="homework-upload-progress" className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  className="h-full rounded-full bg-red-800 transition-all duration-150"
                  style={{ width: `${uploadProgressPct}%` }}
                />
              </div>
              <p className="text-[11px] font-semibold text-red-900">
                {tr('Đang tải tệp lên:', 'Uploading:')}{' '}
                {uploadProgressPct}%
              </p>
            </div>
          )}

          {/* Student Note */}
          <div>
            <label
              htmlFor="homework-student-note"
              className="block text-xs font-bold text-stone-800"
            >
              {allowsTextOnly
                ? tr('Câu trả lời / Ghi chú:', 'Answer or note:')
                : tr('Ghi chú (tùy chọn):', 'Note (optional):')}
            </label>
            <textarea
              id="homework-student-note"
              data-testid="homework-note-input"
              rows={2}
              value={note}
              onChange={(e) => updateNoteWithDraft(e.target.value)}
              placeholder={tr(
                'Thêm ghi chú cho giáo viên...',
                'Add a note for your teacher...'
              )}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-800 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Submit CTA */}
          <div className="flex items-center justify-end gap-2 pb-1">
            {(isRevising || (!isAssigned && voluntaryOpen)) && (
              <button
                type="button"
                onClick={() => {
                  setIsRevising(false);
                  setVoluntaryOpen(false);
                }}
                className="min-h-[40px] rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
              >
                {tr('Hủy', 'Cancel')}
              </button>
            )}
            <button
              type="submit"
              data-testid="homework-submit-btn"
              disabled={isSubmitting}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs transition-all hover:bg-red-900 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{tr('Đang nộp...', 'Submitting...')}</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>{tr('Nộp bài', 'Submit')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
