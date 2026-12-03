// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function callApi(
  harness: any,
  method: string,
  path: string,
  token?: string,
  body?: unknown
) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

describe('KTN Two-Tier Admin Permissions (Quản lý cấp cao vs Quản lý vận hành)', () => {
  let harness: any;
  let seniorToken: string;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.restoreAllMocks();
    harness = createLocalWorkerHarness();
    seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'giamdoc@khongtunhi.com',
      name: 'Chị Chủ Học Viện',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('enforces full 2-tier separation across auth, API blocks, tuition proposals, executive dashboard, approvals, and instant lock revocation', async () => {
    const opsEmail = 'vanhanh01@khongtunhi.com';
    const opsPass = 'OpsPass#2026';

    // a) Senior Admin creates an Ops Manager account and lists it
    const createOps = await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: opsEmail,
      name: 'Quản lý Vận hành 01',
      active: true,
      password: opsPass,
    });
    expect(createOps.status).toBe(200);
    expect(createOps.data.ok).toBe(true);
    expect(createOps.data.manager.email).toBe(opsEmail);
    expect(createOps.data.manager.adminTier).toBe('ops');

    const listOps = await callApi(harness, 'GET', '/api/ktn/admin/ops-managers', seniorToken);
    expect(listOps.status).toBe(200);
    expect(listOps.data.managers.some((m: any) => m.email === opsEmail && m.active === true)).toBe(true);

    // b) Ops Manager logs in via /api/ktn/auth/login -> gets role: 'admin', adminTier: 'ops'
    const opsLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsPass,
    });
    expect(opsLogin.status).toBe(200);
    expect(opsLogin.data.ok).toBe(true);
    expect(opsLogin.data.user.role).toBe('admin');
    expect(opsLogin.data.user.adminTier).toBe('ops');

    const opsToken = opsLogin.data.token as string;
    expect(typeof opsToken).toBe('string');
    expect(opsToken.length).toBeGreaterThan(20);

    const opsSessionRes = await callApi(harness, 'GET', '/api/ktn/auth/session', opsToken);
    expect(opsSessionRes.status).toBe(200);
    expect(opsSessionRes.data.user.role).toBe('admin');
    expect(opsSessionRes.data.user.adminTier).toBe('ops');

    // Legacy admin token without adminTier defaults cleanly to 'senior'
    const legacyAdminToken = await signTestSessionToken({
      id: 'LEGACY-ADM',
      email: 'legacyadmin@khongtunhi.com',
      role: 'admin',
      roles: ['admin'],
    });
    const legacyExec = await callApi(harness, 'GET', '/api/ktn/admin/executive-overview', legacyAdminToken);
    expect(legacyExec.status).toBe(200);

    // Seed a live class & unpaid student plan first (Senior sets tuition plan)
    const createCls = await callApi(harness, 'POST', '/api/ktn/classes', opsToken, {
      id: 'OPS-TEST-01',
      name: 'Lớp vận hành test 01',
      mode: 'create',
    });
    expect(createCls.status).toBe(200);

    const createStudent = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', opsToken, {
      email: 'hocvien.ops01@khongtunhi.com',
      name: 'Bé Test Vận Hành',
      classCode: 'OPS-TEST-01',
    });
    expect(createStudent.status).toBe(200);
    expect(createStudent.data.ok).toBe(true);

    // Senior configures tuition plan for OPS-TEST-01 so due/amount exists
    const seniorPlanRes = await callApi(
      harness,
      'PUT',
      '/api/ktn/tuition/class/OPS-TEST-01',
      seniorToken,
      {
        cycleLabel: 'Tháng 12',
        defaultAmount: 2900000,
        dueDate: '2026-12-05',
      }
    );
    expect(seniorPlanRes.status).toBe(200);

    // c) Ops Manager MUST receive 403 SENIOR_ADMIN_ONLY on all restricted endpoints
    const blockedRequests: Array<[string, string, unknown?]> = [
      ['GET', '/api/ktn/orders'],
      ['GET', '/api/ktn/consultations/staff/inbox'],
      ['GET', '/api/ktn/consultations/staff/advisors'],
      ['POST', '/api/ktn/admin/bulk-import', { csvText: '', dryRun: true }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'revoke', courseId: '6adadba969897b0002482ca5' }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'set', courseIds: ['6adadba969897b0002482ca5'] }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'assign_class', classCode: 'OPS-TEST-01', courseIds: ['6adadba969897b0002482ca5'] }],
      ['POST', '/api/ktn/course-requests/review', { requestId: 'REQ-1', decision: 'approve' }],
      ['DELETE', '/api/ktn/classes?id=OPS-TEST-01'],
      ['DELETE', '/api/ktn/teachers?email=gv@khongtunhi.com'],
      ['POST', '/api/ktn/admin/students/lifecycle', { email: 'hocvien.ops01@khongtunhi.com', action: 'delete', confirmDelete: true, reason: 'test' }],
      ['GET', '/api/ktn/admin/executive-overview'],
      ['GET', '/api/ktn/admin/audit-logs'],
      ['GET', '/api/ktn/admin/ops-managers'],
      ['PUT', '/api/ktn/tuition/class/OPS-TEST-01', { defaultAmount: 1000 }],
      ['PATCH', '/api/ktn/tuition/class/OPS-TEST-01/student', { studentEmail: 'hocvien.ops01@khongtunhi.com', status: 'paid' }],
      ['POST', '/api/ktn/tuition/class/OPS-TEST-01/mark-full', { markedFullyPaid: true }],
    ];

    for (const [method, endpoint, body] of blockedRequests) {
      const blockedRes = await callApi(harness, method, endpoint, opsToken, body);
      expect(blockedRes.status, `${method} ${endpoint} must return 403`).toBe(403);
      expect(blockedRes.data.error, `${method} ${endpoint} must return SENIOR_ADMIN_ONLY`).toBe('SENIOR_ADMIN_ONLY');
    }

    // d) Ops Manager CAN assign/transfer live classes (including multi-class), update student profile, view tuition overview (without revenue total), remind, propose paid, and request course unlock
    const createCls2 = await callApi(harness, 'POST', '/api/ktn/classes', opsToken, {
      id: 'OPS-TEST-02',
      name: 'Lớp vận hành test 02',
      mode: 'create',
    });
    expect(createCls2.status).toBe(200);

    const opsAssignMultiClass = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'hocvien.ops01@khongtunhi.com',
      action: 'assign_class',
      classCode: 'OPS-TEST-01',
      enrolledClasses: ['OPS-TEST-01', 'OPS-TEST-02'],
    });
    expect(opsAssignMultiClass.status).toBe(200);
    expect(opsAssignMultiClass.data.ok).toBe(true);
    expect(opsAssignMultiClass.data.classAssignmentSaved).toBe(true);
    expect(opsAssignMultiClass.data.student.class_code).toBe('OPS-TEST-01');
    const savedClasses =
      opsAssignMultiClass.data.student.enrolledClasses ||
      opsAssignMultiClass.data.student.enrolled_classes ||
      opsAssignMultiClass.data.student.aliases ||
      [];
    expect(JSON.stringify(savedClasses)).toContain('OPS-TEST-02');

    const opsUpdateProfile = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'hocvien.ops01@khongtunhi.com',
      action: 'update_profile',
      name: 'Bé Test Vận Hành (Đã sửa)',
      phone: '0911002233',
    });
    expect(opsUpdateProfile.status).toBe(200);
    expect(opsUpdateProfile.data.ok).toBe(true);

    const opsProvisionWithCourse = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', opsToken, {
      email: 'hocvien.ops02@khongtunhi.com',
      name: 'Bé Mở Khóa Từ Tạo Mới',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });
    expect(opsProvisionWithCourse.status).toBe(200);
    expect(opsProvisionWithCourse.data.ok).toBe(true);

    const opsGrantCourse = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'hocvien.ops01@khongtunhi.com',
      action: 'grant',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });
    expect(opsGrantCourse.status).toBe(200);
    expect(opsGrantCourse.data.ok).toBe(true);

    const opsRenewCourse = await callApi(harness, 'POST', '/api/ktn/admin/students/course-duration', opsToken, {
      studentEmail: 'hocvien.ops01@khongtunhi.com',
      courseId: '6adadba969897b0002482ca5',
      preset: '1m',
      mode: 'extend_from_current',
    });
    expect(opsRenewCourse.status).toBe(200);
    expect(opsRenewCourse.data.ok).toBe(true);

    const opsTuitionOverview = await callApi(harness, 'GET', '/api/ktn/tuition/overview', opsToken);
    expect(opsTuitionOverview.status).toBe(200);
    expect(opsTuitionOverview.data.summary.totalCollectedVnd).toBeNull();

    const opsRemind = await callApi(harness, 'POST', '/api/ktn/tuition/remind', opsToken, {
      classCode: 'OPS-TEST-01',
      studentEmail: 'hocvien.ops01@khongtunhi.com',
    });
    expect(opsRemind.status).toBe(200);

    const opsProposePaid = await callApi(harness, 'POST', '/api/ktn/tuition/propose-paid', opsToken, {
      classCode: 'OPS-TEST-01',
      studentEmail: 'hocvien.ops01@khongtunhi.com',
      amountPaid: 2900000,
      note: 'Phụ huynh gửi bill CK qua Zalo',
    });
    expect(opsProposePaid.status).toBe(200);
    expect(opsProposePaid.data.ok).toBe(true);
    const proposalId = opsProposePaid.data.proposalId as string;
    expect(proposalId).toContain('TPROP_OPS-TEST-01_');

    const opsCourseReq = await callApi(harness, 'POST', '/api/ktn/course-requests', opsToken, {
      studentEmail: 'hocvien.ops01@khongtunhi.com',
      studentName: 'Bé Test Vận Hành',
      courseId: '6adadba969897b0002482ca5',
      reason: 'Phụ huynh đã đóng thêm gói video tự học',
    });
    expect(opsCourseReq.status).toBe(200);
    expect(opsCourseReq.data.ok).toBe(true);

    // e) Senior Admin calls /api/ktn/admin/executive-overview -> 5 metrics, pending proposal, and Ops audit logs
    const execRes = await callApi(harness, 'GET', '/api/ktn/admin/executive-overview', seniorToken);
    expect(execRes.status).toBe(200);
    expect(execRes.data.ok).toBe(true);
    expect(execRes.data.metrics).toMatchObject({
      activeStudentsCount: expect.any(Number),
      newStudentsThisMonth: expect.any(Number),
      inactiveOrArchivedCount: expect.any(Number),
      tuitionDebt: expect.objectContaining({
        attentionClassesCount: expect.any(Number),
        remainingVnd: expect.any(Number),
      }),
      revenue: expect.objectContaining({
        thisMonthVnd: expect.any(Number),
        total6MonthsVnd: expect.any(Number),
      }),
    });
    expect(Array.isArray(execRes.data.metrics.revenue.monthlySeries)).toBe(true);
    expect(execRes.data.metrics.revenue.monthlySeries.length).toBe(6);

    const foundProposal = execRes.data.pendingApprovals.find(
      (item: any) => item.id === proposalId && item.type === 'tuition_proposal'
    );
    expect(foundProposal).toBeDefined();

    const opsLogs = execRes.data.recentAuditLogs.filter((l: any) => l.actor_tier === 'ops');
    expect(opsLogs.length).toBeGreaterThan(0);

    // f) Senior Admin approves tuition proposal -> student tuition record becomes paid
    const approveRes = await callApi(harness, 'POST', '/api/ktn/admin/approvals/review', seniorToken, {
      id: proposalId,
      decision: 'approve',
      amountPaid: 2900000,
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.data.status).toBe('approved');

    const classTuitionAfter = await callApi(
      harness,
      'GET',
      '/api/ktn/tuition/class/OPS-TEST-01',
      seniorToken
    );
    expect(classTuitionAfter.status).toBe(200);
    const paidStudentRow = classTuitionAfter.data.tuition.students.find(
      (s: any) => s.email === 'hocvien.ops01@khongtunhi.com'
    );
    expect(paidStudentRow?.effectiveStatus).toBe('paid');
    expect(paidStudentRow?.amountPaid).toBe(2900000);

    // g) Senior Admin locks Ops Manager -> existing token & login immediately return 403 OPS_MANAGER_INACTIVE
    const lockRes = await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: opsEmail,
      name: 'Quản lý Vận hành 01',
      active: false,
    });
    expect(lockRes.status).toBe(200);
    expect(lockRes.data.manager.active).toBe(false);

    const revokedSessionRes = await callApi(harness, 'GET', '/api/ktn/auth/session', opsToken);
    expect(revokedSessionRes.status).toBe(403);
    expect(revokedSessionRes.data.error).toBe('OPS_MANAGER_INACTIVE');

    const revokedActionRes = await callApi(harness, 'GET', '/api/ktn/tuition/overview', opsToken);
    expect(revokedActionRes.status).toBe(403);
    expect(revokedActionRes.data.error).toBe('OPS_MANAGER_INACTIVE');

    const lockedLoginRes = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsPass,
    });
    expect(lockedLoginRes.status).toBe(403);
    expect(lockedLoginRes.data.error).toBe('OPS_MANAGER_INACTIVE');
  });
});
