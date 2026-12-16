import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { clearStoredSession, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_CLASSES, DEMO_COURSES } from '@/lib/demoData';
import type { KtnClassItem, KtnStudentRecord } from '@/types/ktn.types';

const TEST_CLASSES: KtnClassItem[] = [
  {
    ...DEMO_CLASSES[0],
    id: 'YCT2-04',
    name: 'Lớp YCT 2 Thứ 3 & 5',
    studentCount: 2,
    active: true,
  },
  {
    ...DEMO_CLASSES[1],
    id: 'HSK1-01',
    name: 'Lớp HSK 1 Tối 2-6',
    studentCount: 1,
    active: true,
  },
  {
    ...DEMO_CLASSES[2],
    id: 'YCT1-01',
    name: 'Lớp YCT 1 Tối 2-4',
    studentCount: 1,
    active: true,
  },
];

function buildStudent(overrides: Partial<KtnStudentRecord>): KtnStudentRecord {
  return {
    code: 'KTN-STU-01',
    email: 'stu1@khongtunhi.com',
    name: 'Bé Học Viên',
    phone: '0901000001',
    parent_name: 'Phụ huynh',
    class_code: 'YCT2-04',
    enrolledClasses: ['YCT2-04'],
    has_live_class: true,
    has_online_courses: false,
    online_courses: [],
    studentCase: 'sll_only',
    accountStatus: 'ready_to_login',
    account_status: 'ready_to_login',
    syncStatus: 'synced',
    sync_status: 'synced',
    ...overrides,
  };
}

