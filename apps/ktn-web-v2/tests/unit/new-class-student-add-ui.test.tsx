import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { clearStoredSession, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_COURSES } from '@/lib/demoData';
import type { KtnClassItem, KtnStudentRecord } from '@/types/ktn.types';

function makeStudent(overrides: Partial<KtnStudentRecord> = {}): KtnStudentRecord {
  return {
    code: '20260045',
    email: 'hocvien.thuphap@khongtunhi.com',
    name: 'Bé Ngọc Diệp',
    phone: '0901234567',
    parent_name: 'Phụ huynh Diệp',
    class_code: 'LO2-N09',
    enrolledClasses: ['LO2-N09'],
    has_live_class: true,
    has_online_courses: false,
    online_courses: [],
    studentCase: 'sll_only',
    accountStatus: 'active',
    account_status: 'active',
    syncStatus: 'synced',
    sync_status: 'synced',
    ...overrides,
  };
}

const ACTIVE_CLASSES: KtnClassItem[] = [
  {
    id: 'LO2-N09',
    name: 'LỘ 2 · Nhóm 9',
    teacher_code: 'GV003',
    teacher_email: 'gv003@khongtunhi.com',
    teacher_name: 'Cô Linh Chi',
    schedule: 'Thứ 3 & 5',
    total_lessons: 25,
    current_lesson: 12,
    active: true,
    studentCount: 6,
    created_at: '2026-11-12T08:31:56.000Z',
  },
  {
    id: 'YCT2-04',
    name: 'Lớp YCT 2',
    teacher_code: 'GV001',
    teacher_email: 'gv001@khongtunhi.com',
    teacher_name: 'Cô Thùy Dương',
    schedule: 'Thứ 4 & CN',
    total_lessons: 25,
    current_lesson: 8,
    active: true,
    studentCount: 5,
    created_at: '2026-11-15T08:31:56.000Z',
  },
  {
    id: 'LOPTHUPHAP',
    name: 'LỚP THƯ PHÁP SÁNG CN 9H30-10H30',
    teacher_code: 'GV003',
    teacher_email: 'gv003@khongtunhi.com',
    teacher_name: 'Cô Linh Chi',
    schedule: 'Chủ Nhật — 09:30–10:30',
    total_lessons: 10,
    current_lesson: 0,
    active: true,
    studentCount: 0,
    created_at: '2026-12-16T02:36:56.000Z',
  },
];

