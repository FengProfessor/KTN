import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Plus,
  Pencil,
  Eye,
  EyeOff,
  Search,
  X,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { formatVnd } from '@/lib/utils';
import type {
  KtnAdminCourseCatalogItem,
  KtnStandardPlanPrices,
} from '@/types/ktn.types';

interface CourseCatalogPanelProps {
  isDemoMode: boolean;
}

const DEMO_CATALOG_PLANS: KtnStandardPlanPrices = {
  monthly: 360000,
  twoMonths: 720000,
  threeMonths: 1080000,
  bundle: 2990000,
};

const DEMO_CATALOG_ITEMS: KtnAdminCourseCatalogItem[] = [
  {
    courseId: '6adadba969897b0002482ca5',
    id: '6adadba969897b0002482ca5',
    code: 'HSK1-30',
    title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
    shortTitle: 'HSK1 3.0',
    badge: 'TIÊU CHUẨN MỚI 3.0',
    ageGroup: 'Mọi lứa tuổi (Học sinh & Người lớn)',
    lessonsCount: 15,
    oldPrice: 600000,
    thumbUrl: '',
    isBundle: false,
    bundleCourseIds: [],
    active: true,
    sortOrder: 1,
    inDatabase: true,
    customPrice: null,
    customPrice3m: null,
    price: 360000,
    monthlyPrice: 360000,
    combo3MonthsPrice: 1080000,
    isCustomPrice: false,
  },
  {
    courseId: 'BUNDLE_YCT_ALL',
    id: 'BUNDLE_YCT_ALL',
    code: 'COMBO-6',
    title: 'Trọn bộ 6 khóa Tiếng Trung Trẻ em (YCT)',
    shortTitle: 'Combo 6 khóa',
    badge: 'TIẾT KIỆM NHẤT',
    ageGroup: '5 – 15 tuổi',
    lessonsCount: 120,
    oldPrice: 4500000,
    thumbUrl: '',
    isBundle: true,
    bundleCourseIds: [],
    active: true,
    sortOrder: 19,
    inDatabase: true,
    customPrice: 2990000,
    customPrice3m: null,
    price: 2990000,
    monthlyPrice: null,
    combo3MonthsPrice: null,
    isCustomPrice: true,
  },
];

function parseDigitsInt(raw: string): number | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

function formatInputVnd(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const num = typeof raw === 'number' ? raw : parseDigitsInt(raw);
  if (num === null) return '';
  return num.toLocaleString('vi-VN');
}