function renderClassesTab(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin/classes']}>
        <Routes>
          <Route path="/admin" element={<AdminWorkspace />} />
          <Route path="/admin/:section" element={<AdminWorkspace />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Admin Class Inline Student Roster (View, Add, Edit/Transfer, Remove, Delete)', () => {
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

  it('expands class roster inline, adds existing multi-class student, creates new student without durationPreset, edits & transfers class, and removes single/multi-class students cleanly', async () => {
    let storeStudents: KtnStudentRecord[] = [
      buildStudent({
        code: 'KTN-01',
        email: 'single@khongtunhi.com',
        name: 'Bé Một Lớp',
        phone: '0911111111',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
      }),
      buildStudent({
        code: 'KTN-02',
        email: 'multi@khongtunhi.com',
        name: 'Bé Hai Lớp',
        phone: '0922222222',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04', 'HSK1-01'],
      }),
      buildStudent({
        code: 'KTN-03',
        email: 'other@khongtunhi.com',
        name: 'Bé Lớp Khác',
        phone: '0933333333',
        class_code: 'YCT1-01',
        enrolledClasses: ['YCT1-01'],
      }),
    ];

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(TEST_CLASSES);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-14',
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
        accountName: 'HOC VIEN KTN',
        transferContent: 'KTN HOC PHI',
        qrUrl: '',
        hotline: '0900000000',
        hasBankAccount: false,
      },
    });

    const searchSpy = vi.spyOn(ktnApi, 'searchStudents').mockImplementation(async (params) => {
      let rows = [...storeStudents];
      if (params.classCode) {
        const target = params.classCode.trim().toUpperCase();
        rows = rows.filter(
          (s) =>
            s.class_code?.toUpperCase() === target ||
            (s.enrolledClasses || []).some((c) => c.toUpperCase() === target)
        );
      }
      if (params.q) {
        const qLower = params.q.trim().toLowerCase();
        rows = rows.filter((s) =>
          [s.name, s.email, s.code, s.phone].filter(Boolean).join(' ').toLowerCase().includes(qLower)
        );
      }
      return {
        ok: true,
        items: rows,
        students: rows,
        totalCount: rows.length,
        limit: params.limit || 20,
        offset: params.offset || 0,
        hasMore: false,
        nextCursor: null,
        query: params.q || '',
        queryMs: 1,
      };
    });

    const assignSpy = vi.spyOn(ktnApi, 'assignStudentClass').mockImplementation(async (params) => {
      const targetEmail = params.email.trim().toLowerCase();
      storeStudents = storeStudents.map((s) => {
        if (s.email.toLowerCase() !== targetEmail) return s;
        const nextEnrolled = Array.isArray(params.enrolledClasses)
          ? params.enrolledClasses
          : params.classCode
            ? [params.classCode]
            : [];
        return {
          ...s,
          class_code: params.classCode,
          enrolledClasses: nextEnrolled,
          has_live_class: Boolean(params.classCode || nextEnrolled.length > 0),
        };
      });
      const updated = storeStudents.find((s) => s.email.toLowerCase() === targetEmail)!;
      return { ok: true, student: updated, message: 'OK' };
    });

    const updateProfileSpy = vi
      .spyOn(ktnApi, 'updateStudentProfile')
      .mockImplementation(async (params) => {
        const targetEmail = params.email.trim().toLowerCase();
        storeStudents = storeStudents.map((s) =>
          s.email.toLowerCase() === targetEmail
            ? {
                ...s,
                name: params.name,
                phone: params.phone ?? s.phone,
                parent_name: params.parentName ?? s.parent_name,
              }
            : s
        );
        const updated = storeStudents.find((s) => s.email.toLowerCase() === targetEmail)!;
        return { ok: true, student: updated, message: 'OK' };
      });

    const provisionSpy = vi.spyOn(ktnApi, 'provisionStudent').mockImplementation(async (payload) => {
      const created = buildStudent({
        code: 'KTN-NEW-99',
        email: payload.email.toLowerCase(),
        name: payload.name,
        phone: payload.phone || '',
        parent_name: payload.parentName || '',
        class_code: payload.classCode || null,
        enrolledClasses: payload.classCode ? [payload.classCode] : [],
      });
      storeStudents = [created, ...storeStudents];
      return {
        ok: true,
        operationId: 'PROV-INLINE-1',
        syncStatus: 'synced',
        accountStatus: 'ready_to_login',
        accountProvisioned: true,
        readyToLogin: true,
        fullySynced: true,
        accountCreated: true,
        existingAccount: false,
        credentialMode: 'new_account_initial_password',
        initialPassword: '12345678',
        student: created,
        message: 'Đã tạo học viên mới!',
      };
    });

    renderClassesTab(queryClient);

    // 1. Open inline roster via "Học viên" button on YCT2-04
    const toggleBtn = await screen.findByTestId('admin-class-students-btn-YCT2-04');
    fireEvent.click(toggleBtn);

    const inlinePanel = await screen.findByTestId('class-inline-roster-YCT2-04');
    expect(await within(inlinePanel).findByText('Bé Một Lớp')).toBeInTheDocument();
    expect(within(inlinePanel).getByText('Bé Hai Lớp')).toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ classCode: 'YCT2-04' }),
      expect.any(AbortSignal)
    );

    // 2. Add existing student from YCT1-01 -> preserves multi-class ['YCT1-01', 'YCT2-04']
    fireEvent.click(screen.getByTestId('class-roster-add-toggle-YCT2-04'));
    const existingSearch = screen.getByTestId('class-roster-existing-search-YCT2-04');
    fireEvent.change(existingSearch, { target: { value: 'other@khongtunhi.com' } });

    const addExistingBtn = await screen.findByTestId('class-roster-add-existing-btn-other@khongtunhi.com');
    fireEvent.click(addExistingBtn);

    await waitFor(() => {
      expect(assignSpy).toHaveBeenCalledWith({
        email: 'other@khongtunhi.com',
        classCode: 'YCT1-01',
        enrolledClasses: ['YCT1-01', 'YCT2-04'],
      });
    });
    const addedRow = await screen.findByTestId(
      'class-inline-student-row-YCT2-04-other@khongtunhi.com'
    );
    expect(within(addedRow).getByText('Bé Lớp Khác')).toBeInTheDocument();

    // 3. Switch to "Tạo học viên mới" and create a student directly in YCT2-04
    fireEvent.click(screen.getByTestId('class-roster-add-tab-new-YCT2-04'));
    fireEvent.change(screen.getByTestId('class-roster-new-name-YCT2-04'), {
      target: { value: 'Bé Mới Tinh' },
    });
    fireEvent.change(screen.getByTestId('class-roster-new-email-YCT2-04'), {
      target: { value: 'moi.tinh@khongtunhi.com' },
    });
    fireEvent.change(screen.getByTestId('class-roster-new-phone-YCT2-04'), {
      target: { value: '0988777666' },
    });
    fireEvent.click(screen.getByTestId('class-roster-create-submit-YCT2-04'));

    await waitFor(() => {
      expect(provisionSpy).toHaveBeenCalledTimes(1);
    });
    const provArg = provisionSpy.mock.calls[0][0];
    expect(provArg.classCode).toBe('YCT2-04');
    expect(provArg.courseIds).toEqual([]);
    expect(provArg.durationPreset).toBeUndefined();
    expect(await within(inlinePanel).findByText('Bé Mới Tinh')).toBeInTheDocument();

    // 4. Edit profile & transfer "Bé Một Lớp" from YCT2-04 -> HSK1-01
    fireEvent.click(screen.getByTestId('class-inline-edit-btn-single@khongtunhi.com'));
    fireEvent.change(screen.getByTestId('class-inline-edit-name-single@khongtunhi.com'), {
      target: { value: 'Bé Một Lớp (Đã sửa)' },
    });
    fireEvent.change(screen.getByTestId('class-inline-edit-class-single@khongtunhi.com'), {
      target: { value: 'HSK1-01' },
    });
    fireEvent.click(screen.getByTestId('class-inline-save-edit-btn-single@khongtunhi.com'));

    await waitFor(() => {
      expect(updateProfileSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'single@khongtunhi.com',
          name: 'Bé Một Lớp (Đã sửa)',
        })
      );
      expect(assignSpy).toHaveBeenCalledWith({
        email: 'single@khongtunhi.com',
        classCode: 'HSK1-01',
        enrolledClasses: ['HSK1-01'],
      });
    });

    await waitFor(() => {
      expect(
        screen.queryByTestId('class-inline-student-row-YCT2-04-single@khongtunhi.com')
      ).not.toBeInTheDocument();
    });

    // 5. Remove multi-class student ("Bé Hai Lớp") from YCT2-04 -> keeps HSK1-01
    fireEvent.click(screen.getByTestId('class-inline-remove-btn-multi@khongtunhi.com'));
    fireEvent.click(screen.getByTestId('class-inline-confirm-remove-btn-multi@khongtunhi.com'));

    await waitFor(() => {
      expect(assignSpy).toHaveBeenCalledWith({
        email: 'multi@khongtunhi.com',
        classCode: 'HSK1-01',
        enrolledClasses: ['HSK1-01'],
      });
      expect(
        screen.queryByTestId('class-inline-student-row-YCT2-04-multi@khongtunhi.com')
      ).not.toBeInTheDocument();
    });

    // 6. Remove remaining single-class student ("Bé Mới Tinh") -> classCode becomes null
    fireEvent.click(screen.getByTestId('class-inline-remove-btn-moi.tinh@khongtunhi.com'));
    fireEvent.click(screen.getByTestId('class-inline-confirm-remove-btn-moi.tinh@khongtunhi.com'));

    await waitFor(() => {
      expect(assignSpy).toHaveBeenCalledWith({
        email: 'moi.tinh@khongtunhi.com',
        classCode: null,
        enrolledClasses: [],
      });
    });
  });

  it('enforces 2-tier permissions: Senior Admin can delete student account inline while Ops Manager can add/edit/remove but does not see Delete account button', async () => {
    const stu = buildStudent({
      code: 'KTN-DEL-1',
      email: 'todel@khongtunhi.com',
      name: 'Bé Kiểm Quyền',
      class_code: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });
    let liveStudents = [stu];

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(TEST_CLASSES);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'searchStudents').mockImplementation(async () => ({
      ok: true,
      items: liveStudents,
      students: liveStudents,
      totalCount: liveStudents.length,
      limit: 20,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: '',
      queryMs: 1,
    }));
    const lifecycleSpy = vi
      .spyOn(ktnApi, 'manageStudentLifecycle')
      .mockImplementation(async (params) => {
        liveStudents = [];
        return {
          ok: true,
          email: params.email,
          action: params.action,
          status: 'deleted',
          message: 'Đã xóa tài khoản!',
        };
      });

    // Case A: Ops Manager -> sees Add, Edit, Remove, Profile; does NOT see Delete account
    useAuthStore.setState({
      user: {
        id: 'OPS-01',
        email: 'vanhanh@khongtunhi.com',
        name: 'Quản lý vận hành',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'ops',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });

    const opsView = renderClassesTab(queryClient);
    fireEvent.click(await screen.findByTestId('admin-class-students-btn-YCT2-04'));
    await screen.findByTestId('class-inline-student-row-YCT2-04-todel@khongtunhi.com');

    expect(screen.getByTestId('class-roster-add-toggle-YCT2-04')).toBeInTheDocument();
    expect(screen.getByTestId('class-inline-edit-btn-todel@khongtunhi.com')).toBeInTheDocument();
    expect(screen.getByTestId('class-inline-remove-btn-todel@khongtunhi.com')).toBeInTheDocument();
    expect(screen.queryByTestId('class-inline-delete-btn-todel@khongtunhi.com')).not.toBeInTheDocument();
    opsView.unmount();

    // Case B: Senior Admin -> sees Delete account and invokes manageStudentLifecycle(delete)
    queryClient.clear();
    useAuthStore.setState({
      user: {
        id: 'SEN-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý cấp cao',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });

    renderClassesTab(queryClient);
    fireEvent.click(await screen.findByTestId('admin-class-students-btn-YCT2-04'));
    const delBtn = await screen.findByTestId('class-inline-delete-btn-todel@khongtunhi.com');
    fireEvent.click(delBtn);
    fireEvent.click(screen.getByTestId('class-inline-confirm-delete-btn-todel@khongtunhi.com'));

    await waitFor(() => {
      expect(lifecycleSpy).toHaveBeenCalledWith({
        email: 'todel@khongtunhi.com',
        action: 'delete',
        confirmDelete: true,
        reason: expect.stringContaining('YCT2-04'),
      });
    });
  });

  it('works smoothly in Demo Mode when clicking student count badge to expand, add, edit, and remove students', async () => {
    useUiStore.setState({ isDemoMode: true });
    renderClassesTab(queryClient);

    // Click directly on the "1 học viên" badge on YCT2-04
    const countBtn = await screen.findByTestId('class-student-count-YCT2-04');
    fireEvent.click(countBtn);

    const panel = await screen.findByTestId('class-inline-roster-YCT2-04');
    expect(await within(panel).findByText('Bé Nguyễn Hoàng Ngân')).toBeInTheDocument();

    // Add a new student in Demo Mode
    fireEvent.click(screen.getByTestId('class-roster-add-toggle-YCT2-04'));
    fireEvent.click(screen.getByTestId('class-roster-add-tab-new-YCT2-04'));
    fireEvent.change(screen.getByTestId('class-roster-new-name-YCT2-04'), {
      target: { value: 'Bé Demo Mới' },
    });
    fireEvent.change(screen.getByTestId('class-roster-new-email-YCT2-04'), {
      target: { value: 'demo.moi@khongtunhi.com' },
    });
    fireEvent.click(screen.getByTestId('class-roster-create-submit-YCT2-04'));

    expect(await within(panel).findByText('Bé Demo Mới')).toBeInTheDocument();
  });

  it('enforces inline roster UX guards: blocks duplicate same-class email, supports quick-switch to create new, handles partial edit failure, displays suspended count clearly, and sends update_profile action', async () => {
    const stuSuspended = buildStudent({
      code: 'KTN-SUSP-01',
      email: 'susp@khongtunhi.com',
      name: 'Bé Tạm Khóa',
      phone: '0988777666',
      class_code: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
      accountStatus: 'suspended',
      account_status: 'suspended',
      lifecycleStatus: 'suspended',
    });
    const stuActive = buildStudent({
      code: 'KTN-ACT-01',
      email: 'active@khongtunhi.com',
      name: 'Bé Đang Học',
      phone: '0911223344',
      parent_name: 'Mẹ Lan',
      class_code: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(TEST_CLASSES);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-14',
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
        accountName: 'HOC VIEN KTN',
        transferContent: 'KTN HOC PHI',
        qrUrl: '',
        hotline: '0900000000',
        hasBankAccount: false,
      },
    });
    vi.spyOn(ktnApi, 'searchStudents').mockImplementation(async (params) => {
      if (params?.classCode === 'YCT2-04') {
        const items = [stuActive, stuSuspended];
        return {
          ok: true,
          items,
          students: items,
          totalCount: 2,
          limit: 500,
          offset: 0,
          hasMore: false,
          nextCursor: null,
          query: params.q || '',
          queryMs: 1,
        };
      }
      return {
        ok: true,
        items: [],
        students: [],
        totalCount: 0,
        limit: 15,
        offset: 0,
        hasMore: false,
        nextCursor: null,
        query: params?.q || '',
        queryMs: 1,
      };
    });

    const provisionSpy = vi.spyOn(ktnApi, 'provisionStudent').mockResolvedValue({
      ok: true,
      operationId: 'PROV-UX-1',
      syncStatus: 'synced',
      accountStatus: 'ready_to_login',
      accountProvisioned: true,
      readyToLogin: true,
      fullySynced: true,
      accountCreated: true,
      existingAccount: false,
      credentialMode: 'new_account_initial_password',
      initialPassword: '12345678',
      student: buildStudent({
        code: 'KTN-UX-1',
        email: 'brandnew@khongtunhi.com',
        name: 'Bé Mới PreFill',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
      }),
      message: 'OK',
    });

    const manageCoursesSpy = vi
      .spyOn(ktnApi, 'manageStudentCourses')
      .mockImplementation(async (payload) => {
        if (payload.action === 'assign_class') {
          throw new Error('Không thể chuyển lớp lúc này');
        }
        return {
          student: { ...stuActive, name: payload.name || stuActive.name },
          message: 'Đã lưu hồ sơ',
        };
      });

    renderClassesTab(queryClient);
    fireEvent.click(await screen.findByTestId('admin-class-students-btn-YCT2-04'));

    const panel = await screen.findByTestId('class-inline-roster-YCT2-04');
    // 1. Transparent count breakdown when suspended student exists
    expect(await within(panel).findByText(/1 đang học · 1 tạm khóa/)).toBeInTheDocument();

    // 2. Quick switch from empty existing search pre-fills email in Create New tab
    fireEvent.click(screen.getByTestId('class-roster-add-toggle-YCT2-04'));
    fireEvent.change(screen.getByTestId('class-roster-existing-search-YCT2-04'), {
      target: { value: 'active@khongtunhi.com' },
    });
    const quickSwitchBtn = await screen.findByTestId(
      'class-roster-quick-switch-new-YCT2-04'
    );
    fireEvent.click(quickSwitchBtn);

    const newEmailInput = screen.getByTestId('class-roster-new-email-YCT2-04') as HTMLInputElement;
    expect(newEmailInput.value).toBe('active@khongtunhi.com');

    // 3. Submitting an email already in class blocks request & shows warning
    fireEvent.change(screen.getByTestId('class-roster-new-name-YCT2-04'), {
      target: { value: 'Trùng Email' },
    });
    expect(
      screen.getByTestId('class-roster-new-email-exists-YCT2-04')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('class-roster-create-submit-YCT2-04'));
    expect(provisionSpy).not.toHaveBeenCalled();

    // Change email to brand new -> submit passes preserveExistingClasses: true
    fireEvent.change(newEmailInput, {
      target: { value: 'brandnew@khongtunhi.com' },
    });
    fireEvent.click(screen.getByTestId('class-roster-create-submit-YCT2-04'));
    await waitFor(() => {
      expect(provisionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'brandnew@khongtunhi.com',
          classCode: 'YCT2-04',
          preserveExistingClasses: true,
        })
      );
    });

    // 4. Edit profile + transfer class partial failure: updateStudentProfile sends action: 'update_profile',
    // and when assign_class throws, panel shows clear partial-failure banner
    fireEvent.click(screen.getByTestId('class-inline-edit-btn-active@khongtunhi.com'));
    fireEvent.change(screen.getByTestId('class-inline-edit-name-active@khongtunhi.com'), {
      target: { value: 'Bé Đang Học Sửa' },
    });
    fireEvent.change(screen.getByTestId('class-inline-edit-class-active@khongtunhi.com'), {
      target: { value: 'HSK1-01' },
    });
    expect(
      screen.getByTestId('class-inline-transfer-hint-active@khongtunhi.com')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('class-inline-save-edit-btn-active@khongtunhi.com'));

    await waitFor(() => {
      expect(manageCoursesSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'update_profile',
          email: 'active@khongtunhi.com',
          name: 'Bé Đang Học Sửa',
        })
      );
      expect(screen.getByTestId('class-inline-error-YCT2-04')).toHaveTextContent(
        'Đã lưu thông tin hồ sơ, nhưng chưa chuyển được lớp'
      );
    });
  });

  it('auto-focuses inputs on Add/Edit and renders a working bottom collapse button when roster has >= 4 students', async () => {
    const fourStudents = [1, 2, 3, 4].map((i) =>
      buildStudent({
        code: `KTN-0${i}`,
        email: `stu${i}@khongtunhi.com`,
        name: `Bé Thứ ${i}`,
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
      })
    );

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue(TEST_CLASSES);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchAdminTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-14',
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
        accountName: 'HOC VIEN KTN',
        transferContent: 'KTN HOC PHI',
        qrUrl: '',
        hotline: '0900000000',
        hasBankAccount: false,
      },
    });
    vi.spyOn(ktnApi, 'searchStudents').mockImplementation(async (params) => {
      const items = params?.classCode === 'YCT2-04' ? fourStudents : [];
      return {
        ok: true,
        items,
        students: items,
        totalCount: items.length,
        limit: 500,
        offset: 0,
        hasMore: false,
        nextCursor: null,
        query: params?.q || '',
        queryMs: 1,
      };
    });

    renderClassesTab(queryClient);
    fireEvent.click(await screen.findByTestId('admin-class-students-btn-YCT2-04'));
    await screen.findByTestId('class-inline-student-row-YCT2-04-stu4@khongtunhi.com');

    // Auto-focus existing search on + Thêm học viên
    fireEvent.click(screen.getByTestId('class-roster-add-toggle-YCT2-04'));
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('class-roster-existing-search-YCT2-04')
      );
    });

    // Auto-focus name input on Sửa
    fireEvent.click(screen.getByTestId('class-inline-edit-btn-stu1@khongtunhi.com'));
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('class-inline-edit-name-stu1@khongtunhi.com')
      );
    });

    // Bottom collapse button renders when >= 4 students and collapses panel when clicked
    const collapseBtn = screen.getByTestId('class-inline-collapse-bottom-YCT2-04');
    expect(collapseBtn).toBeInTheDocument();
    fireEvent.click(collapseBtn);
    await waitFor(() => {
      expect(
        screen.queryByTestId('class-inline-roster-YCT2-04')
      ).not.toBeInTheDocument();
    });
  });
});
