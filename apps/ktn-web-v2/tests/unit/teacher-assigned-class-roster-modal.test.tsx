import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TeacherDetailDrawer } from '@/features/admin/components/TeacherDetailDrawer';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_CLASSES, DEMO_COURSES } from '@/lib/demoData';
import type { KtnClassItem, KtnStudentRecord, KtnTeacherRecord } from '@/types/ktn.types';

const SAMPLE_TEACHER_1: KtnTeacherRecord = {
  code: 'GV034',
  name: 'Cô Hân Giang',
  email: 'gv034@khongtunhi.com',
  active: true,
  assigned_classes: ['YCT2-04', 'ARCHIVE-OLD'],
  assigned_courses: [],
};

const SAMPLE_TEACHER_2: KtnTeacherRecord = {
  code: 'GV035',
  name: 'Cô Thu Hà',
  email: 'gv035@khongtunhi.com',
  active: true,
  assigned_classes: ['YCT3-02'],
  assigned_courses: [],
};

const MIXED_CASE_CLASSES: KtnClassItem[] = [
  {
    id: 'yct2-04',
    name: 'Lớp YCT 2 · Nhóm 4',
    teacher_code: 'GV034',
    teacher_name: 'Cô Hân Giang',
    schedule: 'T3 & T5 · 19:30',
    total_lessons: 24,
    current_lesson: 8,
    active: true,
    studentCount: 3,
  },
  ...DEMO_CLASSES.filter((c) => c.id !== 'YCT2-04'),
];

const SAMPLE_ROSTER_STUDENTS: KtnStudentRecord[] = [
  {
    code: '20260001',
    email: '20260001@khongtunhi.com',
    name: 'Bé Nguyễn Minh Anh',
    phone: '0901000001',
    class_code: 'YCT2-04',
    has_live_class: true,
    has_online_courses: false,
    online_courses: [],
    studentCase: 'sll_only',
    accountStatus: 'ready_to_login',
    lifecycleStatus: 'active',
  },
  {
    code: '20260002',
    email: 'trankhang@khongtunhi.com',
    name: 'Bé Trần Minh Khang',
    phone: '0901000002',
    class_code: 'YCT2-04',
    has_live_class: true,
    has_online_courses: true,
    online_courses: [],
    studentCase: 'both',
    accountStatus: 'pending_activation',
    lifecycleStatus: 'active',
  },
  {
    code: '20260003',
    email: 'lethao@khongtunhi.com',
    name: 'Bé Lê Phương Thảo',
    class_code: 'YCT2-04',
    has_live_class: true,
    has_online_courses: false,
    online_courses: [],
    studentCase: 'sll_only',
    accountStatus: 'suspended',
    lifecycleStatus: 'suspended',
  },
];

