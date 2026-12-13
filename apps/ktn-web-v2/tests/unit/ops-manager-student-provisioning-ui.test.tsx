import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { clearStoredSession, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_CLASSES, DEMO_COURSES } from '@/lib/demoData';
import type { KtnStudentRecord } from '@/types/ktn.types';

const HSK1_ID = '6adadba969897b0002482ca5';
const HSK2_ID = '6af2d9719a8b000002ad4bc0';
const CFK1_ID = '65e7704a9ea90c00080d5195';

const SAMPLE_STUDENT: KtnStudentRecord = {
  code: 'KTN-2026-OPS-01',
  email: 'hocvien.ops.ui@khongtunhi.com',
  name: 'Bé Vận Hành',
  phone: '0912345678',
  parent_name: 'Phụ huynh Test',
  class_code: 'YCT2-04',
  has_live_class: true,
  has_online_courses: true,
  online_courses: [
    {
      id: HSK1_ID,
      code: 'HSK1-30',
      title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
      shortTitle: 'HSK1 3.0',
      limitTime: '2025-01-01',
      expiresAt: '2025-01-01T16:59:59.999Z',
      durationPreset: '1m',
      isExpired: true,
    },
    {
      id: CFK1_ID,
      code: 'CFK-01',
      title: 'Tiếng Trung Trẻ Em (4 – 6 tuổi)',
      shortTitle: 'Trẻ Em 1',
      limitTime: null,
      expiresAt: null,
      durationPreset: 'unlimited',
      isExpired: false,
    },
  ],
  studentCase: 'both',
  accountStatus: 'ready_to_login',
  account_status: 'ready_to_login',
  syncStatus: 'synced',
  sync_status: 'synced',
};

