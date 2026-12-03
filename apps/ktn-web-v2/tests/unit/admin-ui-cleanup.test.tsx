import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from '@/app/layouts/AppShell';
import { AdminHome } from '@/features/admin/components/AdminHome';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { OrderDetailDrawer } from '@/features/admin/components/OrderDetailDrawer';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { TeacherDetailDrawer } from '@/features/admin/components/TeacherDetailDrawer';
import { SepayReconciliationPanel } from '@/features/admin/components/SepayReconciliationPanel';
import { ConsultationCrmWorkspace } from '@/features/consultations/ConsultationCrmWorkspace';
import { ConsultationSettingsPanel } from '@/features/consultations/components/ConsultationSettingsPanel';
import { roleNavigation } from '@/app/navigation/navigationConfig';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_CLASSES, DEMO_COURSES } from '@/lib/demoData';
import type { KtnOrder, KtnStudentRecord, KtnTeacherRecord } from '@/types/ktn.types';

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('Admin UI Cleanup & Progressive Disclosure (Zero Logic Regression)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ lang: 'vi', isDemoMode: true, toasts: [], notifDropdownOpen: false });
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
  });

  it('1. Desktop admin sidebar removes duplicate Profile link and renames Đồng bộ to Hệ thống', () => {
    const desktopLabels = roleNavigation.admin.desktop.map((item) => item.label);
    expect(desktopLabels).not.toContain('Hồ sơ');
    expect(desktopLabels).not.toContain('Đồng bộ');
    expect(desktopLabels).toContain('Hệ thống');
  });

  it('2. AppShell keeps PWA install / Download button visible and hides VI/EN toggle for admin, keeps single logout-btn visible without duplicating sidebar logout, and preserves student controls', () => {
    const { unmount } = renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/admin/students" element={<div>Students</div>} />
        </Route>
      </Routes>,
      ['/admin/students']
    );
    expect(screen.getByTestId('header-pwa-install-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('header-lang-toggle')).toBeNull();
    // Single visible logout-btn (not hidden on desktop via lg:hidden) & no duplicate sidebar logout button
    const logoutBtn = screen.getByTestId('logout-btn');
    expect(logoutBtn.className).not.toContain('lg:hidden');
    const sidebar = screen.getByTestId('desktop-sidebar');
    expect(sidebar.querySelector('button[aria-label="Đăng xuất"]')).toBeNull();
    unmount();

    useAuthStore.setState({
      user: {
        id: 'STU-01',
        code: 'KTN-01',
        email: 'hs@khongtunhi.com',
        name: 'Bé An',
        role: 'student',
        roles: ['student'],
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });
    renderWithProviders(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/learning" element={<div>Learning</div>} />
        </Route>
      </Routes>,
      ['/learning']
    );
    expect(screen.getByTestId('header-pwa-install-btn')).toBeInTheDocument();
    expect(screen.getByTestId('header-lang-toggle')).toBeInTheDocument();
  });

  it('3. AdminHome removes redundant Sync/Orders/Students/Classes quick tiles while keeping KPI strip (with admin-quick-orders CTA) and Action Queue', async () => {
    renderWithProviders(<AdminHome />);
    const summary = screen.getByTestId('admin-compact-summary');
    const quickActions = screen.getByTestId('admin-quick-actions');
    expect(summary).toBeInTheDocument();
    expect(summary.querySelector('[data-testid="admin-quick-orders"]')).not.toBeNull();
    expect(quickActions.querySelector('[data-testid="admin-quick-orders"]')).toBeNull();
    expect(screen.queryByTestId('admin-quick-permissions')).toBeNull();
    expect(screen.queryByTestId('admin-quick-students')).toBeNull();
    expect(screen.queryByTestId('admin-quick-classes')).toBeNull();
    expect(screen.getByTestId('admin-quick-consultations')).toBeInTheDocument();
    expect(screen.getByTestId('admin-quick-teachers')).toBeInTheDocument();
  });

  it('4. AdminWorkspace Students view removes queryMs badge, duplicate create button, sync dropdown, and repetitive Đã đồng bộ badges', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin/students']
    );

    const studentsSection = await screen.findByTestId('admin-students-section');
    expect(screen.queryByTestId('admin-filter-sync-status')).toBeNull();
    expect(screen.queryByTestId('admin-roster-create-student-btn')).toBeNull();
    expect(screen.getByTestId('admin-open-create-student-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-open-create-teacher-btn')).toBeNull();
    expect(studentsSection.textContent).not.toContain('2ms');
    expect(studentsSection.textContent).not.toContain('Đã xóa (Supabase)');
    expect(studentsSection.textContent).not.toContain('Đã đồng bộ');
  });

  it('5. AdminWorkspace Teachers view removes duplicate status select while keeping pill filters', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin/teachers']
    );

    await screen.findByTestId('admin-teachers-section');
    expect(screen.queryByTestId('admin-teacher-status-filter')).toBeNull();
    expect(screen.getByTestId('teacher-filter-ALL')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-filter-UNASSIGNED')).toBeInTheDocument();
    expect(screen.getByTestId('admin-open-create-teacher-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-open-create-student-btn')).toBeNull();
  });

  it('6. SepayReconciliationPanel translates raw English enum codes into Vietnamese and collapses Sandbox Simulator', async () => {
    renderWithProviders(<SepayReconciliationPanel isDemoMode={true} />);
    const panel = await screen.findByTestId('sepay-reconciliation-panel');
    await waitFor(() => {
      expect(screen.getByTestId('sepay-recon-row-SEPAY-TX-9001')).toBeInTheDocument();
    });

    expect(panel.textContent).toContain('Lệch số tiền');
    expect(panel.textContent).toContain('Cần kiểm tra');
    expect(panel.textContent).toContain('Chưa khớp đơn');
    expect(panel.textContent).toContain('Chưa xử lý');
    expect(panel.textContent).not.toContain('needs_review');
    expect(panel.textContent).not.toContain('account_mismatch');

    const sandbox = screen.getByTestId('sepay-sandbox-simulator');
    expect(sandbox.tagName.toLowerCase()).toBe('details');
    expect((sandbox as HTMLDetailsElement).open).toBe(false);
  });

  it('7. OrderDetailDrawer collapses manual payment controls when auto-verified and removes Cognito/izTeach/Supabase jargon', () => {
    const autoPaidOrder: KtnOrder = {
      order_id: 'ORD-AUTO-1',
      student_name: 'Bé Minh Anh',
      parent_name: 'Chị Hoa',
      student_email: 'minhanh@khongtunhi.com',
      phone: '0912345678',
      course_id: DEMO_COURSES[0].id,
      course_name: DEMO_COURSES[0].title,
      amount: 890000,
      payment_method: 'VietQR',
      payment_status: 'paid',
      payment_detailed_status: 'verified_paid',
      payment_proof_auto: true,
      payment_tx_ref: 'sepay:12345',
      contact_status: 'called',
      approval_status: 'pending',
      created_at: new Date().toISOString(),
    };

    const { container } = renderWithProviders(
      <OrderDetailDrawer
        order={autoPaidOrder}
        open={true}
        onClose={vi.fn()}
        classesList={DEMO_CLASSES}
        isUpdatingOrder={false}
        isApprovingOrder={false}
        actionError={null}
        onClearError={vi.fn()}
        onUpdateOrder={vi.fn()}
        onApproveOrder={vi.fn()}
        onOpenStudentProfile={vi.fn()}
      />
    );

    const drawer = screen.getByTestId('order-detail-drawer');
    expect(drawer.textContent).not.toContain('Cognito + izTeach + Supabase');
    expect(drawer.textContent).toContain('Đã tự động xác nhận chuyển khoản');
    const paymentSection = screen.getByTestId('order-section-payment');
    const manualDetails = paymentSection.querySelector('details');
    expect(manualDetails).not.toBeNull();
    expect(manualDetails?.open).toBe(false);
    expect(container.querySelector('[data-testid="order-payment-btn-verified_paid"]')).not.toBeNull();
  });

  it('8. TeacherDetailDrawer hides DB table names (ktn_class_sessions, ktn_attendance) and collapses quick password reset', () => {
    const teacher: KtnTeacherRecord = {
      code: 'GV01',
      email: 'gv01@khongtunhi.com',
      name: 'Cô Lan',
      active: true,
      assigned_classes: ['YCT2-04'],
      assigned_courses: [],
      scheduledSessionsCount: 4,
      activitySessionsCount: 2,
      confirmedSessionsCount: 2,
    };

    const { container } = renderWithProviders(
      <TeacherDetailDrawer
        teacher={teacher}
        open={true}
        onClose={vi.fn()}
        classesList={DEMO_CLASSES}
        catalogCourses={DEMO_COURSES}
        isSaving={false}
      />
    );

    expect(screen.getByTestId('drawer-reset-password-btn')).toBeInTheDocument();
    const infoDetails = container.querySelector('details');
    expect(infoDetails).not.toBeNull();
    expect(infoDetails?.open).toBe(false);

    // Switch to teaching tab and verify DB table names are gone
    fireEvent.click(screen.getByTestId('teacher-drawer-tab-teaching'));
    const drawerText = screen.getByTestId('teacher-detail-drawer').textContent || '';
    expect(drawerText).not.toContain('ktn_class_sessions');
    expect(drawerText).not.toContain('ktn_attendance');
  });

  it('9. StudentDetailDrawer hides empty CRM metadata & raw Mongo course IDs while keeping multi-system details in collapsed disclosure', () => {
    const student: KtnStudentRecord = {
      code: 'KTN-01',
      email: 'stu@khongtunhi.com',
      name: 'Bé Nam',
      class_code: 'YCT2-04',
      has_live_class: true,
      has_online_courses: true,
      online_courses: [
        {
          id: '6adadba969897b0002482ca5',
          code: 'HSK1-30',
          title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
          shortTitle: 'HSK1 3.0',
        },
      ],
      studentCase: 'both',
      accountStatus: 'ready_to_login',
      syncStatus: 'synced',
    };

    renderWithProviders(
      <StudentDetailDrawer
        student={student}
        open={true}
        onClose={vi.fn()}
        catalogCourses={DEMO_COURSES}
        catalogError={false}
        catalogLoading={false}
        onRetryCatalog={vi.fn()}
        classesList={DEMO_CLASSES}
        actionError={null}
        onClearError={vi.fn()}
        isGrantingCourse={false}
        isRevokingCourse={false}
        isAssigningClass={false}
        isReplacingCourses={false}
        isUpdatingProfile={false}
        isResyncing={false}
        onGrantCourses={vi.fn().mockResolvedValue(undefined)}
        onRevokeCourse={vi.fn().mockResolvedValue(undefined)}
        onAssignClass={vi.fn().mockResolvedValue(undefined)}
        onReplaceAllCourses={vi.fn().mockResolvedValue(undefined)}
        onUpdateProfile={vi.fn().mockResolvedValue(undefined)}
        onManageLifecycle={vi.fn().mockResolvedValue({ ok: true })}
        onResyncStudent={vi.fn()}
      />
    );

    expect(screen.queryByTestId('drawer-crm-sync-card')).toBeNull();
    const courseCard = screen.getByTestId('drawer-granted-course-6adadba969897b0002482ca5');
    expect(courseCard.textContent).not.toContain('ID: 6adadba969897b0002482ca5');

    const multiSystem = screen.getByTestId('drawer-lifecycle-multisystem-status');
    const parentDetails = multiSystem.closest('details');
    expect(parentDetails).not.toBeNull();
    expect(parentDetails?.open).toBe(false);
  });

  it('10. ConsultationSettingsPanel removes raw technical labels (ktn_advisors, không PII, webhook SePay, Telegram) and collapses Bot Flow Designer', () => {
    renderWithProviders(
      <ConsultationSettingsPanel
        isDemoMode={true}
        advisors={[
          { email: 'tv@khongtunhi.com', name: 'Minh Anh', active: true, role: 'advisor' },
        ]}
        courses={DEMO_COURSES.slice(0, 2)}
        onAdvisorsChanged={vi.fn()}
      />
    );

    const panel = screen.getByTestId('crm-settings-panel');
    expect(panel.textContent).not.toContain('ktn_advisors');
    expect(panel.textContent).not.toContain('không PII');
    expect(panel.textContent).not.toContain('webhook SePay');
    expect(panel.textContent).not.toContain('72+ ca');
    expect(panel.textContent).toContain('Nhân sự tư vấn & Phân quyền');
    expect(panel.textContent).toContain('Tư vấn viên');

    const botEditor = screen.getByTestId('crm-bot-flow-editor');
    expect(botEditor.tagName.toLowerCase()).toBe('details');
    expect((botEditor as HTMLDetailsElement).open).toBe(false);
    expect(botEditor.querySelector('summary svg')).not.toBeNull();
  });

  it('11. AdminWorkspace eliminates flash & empty white bar on dedicated routes, adds mobile filter toggle & /admin/more hub, and keeps System Health on /admin/more', async () => {
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/admin" element={<AdminWorkspace />} />
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin']
    );

    await screen.findByTestId('admin-students-section');
    // Demo mode has 0 drift -> System Health hidden on /admin overview
    expect(screen.queryByTestId('admin-sync-health-card')).toBeNull();
    // On /admin root overview, visible tab switcher is present
    const tabTeachers = screen.getByTestId('admin-tab-teachers');
    expect(tabTeachers.closest('.sr-only')).toBeNull();

    // Create Student modal removes "(Đồng bộ izTeach + Supabase)" jargon
    fireEvent.click(screen.getByTestId('admin-open-create-student-btn'));
    const createModal = await screen.findByTestId('admin-create-student-modal');
    expect(createModal.textContent).not.toContain('izTeach + Supabase');
    unmount();

    // On dedicated route /admin/students:
    // 1) Synchronous initial render immediately shows students ONLY (zero flash of orders/teachers)
    const { unmount: unmountStudents } = renderWithProviders(
      <Routes>
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin/students']
    );
    expect(screen.getByTestId('admin-students-section')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-orders-section')).toBeNull();
    expect(screen.queryByTestId('admin-teachers-section')).toBeNull();

    // 2) No visible horizontal white tab bar on dedicated routes (only sr-only switcher for compatibility)
    expect(screen.getByTestId('admin-tab-teachers').closest('.sr-only')).not.toBeNull();

    // 3) Mobile filter drawer toggle controls visibility of student filter dropdowns
    const mobileFilterBtn = screen.getByTestId('admin-students-mobile-filter-btn');
    const classSelectWrapper = screen.getByTestId('admin-filter-class').parentElement;
    expect(classSelectWrapper?.className).toContain('hidden');
    fireEvent.click(mobileFilterBtn);
    expect(classSelectWrapper?.className).toContain('grid');
    unmountStudents();

    // On /admin/more: Mobile Quick Navigation Hub + System Health are accessible
    renderWithProviders(
      <Routes>
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin/more']
    );
    expect(await screen.findByTestId('admin-sync-health-card')).toBeInTheDocument();
    const moreHub = screen.getByTestId('admin-mobile-more-hub');
    expect(moreHub.textContent).toContain('Giáo viên');
    expect(moreHub.textContent).toContain('Tin nhắn');
    expect(moreHub.textContent).toContain('Thông báo');
    expect(moreHub.textContent).toContain('Hồ sơ & Mật khẩu');
  });

  it('12. ConsultationCrmWorkspace removes duplicate recon tab and standalone /tu-van/nhan-vien link', async () => {
    renderWithProviders(<ConsultationCrmWorkspace />);
    await screen.findByTestId('consultation-crm-workspace');
    expect(screen.queryByTestId('crm-tab-recon')).toBeNull();
    expect(screen.getByTestId('crm-tab-inbox')).toBeInTheDocument();
    expect(screen.getByTestId('crm-tab-settings')).toBeInTheDocument();
    expect(document.querySelector('a[href="/tu-van/nhan-vien"]')).toBeNull();
  });
});