describe('Admin Teacher Assigned Class Roster Pop-up', () => {
  const originalClipboard = navigator.clipboard;
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ lang: 'vi', isDemoMode: false, toasts: [], notifDropdownOpen: false });
    useAuthStore.setState({
      user: {
        id: 'ADM-01',
        code: 'ADMIN-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
        role: 'admin',
        roles: ['admin'],
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });

    writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
  });

  it('1. renders standalone WITHOUT QueryClientProvider, shows assigned classes at top (case-insensitive + archived), and collapses edit checklist', () => {
    render(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_1}
        open={true}
        onClose={vi.fn()}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));

    const assignedSection = screen.getByTestId('teacher-assigned-classes-section');
    expect(assignedSection).toHaveTextContent('Các lớp đã phân công (2)');
    expect(screen.getByTestId('teacher-assigned-class-btn-YCT2-04')).toHaveTextContent('Lớp YCT 2 · Nhóm 4');
    expect(screen.getByTestId('teacher-assigned-class-btn-YCT2-04')).toHaveTextContent('3 HV');
    expect(screen.getByTestId('teacher-assigned-class-btn-ARCHIVE-OLD')).toBeInTheDocument();

    // Edit checklist starts collapsed when teacher already has assigned classes
    const toggleBtn = screen.getByTestId('teacher-toggle-edit-classes-btn');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('teacher-edit-classes-search')).toBeNull();

    // Expanding shows case-insensitive checked state for mixed-case class id 'yct2-04'
    fireEvent.click(toggleBtn);
    const searchInput = screen.getByTestId('teacher-edit-classes-search');
    fireEvent.change(searchInput, { target: { value: 'yct2-04' } });
    const checkbox = screen
      .getByTestId('teacher-edit-assignments-section')
      .querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });

  it('2. clicking an assigned class opens z-[60] pop-up, loads students via ktnApi.searchStudents, and renders name/account email/code/status', async () => {
    const searchSpy = vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      items: SAMPLE_ROSTER_STUDENTS,
      students: SAMPLE_ROSTER_STUDENTS,
      totalCount: SAMPLE_ROSTER_STUDENTS.length,
      limit: 500,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: '',
      queryMs: 4,
    });

    render(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_1}
        open={true}
        onClose={vi.fn()}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));
    fireEvent.click(screen.getByTestId('teacher-assigned-class-btn-YCT2-04'));

    const modal = screen.getByTestId('assigned-class-students-modal');
    expect(modal.className).toContain('z-[60]');

    await waitFor(() => {
      expect(screen.getByTestId('assigned-class-students-list')).toBeInTheDocument();
    });

    expect(searchSpy).toHaveBeenCalledWith(
      { classCode: 'YCT2-04', limit: 500, offset: 0 },
      expect.any(AbortSignal)
    );

    const row1 = screen.getByTestId('class-roster-student-20260001@khongtunhi.com');
    expect(row1).toHaveTextContent('Bé Nguyễn Minh Anh');
    expect(row1).toHaveTextContent('20260001@khongtunhi.com');
    expect(row1).toHaveTextContent('20260001');
    expect(row1).toHaveTextContent('Đang hoạt động');

    const row2 = screen.getByTestId('class-roster-student-trankhang@khongtunhi.com');
    expect(row2).toHaveTextContent('Chờ kích hoạt');

    const row3 = screen.getByTestId('class-roster-student-lethao@khongtunhi.com');
    expect(row3).toHaveTextContent('Tạm khóa');
  });

  it('3. searches roster locally, copies single/all emails, invokes onOpenStudentProfile, and closes ONLY modal on Escape', async () => {
    const onCloseDrawer = vi.fn();
    const onOpenStudent = vi.fn();
    const onLoadStudents = vi.fn().mockResolvedValue(SAMPLE_ROSTER_STUDENTS);

    render(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_1}
        open={true}
        onClose={onCloseDrawer}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
        onLoadClassStudents={onLoadStudents}
        onOpenStudentProfile={onOpenStudent}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));
    fireEvent.click(screen.getByTestId('teacher-assigned-class-btn-YCT2-04'));

    await waitFor(() => {
      expect(screen.getByTestId('assigned-class-students-list')).toBeInTheDocument();
    });

    // Copy single email
    fireEvent.click(screen.getByTestId('class-roster-copy-email-20260001@khongtunhi.com'));
    expect(writeTextMock).toHaveBeenCalledWith('20260001@khongtunhi.com');

    // Copy all emails
    fireEvent.click(screen.getByTestId('class-roster-copy-all-emails-btn'));
    expect(writeTextMock).toHaveBeenLastCalledWith(
      '20260001@khongtunhi.com\ntrankhang@khongtunhi.com\nlethao@khongtunhi.com'
    );

    // Search accent-insensitively by Vietnamese name
    const searchInput = screen.getByTestId('class-roster-search-input');
    fireEvent.change(searchInput, { target: { value: 'minh anh' } });
    expect(screen.getByTestId('class-roster-student-20260001@khongtunhi.com')).toBeInTheDocument();
    expect(screen.queryByTestId('class-roster-student-lethao@khongtunhi.com')).toBeNull();

    // Search by student code
    fireEvent.change(searchInput, { target: { value: '20260002' } });
    expect(screen.queryByTestId('class-roster-student-20260001@khongtunhi.com')).toBeNull();
    expect(screen.getByTestId('class-roster-student-trankhang@khongtunhi.com')).toBeInTheDocument();

    // Open student profile callback
    fireEvent.click(screen.getByTestId('class-roster-open-student-trankhang@khongtunhi.com'));
    expect(onOpenStudent).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'trankhang@khongtunhi.com', code: '20260002' })
    );

    // Clear search then press Escape -> closes modal cleanly while keeping TeacherDetailDrawer open
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('assigned-class-students-modal')).toBeNull();
    expect(screen.getByTestId('teacher-detail-drawer')).toBeInTheDocument();
    expect(onCloseDrawer).not.toHaveBeenCalled();
  });

  it('4. resets inspecting modal cleanly when switching teachers', async () => {
    const onLoadStudents = vi.fn().mockResolvedValue(SAMPLE_ROSTER_STUDENTS);

    const { rerender } = render(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_1}
        open={true}
        onClose={vi.fn()}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
        onLoadClassStudents={onLoadStudents}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));
    fireEvent.click(screen.getByTestId('teacher-assigned-class-btn-YCT2-04'));
    await waitFor(() => {
      expect(screen.getByTestId('assigned-class-students-modal')).toBeInTheDocument();
    });

    rerender(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_2}
        open={true}
        onClose={vi.fn()}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
        onLoadClassStudents={onLoadStudents}
      />
    );

    expect(screen.queryByTestId('assigned-class-students-modal')).toBeNull();
    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));
    expect(screen.getByTestId('teacher-assigned-class-btn-YCT3-02')).toBeInTheDocument();
  });

  it('5. clicking class badge in AdminWorkspace opens TeacherDetailDrawer Assignments tab and roster pop-up immediately', async () => {
    useUiStore.setState({ isDemoMode: true });
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    render(
      <MemoryRouter initialEntries={['/admin/teachers']}>
        <QueryClientProvider client={qc}>
          <Routes>
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('admin-teacher-class-badge-linh.lam@khongtunhi.com-YCT2-04')
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByTestId('admin-teacher-class-badge-linh.lam@khongtunhi.com-YCT2-04')
    );

    await waitFor(() => {
      expect(screen.getByTestId('assigned-class-students-modal')).toBeInTheDocument();
    });
    expect(screen.getByTestId('teacher-assigned-classes-section')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByTestId('class-roster-student-hoangngan@khongtunhi.com')
      ).toHaveTextContent('Bé Nguyễn Hoàng Ngân');
    });
  });

  it('6. renders English labels accurately when lang is en', async () => {
    useUiStore.setState({ lang: 'en' });
    const onLoadStudents = vi.fn().mockResolvedValue(SAMPLE_ROSTER_STUDENTS);

    render(
      <TeacherDetailDrawer
        teacher={SAMPLE_TEACHER_1}
        open={true}
        onClose={vi.fn()}
        classesList={MIXED_CASE_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
        onLoadClassStudents={onLoadStudents}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-drawer-tab-assignments'));
    expect(screen.getByTestId('teacher-assigned-classes-section')).toHaveTextContent(
      'Assigned classes (2)'
    );
    expect(screen.getByTestId('teacher-assigned-class-btn-YCT2-04')).toHaveTextContent(
      'View students'
    );

    fireEvent.click(screen.getByTestId('teacher-assigned-class-btn-YCT2-04'));
    await waitFor(() => {
      expect(screen.getByTestId('assigned-class-students-list')).toBeInTheDocument();
    });

    const modal = screen.getByTestId('assigned-class-students-modal');
    expect(modal).toHaveTextContent('3 students');
    expect(modal).toHaveTextContent('Account:');
    expect(modal).toHaveTextContent('Copy all emails');
    expect(modal).toHaveTextContent('Suspended');
  });
});