describe('Ops Manager Student Provisioning & Duration UI Regression', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    useUiStore.getState().resetSessionUiState();
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({
      user: {
        id: 'OPS-UI-01',
        email: 'vanhanh.ui@khongtunhi.com',
        name: 'Quản lý thường 01',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'ops',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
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

  it('AdminWorkspace (ops) omits durationPreset when creating student without video courses, hides unlimited option, and defaults to 1m when courses are selected', async () => {
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(DEMO_CLASSES.slice(0, 2));
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      items: [SAMPLE_STUDENT],
      students: [SAMPLE_STUDENT],
      totalCount: 1,
      limit: 20,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: '',
      queryMs: 1,
    });
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });

    const provisionSpy = vi.spyOn(ktnApi, 'provisionStudent').mockImplementation(async (payload) => {
      const courseIds = payload.courseIds ?? [];
      return {
        ok: true,
        operationId: 'PROV-OPS-1',
        syncStatus: 'synced',
        accountStatus: 'ready_to_login',
        accountProvisioned: true,
        readyToLogin: true,
        fullySynced: true,
        accountCreated: true,
        existingAccount: false,
        credentialMode: 'new_account_initial_password',
        initialPassword: '12345678',
        student: {
          code: 'KTN-OPS-NEW',
          email: payload.email,
          name: payload.name,
          class_code: payload.classCode || null,
          has_live_class: Boolean(payload.classCode),
          has_online_courses: courseIds.length > 0,
          online_courses: [],
          studentCase: courseIds.length > 0 ? 'online_only' : 'unassigned',
        },
        message: 'OK',
      };
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin/students']}>
          <Routes>
            <Route path="/admin" element={<AdminWorkspace />} />
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const openBtn = await screen.findByTestId('admin-open-create-student-btn');
    fireEvent.click(openBtn);

    fireEvent.change(screen.getByTestId('provision-student-name-input'), {
      target: { value: 'Bé Không Khóa Video' },
    });
    fireEvent.change(screen.getByTestId('provision-student-email-input'), {
      target: { value: 'nocourse.ops@khongtunhi.com' },
    });

    fireEvent.click(screen.getByTestId('provision-student-submit-btn'));

    await waitFor(() => {
      expect(provisionSpy).toHaveBeenCalledTimes(1);
    });
    const firstCallPayload = provisionSpy.mock.calls[0][0];
    expect(firstCallPayload.courseIds).toEqual([]);
    expect(firstCallPayload.durationPreset).toBeUndefined();

    // Open modal again and select a video course
    fireEvent.click(screen.getByTestId('admin-open-create-student-btn'));
    fireEvent.change(screen.getByTestId('provision-student-name-input'), {
      target: { value: 'Bé Có Khóa Video' },
    });
    fireEvent.change(screen.getByTestId('provision-student-email-input'), {
      target: { value: 'withcourse.ops@khongtunhi.com' },
    });

    fireEvent.click(screen.getByTestId(`provision-student-course-btn-${HSK1_ID}`));

    expect(screen.queryByTestId('provision-student-duration-preset-unlimited')).toBeNull();
    const unitSelect = screen.getByTestId('provision-student-duration-unit-select');
    expect(within(unitSelect).queryByRole('option', { name: /Vĩnh viễn|Unlimited/i })).toBeNull();

    fireEvent.click(screen.getByTestId('provision-student-submit-btn'));

    await waitFor(() => {
      expect(provisionSpy).toHaveBeenCalledTimes(2);
    });
    const secondCallPayload = provisionSpy.mock.calls[1][0];
    expect(secondCallPayload.courseIds).toEqual([HSK1_ID]);
    expect(secondCallPayload.durationPreset).toBe('1m');
  });

  it('StudentDetailDrawer (isOpsManager=true) hides unlimited options, defaults grant to 1m, and locks renew mode to extend_from_current', async () => {
    const onGrantCourses = vi.fn().mockResolvedValue(undefined);
    const onSetCourseDuration = vi.fn().mockResolvedValue(undefined);

    render(
      <StudentDetailDrawer
        student={SAMPLE_STUDENT}
        open={true}
        onClose={vi.fn()}
        isOpsManager={true}
        catalogCourses={DEMO_COURSES}
        catalogError={false}
        catalogLoading={false}
        onRetryCatalog={vi.fn()}
        classesList={DEMO_CLASSES.slice(0, 2)}
        actionError={null}
        onClearError={vi.fn()}
        isGrantingCourse={false}
        isRevokingCourse={false}
        isAssigningClass={false}
        isReplacingCourses={false}
        isUpdatingProfile={false}
        isResyncing={false}
        isManagingLifecycle={false}
        isSettingCourseDuration={false}
        hasExistingOrders={false}
        onGrantCourses={onGrantCourses}
        onRevokeCourse={vi.fn().mockResolvedValue(undefined)}
        onSetCourseDuration={onSetCourseDuration}
        onAssignClass={vi.fn().mockResolvedValue(undefined)}
        onReplaceAllCourses={vi.fn().mockResolvedValue(undefined)}
        onUpdateProfile={vi.fn().mockResolvedValue(undefined)}
        onManageLifecycle={vi.fn().mockResolvedValue({ ok: true })}
        onResyncStudent={vi.fn()}
        onCopyEmail={vi.fn()}
      />
    );

    // Grant course section: no unlimited preset/unit option, submits with durationPreset: '1m'
    expect(screen.queryByTestId('drawer-grant-duration-preset-unlimited')).toBeNull();
    const grantUnitSelect = screen.getByTestId('drawer-grant-duration-unit-select');
    expect(within(grantUnitSelect).queryByRole('option', { name: /Vĩnh viễn|Unlimited/i })).toBeNull();

    fireEvent.click(screen.getByTestId(`drawer-course-option-${HSK2_ID}`));
    fireEvent.click(screen.getByTestId('drawer-grant-course-submit-btn'));

    await waitFor(() => {
      expect(onGrantCourses).toHaveBeenCalledWith(
        expect.objectContaining({
          email: SAMPLE_STUDENT.email,
          courseIds: [HSK2_ID],
          durationPreset: '1m',
        })
      );
    });

    // Unlimited course must NOT expose Gia hạn button to Ops Manager; finite course still shows it
    expect(screen.queryByTestId(`drawer-renew-course-btn-${CFK1_ID}`)).toBeNull();
    expect(screen.getByTestId(`drawer-renew-course-btn-${HSK1_ID}`)).toBeInTheDocument();

    // Renew course section: no unlimited preset, no reset-from-today mode button, saves with extend_from_current + 1m
    fireEvent.click(screen.getByTestId(`drawer-renew-course-btn-${HSK1_ID}`));
    expect(screen.queryByTestId(`drawer-renew-preset-${HSK1_ID}-unlimited`)).toBeNull();
    expect(screen.queryByTestId(`drawer-renew-mode-reset-${HSK1_ID}`)).toBeNull();

    fireEvent.click(screen.getByTestId(`drawer-save-duration-btn-${HSK1_ID}`));

    await waitFor(() => {
      expect(onSetCourseDuration).toHaveBeenCalledWith({
        studentEmail: SAMPLE_STUDENT.email,
        courseId: HSK1_ID,
        preset: '1m',
        mode: 'extend_from_current',
      });
    });
  });

  it('allows Ops Manager 1-click activation for pending_activation students via provisionStudent in both AdminWorkspace and StudentDetailDrawer', async () => {
    const pendingStudent: KtnStudentRecord = {
      code: 'KTN-2026-PEND-01',
      email: 'pending.ops@khongtunhi.com',
      name: 'Bé Chờ Kích Hoạt',
      phone: '0909123456',
      parent_name: 'Phụ huynh Pending',
      class_code: 'YCT2-04',
      cognito_user_id: null,
      has_live_class: true,
      has_online_courses: false,
      online_courses: [],
      studentCase: 'sll_only',
      accountStatus: 'pending_activation',
      account_status: 'pending_activation',
      syncStatus: 'pending_activation',
      sync_status: 'pending_activation',
    };

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(DEMO_CLASSES.slice(0, 2));
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      items: [pendingStudent],
      students: [pendingStudent],
      totalCount: 1,
      limit: 20,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: '',
      queryMs: 1,
    });
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    const retrySyncSpy = vi.spyOn(ktnApi, 'retrySyncItem');
    const provisionSpy = vi.spyOn(ktnApi, 'provisionStudent').mockResolvedValue({
      ok: true,
      operationId: 'ACT-OPS-1',
      syncStatus: 'synced',
      accountStatus: 'active',
      accountProvisioned: true,
      readyToLogin: true,
      fullySynced: true,
      accountCreated: true,
      existingAccount: false,
      credentialMode: 'new_account_initial_password',
      initialPassword: '12345678',
      student: {
        ...pendingStudent,
        cognito_user_id: '00000000-0000-4000-8000-000000000001',
        accountStatus: 'active',
        syncStatus: 'synced',
      },
      message: 'OK',
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin/students']}>
          <Routes>
            <Route path="/admin" element={<AdminWorkspace />} />
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const activateRowBtn = await screen.findByTestId(`admin-activate-pending-btn-${pendingStudent.email}`);
    fireEvent.click(activateRowBtn);

    await waitFor(() => {
      expect(provisionSpy).toHaveBeenCalledTimes(1);
    });
    expect(retrySyncSpy).not.toHaveBeenCalled();
    expect(provisionSpy.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        email: pendingStudent.email,
        name: pendingStudent.name,
        classCode: 'YCT2-04',
        courseIds: [],
      })
    );
    expect(provisionSpy.mock.calls[0][0].durationPreset).toBeUndefined();

    // Verify StudentDetailDrawer also renders the 1-click activate button for Ops Manager on pending_activation student
    const onResyncStudent = vi.fn();
    render(
      <StudentDetailDrawer
        student={pendingStudent}
        open={true}
        onClose={vi.fn()}
        isOpsManager={true}
        catalogCourses={DEMO_COURSES}
        catalogError={false}
        catalogLoading={false}
        onRetryCatalog={vi.fn()}
        classesList={DEMO_CLASSES.slice(0, 2)}
        actionError={null}
        onClearError={vi.fn()}
        isGrantingCourse={false}
        isRevokingCourse={false}
        isAssigningClass={false}
        isReplacingCourses={false}
        isUpdatingProfile={false}
        isResyncing={false}
        isManagingLifecycle={false}
        isSettingCourseDuration={false}
        hasExistingOrders={false}
        onGrantCourses={vi.fn().mockResolvedValue(undefined)}
        onRevokeCourse={vi.fn().mockResolvedValue(undefined)}
        onSetCourseDuration={vi.fn().mockResolvedValue(undefined)}
        onAssignClass={vi.fn().mockResolvedValue(undefined)}
        onReplaceAllCourses={vi.fn().mockResolvedValue(undefined)}
        onUpdateProfile={vi.fn().mockResolvedValue(undefined)}
        onManageLifecycle={vi.fn().mockResolvedValue({ ok: true })}
        onResyncStudent={onResyncStudent}
        onCopyEmail={vi.fn()}
      />
    );

    const drawerActivateBtn = screen.getByTestId('drawer-resync-student-btn');
    expect(drawerActivateBtn.textContent).toMatch(/Kích hoạt tài khoản|Activate account/i);
    fireEvent.click(drawerActivateBtn);
    expect(onResyncStudent).toHaveBeenCalledWith(pendingStudent);
  });
});