describe('New Class & Multi-Class Add-Student UX Hardening', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    useUiStore.getState().resetSessionUiState();
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({
      user: {
        id: 'ADM-SEN-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý cấp cao',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: true,
        hasOnlineCourses: true,
        onlineCourses: [],
      },
      isLoading: false,
      isRestoring: false,
      error: null,
    });
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
  });

  afterEach(() => {
    queryClient.clear();
    vi.restoreAllMocks();
  });

  it('StudentDetailDrawer preserves unsaved multi-class ticks across refetches, filters via quick search, sorts newest first, and drops archived legacy primary class on save', async () => {
    const onAssignClass = vi.fn().mockResolvedValue({ ok: true });
    const buildProps = (stu: KtnStudentRecord) => ({
      student: stu,
      open: true,
      onClose: vi.fn(),
      catalogCourses: DEMO_COURSES,
      catalogError: false,
      catalogLoading: false,
      onRetryCatalog: vi.fn(),
      classesList: ACTIVE_CLASSES,
      allStudents: [stu],
      actionError: null,
      onClearError: vi.fn(),
      isGrantingCourse: false,
      isRevokingCourse: false,
      isAssigningClass: false,
      isReplacingCourses: false,
      isUpdatingProfile: false,
      isResyncing: false,
      onGrantCourses: vi.fn().mockResolvedValue({ ok: true }),
      onRevokeCourse: vi.fn().mockResolvedValue({ ok: true }),
      onAssignClass,
      onReplaceAllCourses: vi.fn().mockResolvedValue({ ok: true }),
      onUpdateProfile: vi.fn().mockResolvedValue({ ok: true }),
      onResyncStudent: vi.fn(),
    });

    const initialStu = makeStudent({
      class_code: 'OLD-ARCHIVED',
      enrolledClasses: ['OLD-ARCHIVED', 'LO2-N09'],
    });
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <StudentDetailDrawer {...buildProps(initialStu)} />
      </QueryClientProvider>
    );

    // 1. Dropdown puts newest class (LOPTHUPHAP) at top (index 1 right after Unassigned)
    const selectEl = screen.getByTestId('drawer-class-select') as HTMLSelectElement;
    expect(selectEl.options[1]?.value).toBe('LOPTHUPHAP');

    // 2. Filter multi-class checkboxes with quick search
    const searchInput = screen.getByTestId('drawer-multiclass-search-input');
    fireEvent.change(searchInput, { target: { value: 'thư pháp' } });
    expect(screen.getByTestId('drawer-multiclass-checkbox-LOPTHUPHAP')).toBeInTheDocument();
    expect(screen.queryByTestId('drawer-multiclass-checkbox-YCT2-04')).not.toBeInTheDocument();

    // 3. Tick LOPTHUPHAP
    const thuphapCheckbox = screen.getByTestId(
      'drawer-multiclass-checkbox-LOPTHUPHAP'
    ) as HTMLInputElement;
    fireEvent.click(thuphapCheckbox);
    expect(thuphapCheckbox.checked).toBe(true);

    // 4. Re-render with a fresh student object & fresh enrolledClasses array (same values — simulates background React Query refetch)
    rerender(
      <QueryClientProvider client={queryClient}>
        <StudentDetailDrawer
          {...buildProps(
            makeStudent({
              class_code: 'OLD-ARCHIVED',
              enrolledClasses: ['OLD-ARCHIVED', 'LO2-N09'],
            })
          )}
        />
      </QueryClientProvider>
    );

    // Tick MUST still be preserved!
    expect(
      (screen.getByTestId('drawer-multiclass-checkbox-LOPTHUPHAP') as HTMLInputElement).checked
    ).toBe(true);

    // 5. Save drops archived primary OLD-ARCHIVED and submits active classes ['LO2-N09', 'LOPTHUPHAP']
    fireEvent.click(screen.getByTestId('drawer-save-multiclass-btn'));
    await waitFor(() => {
      expect(onAssignClass).toHaveBeenCalledTimes(1);
    });
    expect(onAssignClass).toHaveBeenCalledWith({
      email: 'hocvien.thuphap@khongtunhi.com',
      classCode: 'LO2-N09',
      enrolledClasses: ['LO2-N09', 'LOPTHUPHAP'],
    });
  });

  it('AdminWorkspace shows "+ Thêm học viên ngay" CTA on created class banner, pins newly created class, and expands inline roster on click', async () => {
    const initialClasses = ACTIVE_CLASSES.filter((c) => c.id !== 'LOPTHUPHAP');
    const classesStore = [...initialClasses];

    vi.spyOn(ktnApi, 'getClasses').mockImplementation(async () => [...classesStore]);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [
        {
          code: 'GV003',
          email: 'gv003@khongtunhi.com',
          name: 'Cô Linh Chi',
          active: true,
          assigned_classes: ['LO2-N09'],
          assigned_courses: [],
        },
      ],
      totalCount: 1,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-16',
      classes: [],
      summary: {
        totalClasses: 2,
        paidFullClasses: 0,
        overdueClasses: 0,
        dueSoonClasses: 0,
        collectingClasses: 0,
        unconfiguredClasses: 2,
        totalUnpaidStudents: 0,
        totalCollectedVnd: 0,
        totalRemainingVnd: 0,
      },
      paymentConfig: {
        bankId: 'MB',
        bankName: 'MB Bank',
        accountNo: '00000000',
        accountName: 'KTN',
        transferContent: 'KTN',
        qrUrl: '',
        hotline: '0900000000',
        hasBankAccount: false,
      },
    });
    vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      items: [],
      students: [],
      totalCount: 0,
      limit: 25,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: '',
      queryMs: 1,
    });
    vi.spyOn(ktnApi, 'saveClass').mockImplementation(async (payload) => {
      const created: KtnClassItem = {
        id: payload.id,
        name: payload.name,
        teacher_code: payload.teacher_code || 'GV003',
        teacher_email: payload.teacher_email || 'gv003@khongtunhi.com',
        teacher_name: 'Cô Linh Chi',
        schedule: 'Chủ Nhật — 09:30–10:30',
        total_lessons: payload.total_lessons || 10,
        current_lesson: 0,
        active: true,
        studentCount: 0,
        created_at: '2026-12-16T02:36:56.000Z',
      };
      classesStore.push(created);
      return {
        ok: true,
        created: true,
        classCode: payload.id,
        roomId: `class:${payload.id}`,
        classItem: created,
        message: `Đã tạo lớp ${payload.id}`,
      } as any;
    });
    vi.spyOn(ktnApi, 'saveClassSchedule').mockResolvedValue({ ok: true } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin/classes']}>
          <Routes>
            <Route path="/admin" element={<AdminWorkspace />} />
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Open Create Class modal
    const createBtn = await screen.findByTestId('admin-create-class-btn');
    fireEvent.click(createBtn);

    const modal = await screen.findByTestId('class-schedule-modal');
    fireEvent.change(within(modal).getByTestId('schedule-class-code-input'), {
      target: { value: 'LOPTHUPHAP' },
    });
    fireEvent.change(within(modal).getByTestId('schedule-class-name-input'), {
      target: { value: 'LỚP THƯ PHÁP SÁNG CN 9H30-10H30' },
    });
    fireEvent.click(within(modal).getByTestId('save-class-schedule-btn'));

    // Banner must show "+ Thêm học viên ngay" CTA
    const addStuCta = await screen.findByTestId('admin-created-class-add-students-btn');
    expect(addStuCta).toBeInTheDocument();

    // Clicking CTA expands LOPTHUPHAP inline roster panel right away
    fireEvent.click(addStuCta);
    await waitFor(() => {
      expect(screen.getByTestId('admin-class-row-LOPTHUPHAP')).toBeInTheDocument();
      expect(screen.getByTestId('class-inline-roster-LOPTHUPHAP')).toBeInTheDocument();
    });

    // Also verify Create Student modal dropdown on Students tab puts newest class LOPTHUPHAP first
    fireEvent.click(screen.getByTestId('admin-tab-students'));
    fireEvent.click(await screen.findByTestId('admin-open-create-student-btn'));
    const provSelect = (await screen.findByTestId(
      'provision-student-class-select'
    )) as HTMLSelectElement;
    expect(provSelect.options[1]?.value).toBe('LOPTHUPHAP');
  });
});
