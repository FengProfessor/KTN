import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { formatBytes, ktnApi } from '@/services/api/ktnApiClient';
import { normalizeVietnameseText } from '@/lib/utils';
import { LectureBulkUploadModal } from './LectureBulkUploadModal';
import { LectureUploadModal } from './LectureUploadModal';
import { LectureViewerModal } from './LectureViewerModal';
import type {
  KtnLectureDeckItem,
  KtnLectureListResponse,
  KtnLectureTrackId,
  KtnLectureTrackMeta,
} from '@/types/ktn.types';

const DEMO_TRACKS: KtnLectureTrackMeta[] = [
  { id: 'LO_MINI', labelVi: 'Lộ Mini', labelEn: 'Mini Track' },
  { id: 'LO_1', labelVi: 'Lộ 1', labelEn: 'Track 1' },
  { id: 'LO_2', labelVi: 'Lộ 2', labelEn: 'Track 2' },
  { id: 'LO_3', labelVi: 'Lộ 3', labelEn: 'Track 3' },
  { id: 'LO_4', labelVi: 'Lộ 4', labelEn: 'Track 4' },
  { id: 'LO_5', labelVi: 'Lộ 5', labelEn: 'Track 5' },
  { id: 'LO_6', labelVi: 'Lộ 6', labelEn: 'Track 6' },
  { id: 'LO_7', labelVi: 'Lộ 7', labelEn: 'Track 7' },
  { id: 'HSK_MINI', labelVi: 'HSK Mini', labelEn: 'HSK Mini' },
  { id: 'HSK', labelVi: 'HSK', labelEn: 'HSK' },
  { id: 'PHON_THE', labelVi: 'Phồn Thể', labelEn: 'Traditional' },
  { id: 'ONE_PER_WEEK', labelVi: '1 Buổi/Tuần', labelEn: '1x/Week' },
  { id: 'ONE_ON_ONE', labelVi: 'Kèm 1-1', labelEn: '1-on-1' },
  { id: 'VAN_HOA_TH_THCS', labelVi: 'Văn hóa TH/THCS', labelEn: 'K-9 Subjects' },
  { id: 'VAN_HOA_THPT', labelVi: 'Văn hóa THPT', labelEn: 'High School' },
  { id: 'OTHER', labelVi: 'Khác', labelEn: 'Other' },
];