export const CourseCatalogPanel: React.FC<CourseCatalogPanelProps> = ({ isDemoMode }) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [demoCourses, setDemoCourses] = useState<KtnAdminCourseCatalogItem[]>(DEMO_CATALOG_ITEMS);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [newCourseId, setNewCourseId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newShortTitle, setNewShortTitle] = useState('');
  const [newAgeGroup, setNewAgeGroup] = useState('5 – 15 tuổi');
  const [newThumbUrl, setNewThumbUrl] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<KtnAdminCourseCatalogItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editShortTitle, setEditShortTitle] = useState('');
  const [editBadge, setEditBadge] = useState('');
  const [editAgeGroup, setEditAgeGroup] = useState('');
  const [editLessonsCount, setEditLessonsCount] = useState('20');
  const [editOldPrice, setEditOldPrice] = useState('600.000');
  const [editThumbUrl, setEditThumbUrl] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('10');
  const [editActive, setEditActive] = useState(true);
  const [editCustomPrice, setEditCustomPrice] = useState('');
  const [editCustomPrice3m, setEditCustomPrice3m] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['ktn-admin-course-catalog', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getCourseCatalog !== 'function') {
        return {
          ok: true,
          courses: demoCourses,
          paymentConfig: null,
          plans: DEMO_CATALOG_PLANS,
        };
      }
      return ktnApi.getCourseCatalog();
    },
    staleTime: 30_000,
    retry: false,
  });

  const courses = catalogQuery.data?.courses || [];
  const plans = catalogQuery.data?.plans || DEMO_CATALOG_PLANS;

  const filteredCourses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const sorted = [...courses].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.shortTitle.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.courseId.toLowerCase().includes(q)
    );
  }, [courses, searchTerm]);

  const openEditModal = (c: KtnAdminCourseCatalogItem) => {
    setEditing(c);
    setEditTitle(c.title);
    setEditShortTitle(c.shortTitle);
    setEditBadge(c.badge);
    setEditAgeGroup(c.ageGroup || '5 – 15 tuổi');
    setEditLessonsCount(String(c.lessonsCount || 20));
    setEditOldPrice(formatInputVnd(c.oldPrice || 600000));
    setEditThumbUrl(c.thumbUrl || '');
    setEditSortOrder(String(c.sortOrder ?? 10));
    setEditActive(c.active !== false);
    setEditCustomPrice(c.customPrice ? formatInputVnd(c.customPrice) : '');
    setEditCustomPrice3m(c.customPrice3m ? formatInputVnd(c.customPrice3m) : '');
    setEditError(null);
  };

  const toggleActiveMutation = useMutation({
    mutationFn: async (course: KtnAdminCourseCatalogItem) => {
      if (isDemoMode || typeof ktnApi?.updateCourseCatalogItem !== 'function') {
        setDemoCourses((prev) =>
          prev.map((item) =>
            item.courseId === course.courseId ? { ...item, active: !course.active } : item
          )
        );
        return { ok: true };
      }
      return ktnApi.updateCourseCatalogItem(course.courseId, { active: !course.active });
    },
    onSuccess: (_res, course) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-courses'] });
      addToast({
        title: course.active
          ? tr('Đã ẩn khóa học khỏi trang đăng ký', 'Course hidden from storefront')
          : tr('Đã hiện lại khóa học', 'Course shown on storefront'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không đổi được trạng thái khóa học', 'Could not update visibility'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (payload: {
      courseId: string;
      body: Parameters<typeof ktnApi.updateCourseCatalogItem>[1];
    }) => {
      if (isDemoMode || typeof ktnApi?.updateCourseCatalogItem !== 'function') {
        setDemoCourses((prev) =>
          prev.map((item) => {
            if (item.courseId !== payload.courseId) return item;
            const customP = payload.body.customPrice ?? null;
            const customP3 = payload.body.customPrice3m ?? null;
            const effMonthly = item.isBundle
              ? customP ?? item.price
              : customP ?? plans.monthly;
            const eff3m = item.isBundle
              ? null
              : customP
                ? customP3 ?? customP * 3
                : plans.threeMonths;
            return {
              ...item,
              title: payload.body.title ?? item.title,
              shortTitle: payload.body.shortTitle ?? item.shortTitle,
              badge: payload.body.badge ?? item.badge,
              ageGroup: payload.body.ageGroup ?? item.ageGroup,
              lessonsCount: payload.body.lessonsCount ?? item.lessonsCount,
              oldPrice: payload.body.oldPrice ?? item.oldPrice,
              thumbUrl: payload.body.thumbUrl ?? item.thumbUrl,
              sortOrder: payload.body.sortOrder ?? item.sortOrder,
              active: payload.body.active ?? item.active,
              customPrice: customP,
              customPrice3m: customP3,
              price: effMonthly,
              monthlyPrice: item.isBundle ? null : effMonthly,
              combo3MonthsPrice: eff3m,
              isCustomPrice: customP !== null,
            };
          })
        );
        return { ok: true };
      }
      return ktnApi.updateCourseCatalogItem(payload.courseId, payload.body);
    },
    onSuccess: () => {
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-courses'] });
      addToast({
        title: tr('Đã cập nhật khóa học', 'Course updated'),
        variant: 'success',
      });
    },
    onError: (err) => {
      setEditError(err instanceof Error ? err.message : tr('Chưa lưu được khóa học.', 'Save failed.'));
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const cid = newCourseId.trim();
      if (isDemoMode || typeof ktnApi?.addCourseCatalogItem !== 'function') {
        if (demoCourses.some((c) => c.courseId === cid)) {
          throw new Error(tr('Khóa học này đã có trong danh mục.', 'Course already exists.'));
        }
        const newItem: KtnAdminCourseCatalogItem = {
          courseId: cid,
          id: cid,
          code: `KTN-${cid.slice(-4).toUpperCase()}`,
          title: newTitle.trim() || `Khóa học mới (${cid.slice(-4)})`,
          shortTitle: newShortTitle.trim() || newTitle.trim() || `Khóa ${cid.slice(-4)}`,
          badge: 'KHÓA HỌC MỚI',
          ageGroup: newAgeGroup.trim() || '5 – 15 tuổi',
          lessonsCount: 20,
          oldPrice: 600000,
          thumbUrl: newThumbUrl.trim(),
          isBundle: false,
          bundleCourseIds: [],
          active: true,
          sortOrder: demoCourses.length + 1,
          inDatabase: true,
          customPrice: null,
          customPrice3m: null,
          price: plans.monthly,
          monthlyPrice: plans.monthly,
          combo3MonthsPrice: plans.threeMonths,
          isCustomPrice: false,
        };
        setDemoCourses((prev) => [...prev, newItem]);
        return { ok: true };
      }
      return ktnApi.addCourseCatalogItem({
        courseId: cid,
        title: newTitle.trim() || undefined,
        shortTitle: newShortTitle.trim() || undefined,
        ageGroup: newAgeGroup.trim() || undefined,
        thumbUrl: newThumbUrl.trim() || undefined,
      });
    },
    onSuccess: () => {
      setNewCourseId('');
      setNewTitle('');
      setNewShortTitle('');
      setNewAgeGroup('5 – 15 tuổi');
      setNewThumbUrl('');
      setAddError(null);
      setShowAddForm(false);
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-courses'] });
      addToast({
        title: tr('Đã thêm khóa học mới vào danh mục', 'Added new course to catalog'),
        variant: 'success',
      });
    },
    onError: (err) => {
      setAddError(err instanceof Error ? err.message : tr('Chưa thêm được khóa học.', 'Could not add course.'));
    },
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    const cid = newCourseId.trim();
    if (!cid || /\s/.test(cid)) {
      setAddError(tr('Vui lòng nhập mã khóa học hợp lệ (không có khoảng trắng).', 'Enter a valid course ID without spaces.'));
      return;
    }
    if (newThumbUrl.trim() && !/^(https?:\/\/|\/)/i.test(newThumbUrl.trim())) {
      setAddError(tr('Đường dẫn ảnh bìa phải bắt đầu bằng https:// hoặc /.', 'Thumbnail URL must start with https:// or /.'));
      return;
    }
    addMutation.mutate();
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    if (!editTitle.trim()) {
      setEditError(tr('Tên khóa học không được để trống.', 'Course title is required.'));
      return;
    }
    const lessonsNum = Number(editLessonsCount);
    if (!Number.isInteger(lessonsNum) || lessonsNum < 1 || lessonsNum > 500) {
      setEditError(tr('Số bài học phải từ 1 đến 500.', 'Lessons count must be between 1 and 500.'));
      return;
    }
    const oldPriceNum = parseDigitsInt(editOldPrice) ?? 0;
    const sortNum = Number(editSortOrder);
    if (!Number.isInteger(sortNum) || sortNum < 0 || sortNum > 9999) {
      setEditError(tr('Thứ tự hiển thị phải từ 0 đến 9999.', 'Sort order must be between 0 and 9999.'));
      return;
    }
    const customP = parseDigitsInt(editCustomPrice);
    if (customP !== null && (customP < 10000 || customP > 100000000)) {
      setEditError(tr('Giá riêng 1 tháng phải từ 10.000đ đến 100.000.000đ.', 'Custom price must be between 10,000đ and 100,000,000đ.'));
      return;
    }
    const customP3 = parseDigitsInt(editCustomPrice3m);
    if (customP3 !== null && (customP3 < 10000 || customP3 > 100000000)) {
      setEditError(tr('Giá riêng 3 tháng phải từ 10.000đ đến 100.000.000đ.', 'Custom 3-month price must be between 10,000đ and 100,000,000đ.'));
      return;
    }
    if (customP3 !== null && customP === null && !editing.isBundle) {
      setEditError(tr('Vui lòng nhập Giá riêng 1 tháng trước khi đặt Giá riêng 3 tháng.', 'Enter custom monthly price before setting custom 3-month price.'));
      return;
    }

    updateMutation.mutate({
      courseId: editing.courseId,
      body: {
        title: editTitle.trim(),
        shortTitle: editShortTitle.trim() || editTitle.trim(),
        badge: editBadge.trim(),
        ageGroup: editAgeGroup.trim(),
        lessonsCount: lessonsNum,
        oldPrice: oldPriceNum,
        thumbUrl: editThumbUrl.trim(),
        sortOrder: sortNum,
        active: editActive,
        customPrice: customP,
        customPrice3m: editing.isBundle ? null : customP3,
      },
    });
  };

  return (
    <section
      id="course-catalog"
      data-testid="course-catalog-panel"
      className="space-y-3 rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-2xs sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-900">
            <BookOpen className="h-4 w-4" />
            {tr('Danh mục khóa học', 'Course Catalog')}
          </div>
          <p className="mt-0.5 text-xs text-stone-600">
            {tr(
              'Đổi tên, ẩn/hiện, sắp xếp thứ tự, đặt giá riêng từng khóa hoặc thêm khóa học mới.',
              'Rename, show/hide, reorder, set custom prices, or add a new course.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700">
            {courses.length} {tr('khóa học', 'courses')}
          </span>
          <button
            type="button"
            data-testid="course-catalog-toggle-add-btn"
            onClick={() => {
              setShowAddForm((v) => !v);
              setAddError(null);
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-red-800 px-3 text-xs font-bold text-white hover:bg-red-900"
          >
            <Plus className="h-3.5 w-3.5" />
            {tr('Thêm khóa học mới', 'Add course')}
          </button>
        </div>
      </div>

      {/* Add Course Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          data-testid="course-catalog-add-form"
          className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/50 p-3"
        >
          <p className="text-xs leading-relaxed text-amber-950">
            {tr(
              'Hãy tạo khóa học trên trang quản trị khóa học (izTeach) trước, sao chép Mã khóa học rồi dán vào đây để đưa lên Web cho phụ huynh đăng ký.',
              'Create the course in izTeach first, then copy its course ID and paste it here.'
            )}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Mã khóa học trên izTeach *', 'izTeach Course ID *')}
              </label>
              <input
                type="text"
                data-testid="course-add-id-input"
                value={newCourseId}
                onChange={(e) => setNewCourseId(e.target.value)}
                placeholder="VD: 6adadba969897b0002482ca5"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Tên khóa học hiển thị', 'Display title')}
              </label>
              <input
                type="text"
                data-testid="course-add-title-input"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={tr('VD: Khóa học Tiếng Trung Thiếu nhi 5', 'Course title')}
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Tên ngắn (hiện trên nút/thẻ)', 'Short name')}
              </label>
              <input
                type="text"
                value={newShortTitle}
                onChange={(e) => setNewShortTitle(e.target.value)}
                placeholder={tr('VD: Thiếu nhi 5', 'Short title')}
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Độ tuổi phù hợp', 'Age group')}
              </label>
              <input
                type="text"
                value={newAgeGroup}
                onChange={(e) => setNewAgeGroup(e.target.value)}
                placeholder="5 – 15 tuổi"
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {tr('Đường dẫn ảnh bìa (tùy chọn)', 'Cover image URL (optional)')}
              </label>
              <input
                type="text"
                value={newThumbUrl}
                onChange={(e) => setNewThumbUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
              />
            </div>
          </div>

          {addError && (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {addError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[36px] rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-700"
            >
              {tr('Đóng', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="course-add-submit-btn"
              disabled={addMutation.isPending}
              className="min-h-[36px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
            >
              {addMutation.isPending ? tr('Đang thêm...', 'Adding...') : tr('Thêm vào danh mục', 'Add course')}
            </button>
          </div>
        </form>
      )}

      {/* Search bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={tr('Tìm theo tên khóa hoặc mã khóa...', 'Search course by name or code...')}
          className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
        />
      </div>

      {/* Mobile Cards (< 768px) */}
      <div className="space-y-2 md:hidden">
        {filteredCourses.map((c) => (
          <div
            key={c.courseId}
            data-testid={`course-card-${c.courseId}`}
            className={`rounded-xl border p-3 ${
              c.active
                ? 'border-stone-200 bg-stone-50/70'
                : 'border-stone-200/70 bg-stone-100/80 opacity-75'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                    #{c.sortOrder}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      c.isCustomPrice
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-stone-200/80 text-stone-700'
                    }`}
                  >
                    {c.isCustomPrice ? tr('Giá riêng', 'Custom price') : tr('Giá chuẩn', 'Standard')}
                  </span>
                  {!c.active && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                      {tr('Đang ẩn', 'Hidden')}
                    </span>
                  )}
                </div>
                <p className="mt-1 break-words text-xs font-bold text-stone-900">{c.title}</p>
                <p className="mt-0.5 text-[11px] text-stone-600">
                  {c.isBundle
                    ? formatVnd(c.price)
                    : `${formatVnd(c.price)}/${tr('tháng', 'mo')} · ${tr('3 tháng', '3m')}: ${formatVnd(
                        c.combo3MonthsPrice || c.price * 3
                      )}`}
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditModal(c)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-bold text-stone-700"
              >
                <Pencil className="h-3.5 w-3.5" />
                {tr('Sửa', 'Edit')}
              </button>
              <button
                type="button"
                disabled={toggleActiveMutation.isPending}
                onClick={() => toggleActiveMutation.mutate(c)}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold ${
                  c.active
                    ? 'border border-stone-300 bg-white text-stone-700'
                    : 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {c.active ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {c.active ? tr('Ẩn khóa', 'Hide') : tr('Hiện lại', 'Show')}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-xl border border-stone-200 md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-stone-50 text-[11px] font-bold text-stone-700">
            <tr>
              <th className="w-14 px-3 py-2.5">{tr('Thứ tự', 'Order')}</th>
              <th className="px-3 py-2.5">{tr('Khóa học', 'Course')}</th>
              <th className="w-48 px-3 py-2.5">{tr('Giá đang áp dụng', 'Active price')}</th>
              <th className="w-28 px-3 py-2.5">{tr('Hiển thị', 'Visibility')}</th>
              <th className="w-24 px-3 py-2.5 text-right">{tr('Thao tác', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200/80 bg-white">
            {filteredCourses.map((c) => (
              <tr
                key={c.courseId}
                data-testid={`course-row-${c.courseId}`}
                className={c.active ? '' : 'bg-stone-50/80 opacity-75'}
              >
                <td className="px-3 py-2.5 font-bold text-stone-600">#{c.sortOrder}</td>
                <td className="px-3 py-2.5">
                  <p className="font-bold text-stone-900">{c.title}</p>
                  <p className="text-[11px] text-stone-500">
                    {c.shortTitle} · {c.lessonsCount} {tr('bài', 'lessons')}
                  </p>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-stone-900">
                      {c.isBundle ? formatVnd(c.price) : `${formatVnd(c.price)}/th`}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        c.isCustomPrice
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {c.isCustomPrice ? tr('Giá riêng', 'Custom') : tr('Giá chuẩn', 'Standard')}
                    </span>
                  </div>
                  {!c.isBundle && (
                    <p className="text-[11px] text-stone-500">
                      {tr('3 tháng:', '3m:')} {formatVnd(c.combo3MonthsPrice || c.price * 3)}
                    </p>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    data-testid={`course-toggle-active-${c.courseId}`}
                    disabled={toggleActiveMutation.isPending}
                    onClick={() => toggleActiveMutation.mutate(c)}
                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold ${
                      c.active
                        ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                        : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
                    }`}
                  >
                    {c.active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {c.active ? tr('Đang hiện', 'Visible') : tr('Đang ẩn', 'Hidden')}
                  </button>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    data-testid={`course-edit-btn-${c.courseId}`}
                    onClick={() => openEditModal(c)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {tr('Sửa', 'Edit')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 pb-20 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
              <h3 className="text-sm font-bold text-stone-900">
                {tr('Chỉnh sửa khóa học', 'Edit course')}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-3 space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-stone-700">
                  {tr('Tên khóa học *', 'Course title *')}
                </label>
                <input
                  type="text"
                  data-testid="course-edit-title-input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">
                    {tr('Tên ngắn', 'Short title')}
                  </label>
                  <input
                    type="text"
                    value={editShortTitle}
                    onChange={(e) => setEditShortTitle(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">
                    {tr('Nhãn nổi bật', 'Badge')}
                  </label>
                  <input
                    type="text"
                    value={editBadge}
                    onChange={(e) => setEditBadge(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">
                    {tr('Độ tuổi', 'Age group')}
                  </label>
                  <input
                    type="text"
                    value={editAgeGroup}
                    onChange={(e) => setEditAgeGroup(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700">
                      {tr('Số bài', 'Lessons')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={editLessonsCount}
                      onChange={(e) => setEditLessonsCount(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-stone-700">
                      {tr('Thứ tự', 'Order')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={editSortOrder}
                      onChange={(e) => setEditSortOrder(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">
                    {tr('Giá gốc gạch ngang (đ)', 'Strikethrough original price')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editOldPrice}
                    onChange={(e) => setEditOldPrice(formatInputVnd(e.target.value))}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">
                    {tr('Trạng thái hiển thị', 'Visibility')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditActive((v) => !v)}
                    className={`flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                      editActive
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-stone-300 bg-stone-100 text-stone-700'
                    }`}
                  >
                    {editActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {editActive ? tr('Đang hiện cho học viên', 'Visible to students') : tr('Đang ẩn', 'Hidden')}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-stone-700">
                  {tr('Đường dẫn ảnh bìa', 'Cover image URL')}
                </label>
                <input
                  type="text"
                  value={editThumbUrl}
                  onChange={(e) => setEditThumbUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs text-stone-900 focus:border-red-500 focus:outline-none"
                />
              </div>

              {/* Custom pricing block */}
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-stone-900">
                    {editing.isBundle
                      ? tr('Giá gói Trọn bộ (đ)', 'Bundle price (VND)')
                      : tr('Giá riêng cho khóa này (tùy chọn)', 'Custom price for this course (optional)')}
                  </p>
                  {!editing.isBundle && (
                    <button
                      type="button"
                      data-testid="course-use-standard-price-btn"
                      onClick={() => {
                        setEditCustomPrice('');
                        setEditCustomPrice3m('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {tr('Dùng giá chuẩn', 'Use standard price')}
                    </button>
                  )}
                </div>

                {editing.isBundle ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editCustomPrice}
                    onChange={(e) => setEditCustomPrice(formatInputVnd(e.target.value))}
                    placeholder={formatInputVnd(plans.bundle)}
                    className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                        {tr('Giá riêng 1 tháng (đ)', 'Custom 1-month (VND)')}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid="course-edit-custom-price-input"
                        value={editCustomPrice}
                        onChange={(e) => setEditCustomPrice(formatInputVnd(e.target.value))}
                        placeholder={`${tr('Chuẩn:', 'Std:')} ${formatInputVnd(plans.monthly)}`}
                        className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                        {tr('Giá riêng 3 tháng (đ)', 'Custom 3-month (VND)')}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        data-testid="course-edit-custom-price-3m-input"
                        value={editCustomPrice3m}
                        onChange={(e) => setEditCustomPrice3m(formatInputVnd(e.target.value))}
                        placeholder={`${tr('Chuẩn:', 'Std:')} ${formatInputVnd(plans.threeMonths)}`}
                        className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 focus:border-red-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {editError && (
                <p className="flex items-center gap-1.5 font-semibold text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-700"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="course-edit-save-btn"
                  disabled={updateMutation.isPending}
                  className="min-h-[38px] rounded-xl bg-red-800 px-4 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
                >
                  {updateMutation.isPending ? tr('Đang lưu...', 'Saving...') : tr('Lưu khóa học', 'Save course')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