const DEMO_LECTURES: KtnLectureDeckItem[] = [
  {
    id: 'demo-lec-lo1-01',
    trackId: 'LO_1',
    title: 'Bài 1 — Làm quen Pinyin & Chào hỏi',
    lessonNumber: 1,
    description: 'Bài giảng mẫu trình chiếu cho học viên mới bắt đầu Lộ 1.',
    fileName: 'lo1-bai1.html',
    fileSize: 48_200,
    sortOrder: 0,
    active: true,
    uploadedByName: 'Ban học vụ',
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-20T08:00:00.000Z',
  },
  {
    id: 'demo-lec-lo2-01',
    trackId: 'LO_2',
    title: 'Bài 1 — Gia đình & Số đếm',
    lessonNumber: 1,
    description: 'Bài giảng mẫu dành cho giáo viên phụ trách Lộ 2.',
    fileName: 'lo2-bai1.html',
    fileSize: 54_800,
    sortOrder: 0,
    active: true,
    uploadedByName: 'Ban học vụ',
    createdAt: '2026-12-21T08:00:00.000Z',
    updatedAt: '2026-12-21T08:00:00.000Z',
  },
];

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export const LectureLibraryPage: React.FC = () => {
  const { lang, tr } = useI18n();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [selectedTrack, setSelectedTrack] = useState<'ALL' | KtnLectureTrackId>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewingLecture, setViewingLecture] = useState<KtnLectureDeckItem | null>(null);
  const [uploadModalMode, setUploadModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingLecture, setEditingLecture] = useState<KtnLectureDeckItem | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState<boolean>(false);

  const lecturesQuery = useQuery<KtnLectureListResponse>({
    queryKey: ['ktn-lectures', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const isAdminRole = user?.role === 'admin';
        const allowedTracks: KtnLectureTrackId[] = isAdminRole
          ? DEMO_TRACKS.map((t) => t.id)
          : ['LO_1'];
        const allowedSet = new Set(allowedTracks);
        const visibleItems = DEMO_LECTURES.filter((item) => allowedSet.has(item.trackId));
        const countsByTrack: Partial<Record<KtnLectureTrackId, number>> = {};
        for (const t of DEMO_TRACKS) countsByTrack[t.id] = 0;
        for (const item of visibleItems) {
          countsByTrack[item.trackId] = (countsByTrack[item.trackId] || 0) + 1;
        }
        return {
          ok: true,
          canManage: isAdminRole,
          tracks: isAdminRole
            ? DEMO_TRACKS
            : DEMO_TRACKS.filter((t) => allowedSet.has(t.id)),
          allowedTracks,
          teacherClasses: isAdminRole
            ? []
            : [{ id: 'LO1-N01', name: 'Lộ 1 · Nhóm 1', trackId: 'LO_1', tracks: ['LO_1'] }],
          countsByTrack,
          items: visibleItems,
        };
      }
      return ktnApi.getLectures();
    },
    enabled: Boolean(user) || isDemoMode,
  });

  const data = lecturesQuery.data;
  const canManage = Boolean(data?.canManage);
  const tracks = data?.tracks || [];
  const allowedTracks = data?.allowedTracks || [];
  const countsByTrack = data?.countsByTrack || {};
  const allItems = data?.items || [];

  const trackLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of DEMO_TRACKS) {
      map.set(t.id, lang === 'en' ? t.labelEn : t.labelVi);
    }
    for (const t of tracks) {
      map.set(t.id, lang === 'en' ? t.labelEn : t.labelVi);
    }
    return map;
  }, [tracks, lang]);

  const getTrackLabel = (trackId: string) => trackLabelMap.get(trackId) || trackId;

  const filteredItems = useMemo(() => {
    const normQuery = normalizeVietnameseText(searchQuery);
    const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];
    return allItems.filter((item) => {
      if (selectedTrack !== 'ALL' && item.trackId !== selectedTrack) return false;
      if (tokens.length === 0) return true;
      const haystack = normalizeVietnameseText(
        [
          item.title,
          item.description,
          item.lessonNumber ? `buoi ${item.lessonNumber} lesson ${item.lessonNumber}` : '',
          getTrackLabel(item.trackId),
        ]
          .filter(Boolean)
          .join(' ')
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [allItems, selectedTrack, searchQuery, trackLabelMap]);

  const createMutation = useMutation({
    mutationFn: async (values: {
      trackId: KtnLectureTrackId;
      title: string;
      lessonNumber: number | null;
      description: string;
      file: File | null;
    }) => {
      if (!values.file) {
        throw new Error(tr('Vui lòng chọn tệp bài giảng .html.', 'Please select a .html file.'));
      }
      if (isDemoMode) {
        return {
          ok: true,
          lecture: {
            id: `demo-lec-${Date.now()}`,
            trackId: values.trackId,
            title: values.title,
            lessonNumber: values.lessonNumber,
            description: values.description,
            fileName: values.file.name,
            fileSize: values.file.size,
            sortOrder: 0,
            active: true,
            uploadedByName: user?.name || 'Quản lý',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        };
      }
      return ktnApi.uploadLecture({
        trackId: values.trackId,
        title: values.title,
        lessonNumber: values.lessonNumber,
        description: values.description,
        file: values.file,
      });
    },
    onSuccess: () => {
      setUploadModalMode(null);
      setEditingLecture(null);
      setUploadError(null);
      void queryClient.invalidateQueries({ queryKey: ['ktn-lectures'] });
      addToast({
        variant: 'success',
        title: tr('Đã đăng tải bài giảng', 'Lecture uploaded'),
        description: tr(
          'Giáo viên thuộc lộ này đã có thể mở và trình chiếu ngay.',
          'Teachers in this track can now open and present it.'
        ),
      });
    },
    onError: (err) => {
      setUploadError(
        err instanceof Error
          ? err.message
          : tr('Đăng tải bài giảng thất bại.', 'Upload failed.')
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (values: {
      id: string;
      trackId: KtnLectureTrackId;
      title: string;
      lessonNumber: number | null;
      description: string;
      file: File | null;
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          lecture: {
            ...(editingLecture as KtnLectureDeckItem),
            ...values,
            fileName: values.file?.name || editingLecture?.fileName || 'lecture.html',
            fileSize: values.file?.size || editingLecture?.fileSize || 0,
            updatedAt: new Date().toISOString(),
          },
        };
      }
      return ktnApi.updateLecture(values.id, {
        trackId: values.trackId,
        title: values.title,
        lessonNumber: values.lessonNumber,
        description: values.description,
        file: values.file,
      });
    },
    onSuccess: () => {
      setUploadModalMode(null);
      setEditingLecture(null);
      setUploadError(null);
      void queryClient.invalidateQueries({ queryKey: ['ktn-lectures'] });
      addToast({
        variant: 'success',
        title: tr('Đã cập nhật bài giảng', 'Lecture updated'),
      });
    },
    onError: (err) => {
      setUploadError(
        err instanceof Error
          ? err.message
          : tr('Cập nhật bài giảng thất bại.', 'Update failed.')
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) return { ok: true, deleted: true, id };
      return ktnApi.deleteLecture(id);
    },
    onSuccess: () => {
      setConfirmDeleteId(null);
      void queryClient.invalidateQueries({ queryKey: ['ktn-lectures'] });
      addToast({
        variant: 'success',
        title: tr('Đã xóa bài giảng', 'Lecture deleted'),
      });
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: tr('Chưa xóa được bài giảng', 'Could not delete lecture'),
        description: err instanceof Error ? err.message : undefined,
      });
    },
  });

  const openCreateModal = () => {
    setUploadError(null);
    setEditingLecture(null);
    setUploadModalMode('create');
  };

  const openEditModal = (lecture: KtnLectureDeckItem) => {
    setUploadError(null);
    setEditingLecture(lecture);
    setUploadModalMode('edit');
  };

  return (
    <div data-testid="lecture-library-page" className="space-y-3 sm:space-y-4">
      {/* Compact Action & Status Bar */}
      <section className="flex flex-col gap-2.5 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-3.5">
        <div className="min-w-0">
          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {tr('Chỉ trình chiếu · Không tải xuống', 'View only · No downloads')}
              </span>
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-700">
                {tr(`${allItems.length} bài giảng`, `${allItems.length} lectures`)}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-600">
              <span className="font-semibold text-stone-700">
                {tr('Lộ đang phụ trách:', 'Your tracks:')}
              </span>
              {allowedTracks.length > 0 ? (
                allowedTracks.map((tid) => (
                  <span
                    key={tid}
                    data-testid={`teacher-allowed-track-${tid}`}
                    className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-800 ring-1 ring-red-200"
                  >
                    {getTrackLabel(tid)}
                  </span>
                ))
              ) : (
                <span className="font-semibold text-stone-500">
                  {tr('Chưa có lớp đang hoạt động', 'No active classes')}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                {tr('Không tải xuống', 'No downloads')}
              </span>
            </div>
          )}
        </div>

        {canManage ? (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
            <button
              type="button"
              data-testid="lecture-bulk-upload-open-btn"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-2.5 text-xs font-bold text-red-800 shadow-2xs transition-all hover:bg-red-50 active:scale-[0.98] sm:px-3.5 sm:text-sm"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">{tr('Đăng hàng loạt', 'Bulk upload')}</span>
            </button>
            <button
              type="button"
              data-testid="lecture-upload-open-btn"
              onClick={openCreateModal}
              className="inline-flex min-h-[44px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-red-800 px-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-red-900 active:scale-[0.98] sm:px-4 sm:text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">{tr('Đăng bài mới', 'Upload')}</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Search & Track Filter Pills */}
      <section className="space-y-2.5 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            data-testid="lecture-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr(
              'Tìm theo tên bài giảng, số buổi hoặc lộ...',
              'Search by title, lesson number, or track...'
            )}
            className="min-h-[42px] w-full rounded-xl border border-stone-200 bg-stone-50 pl-9 pr-9 text-sm text-stone-900 outline-none transition-colors focus:border-red-700 focus:bg-white focus:ring-2 focus:ring-red-100"
          />
          {searchQuery.length > 0 ? (
            <button
              type="button"
              data-testid="lecture-search-clear-btn"
              onClick={() => setSearchQuery('')}
              aria-label={tr('Xóa tìm kiếm', 'Clear search')}
              className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 touch-manipulation items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-200 hover:text-stone-700"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {(canManage || tracks.length > 1) && tracks.length > 0 ? (
          <div
            data-testid="lecture-track-pills"
            className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible md:pb-0"
          >
            <button
              type="button"
              onClick={() => setSelectedTrack('ALL')}
              className={`min-h-[38px] shrink-0 touch-manipulation whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-all active:scale-[0.97] ${
                selectedTrack === 'ALL'
                  ? 'border-red-800 bg-red-800 text-white'
                  : 'border-stone-200 bg-stone-100 text-stone-800 hover:bg-stone-200'
              }`}
            >
              {tr('Tất cả', 'All')} ({allItems.length})
            </button>
            {tracks.map((t) => {
              const count = Number(countsByTrack[t.id] || 0);
              const active = selectedTrack === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`lecture-track-pill-${t.id}`}
                  onClick={() => setSelectedTrack(t.id)}
                  className={`min-h-[38px] shrink-0 touch-manipulation whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-all active:scale-[0.97] ${
                    active
                      ? 'border-red-800 bg-red-800 text-white'
                      : count > 0
                      ? 'border-stone-200 bg-stone-100 text-stone-800 hover:bg-stone-200'
                      : 'border-stone-200/70 bg-stone-50 text-stone-400 hover:bg-stone-100 hover:text-stone-700'
                  }`}
                >
                  {lang === 'en' ? t.labelEn : t.labelVi} ({count})
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Content */}
      {lecturesQuery.isLoading ? (
        <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-stone-200 bg-white p-6">
          <Loader2 className="h-6 w-6 animate-spin text-red-800" />
        </div>
      ) : lecturesQuery.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center text-xs font-semibold text-red-800"
        >
          {tr(
            'Chưa tải được danh sách bài giảng. Vui lòng thử lại.',
            'Unable to load lectures. Please try again.'
          )}
        </div>
      ) : !canManage && allowedTracks.length === 0 ? (
        <div
          data-testid="lecture-empty-no-tracks"
          className="rounded-2xl border border-stone-200 bg-white px-5 py-10 text-center"
        >
          <BookOpen className="mx-auto mb-2.5 h-8 w-8 text-stone-400" />
          <p className="text-sm font-bold text-stone-900">
            {tr('Chưa có lộ giảng dạy nào được gán', 'No active teaching tracks assigned')}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-stone-500">
            {tr(
              'Khi quản lý xếp lớp hoặc phân công dạy thay, bài giảng của lộ tương ứng sẽ tự động hiển thị tại đây.',
              'Once assigned to a class or substitute session, lectures for that track will appear here automatically.'
            )}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          data-testid="lecture-empty-list"
          className="rounded-2xl border border-stone-200 bg-white px-5 py-10 text-center"
        >
          <BookOpen className="mx-auto mb-2.5 h-8 w-8 text-stone-400" />
          <p className="text-sm font-bold text-stone-900">
            {tr('Chưa có bài giảng phù hợp', 'No matching lectures found')}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-stone-500">
            {canManage
              ? tr(
                  'Bấm "Đăng bài mới" để tải tệp bài giảng lên cho giáo viên sử dụng.',
                  'Click "Upload" to add a presentation for teachers.'
                )
              : tr(
                  'Quản lý chưa đăng bài giảng cho lộ này hoặc không khớp từ khóa tìm kiếm.',
                  'No lectures have been uploaded for this track yet or none match your search.'
                )}
          </p>
          {allItems.length > 0 && (selectedTrack !== 'ALL' || searchQuery.trim() !== '') ? (
            <button
              type="button"
              data-testid="lecture-reset-filter-btn"
              onClick={() => {
                setSelectedTrack('ALL');
                setSearchQuery('');
              }}
              className="mt-4 inline-flex min-h-[40px] touch-manipulation items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-800 transition-colors hover:bg-red-100"
            >
              {tr('Xem tất cả bài giảng', 'View all lectures')}
            </button>
          ) : null}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((lecture) => {
            const isConfirmingDelete = confirmDeleteId === lecture.id;
            return (
              <article
                key={lecture.id}
                data-testid={`lecture-card-${lecture.id}`}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs transition-shadow hover:shadow-sm"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-800 ring-1 ring-red-200">
                      {getTrackLabel(lecture.trackId)}
                    </span>
                    {lecture.lessonNumber ? (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
                        {tr(`Buổi ${lecture.lessonNumber}`, `Lesson ${lecture.lessonNumber}`)}
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <h2 className="font-display text-sm font-extrabold leading-snug text-stone-900">
                      {lecture.title}
                    </h2>
                    {lecture.description ? (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-600">
                        {lecture.description}
                      </p>
                    ) : null}
                  </div>

                  <p className="text-[11px] text-stone-500">
                    {formatBytes(lecture.fileSize)}
                    {lecture.updatedAt ? ` · ${formatShortDate(lecture.updatedAt)}` : ''}
                    {canManage && lecture.uploadedByName
                      ? ` · ${lecture.uploadedByName}`
                      : ''}
                  </p>
                </div>

                {isConfirmingDelete && canManage ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5">
                    <span className="text-xs font-bold text-red-900">
                      {tr('Xóa bài giảng này?', 'Delete this lecture?')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                      >
                        {tr('Không', 'No')}
                      </button>
                      <button
                        type="button"
                        data-testid={`lecture-confirm-delete-btn-${lecture.id}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(lecture.id)}
                        className="min-h-[38px] touch-manipulation rounded-lg bg-red-700 px-3 text-xs font-bold text-white transition-all hover:bg-red-800 active:scale-[0.98] disabled:opacity-60"
                      >
                        {deleteMutation.isPending
                          ? tr('Đang xóa...', 'Deleting...')
                          : tr('Xóa ngay', 'Delete')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid={`lecture-open-btn-${lecture.id}`}
                      onClick={() => setViewingLecture(lecture)}
                      className="inline-flex min-h-[42px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-red-800 px-3 text-xs font-bold text-white transition-all hover:bg-red-900 active:scale-[0.98]"
                    >
                      <Play className="h-3.5 w-3.5 shrink-0" />
                      {tr('Mở bài giảng', 'Open lecture')}
                    </button>

                    {canManage ? (
                      <>
                        <button
                          type="button"
                          data-testid={`lecture-edit-btn-${lecture.id}`}
                          onClick={() => openEditModal(lecture)}
                          aria-label={tr('Sửa bài giảng', 'Edit lecture')}
                          title={tr('Sửa', 'Edit')}
                          className="inline-flex min-h-[42px] min-w-[42px] touch-manipulation items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition-all hover:bg-stone-100 active:scale-[0.98]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          data-testid={`lecture-delete-btn-${lecture.id}`}
                          onClick={() => setConfirmDeleteId(lecture.id)}
                          aria-label={tr('Xóa bài giảng', 'Delete lecture')}
                          title={tr('Xóa', 'Delete')}
                          className="inline-flex min-h-[42px] min-w-[42px] touch-manipulation items-center justify-center rounded-xl border border-red-200 bg-white text-red-700 transition-all hover:bg-red-50 active:scale-[0.98]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* Admin Upload / Edit Modal */}
      {canManage ? (
        <LectureUploadModal
          open={uploadModalMode !== null}
          mode={uploadModalMode === 'edit' ? 'edit' : 'create'}
          tracks={tracks.length > 0 ? tracks : DEMO_TRACKS}
          defaultTrackId={selectedTrack !== 'ALL' ? selectedTrack : 'LO_1'}
          initialLecture={editingLecture}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          errorMessage={uploadError}
          onClose={() => {
            setUploadModalMode(null);
            setEditingLecture(null);
            setUploadError(null);
          }}
          onSubmit={(values) => {
            if (uploadModalMode === 'edit' && editingLecture) {
              updateMutation.mutate({ id: editingLecture.id, ...values });
            } else {
              createMutation.mutate(values);
            }
          }}
        />
      ) : null}

      {/* Admin Bulk Upload Modal */}
      {canManage ? (
        <LectureBulkUploadModal
          open={bulkModalOpen}
          tracks={tracks.length > 0 ? tracks : DEMO_TRACKS}
          defaultTrackId={selectedTrack !== 'ALL' ? selectedTrack : 'LO_1'}
          isDemoMode={isDemoMode}
          onClose={() => setBulkModalOpen(false)}
          onCompleted={() => {
            void queryClient.invalidateQueries({ queryKey: ['ktn-lectures'] });
          }}
        />
      ) : null}

      {/* Protected Presentation Viewer */}
      <LectureViewerModal
        lecture={viewingLecture}
        trackLabel={viewingLecture ? getTrackLabel(viewingLecture.trackId) : ''}
        isDemoMode={isDemoMode}
        onClose={() => setViewingLecture(null)}
      />
    </div>
  );
};
