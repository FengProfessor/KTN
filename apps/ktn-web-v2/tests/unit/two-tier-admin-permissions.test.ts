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

    // c) Ops Manager MUST receive 403 SENIOR_ADMIN_ONLY on all restricted endpoints (Consultations stays open for both admin tiers)
    const blockedRequests: Array<[string, string, unknown?]> = [
      ['GET', '/api/ktn/orders'],
      ['POST', '/api/ktn/admin/bulk-import', { csvText: '', dryRun: true }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'revoke', courseId: '6adadba969897b0002482ca5' }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'set', courseIds: ['6adadba969897b0002482ca5'] }],
      ['POST', '/api/ktn/students/courses', { email: 'hocvien.ops01@khongtunhi.com', action: 'assign_class', classCode: 'OPS-TEST-01', courseIds: ['6adadba969897b0002482ca5'] }],
      ['POST', '/api/ktn/course-requests/review', { requestId: 'REQ-1', decision: 'approve' }],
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

    // Ops Manager CAN access Consultations API (not blocked by SENIOR_ADMIN_ONLY)
    const opsConsultInbox = await callApi(harness, 'GET', '/api/ktn/consultations/staff/inbox', opsToken);
    expect(opsConsultInbox.data?.error).not.toBe('SENIOR_ADMIN_ONLY');
    expect(opsConsultInbox.status).not.toBe(403);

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

  it('allows both Ops Manager and Senior Admin to delete a class with students, unassigning students cleanly, cancelling pending tuition proposals, preserving courses/history, and blocking non-admins', async () => {
    const opsEmail = 'vanhanh.del@khongtunhi.com';
    const opsPass = 'OpsDelPass#2026';

    await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: opsEmail,
      name: 'Quản lý Vận hành Xóa Lớp',
      active: true,
      password: opsPass,
    });
    const opsLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsPass,
    });
    expect(opsLogin.status).toBe(200);
    const opsToken = opsLogin.data.token as string;

    // Seed two classes and a teacher assigned to DEL-CLS-A
    await callApi(harness, 'POST', '/api/ktn/classes', opsToken, {
      id: 'DEL-CLS-A',
      name: 'Lớp Sẽ Xóa A',
      mode: 'create',
    });
    await callApi(harness, 'POST', '/api/ktn/classes', opsToken, {
      id: 'DEL-CLS-B',
      name: 'Lớp Giữ Lại B',
      mode: 'create',
    });
    await callApi(harness, 'POST', '/api/ktn/teachers', seniorToken, {
      code: 'GV-DEL-01',
      email: 'gv.del@khongtunhi.com',
      name: 'Cô Xóa Lớp',
      assignedClasses: ['DEL-CLS-A', 'DEL-CLS-B'],
      active: true,
    });
    await callApi(harness, 'POST', '/api/ktn/classes', opsToken, {
      id: 'DEL-CLS-A',
      name: 'Lớp Sẽ Xóa A',
      teacherEmail: 'gv.del@khongtunhi.com',
    });

    // Single-class student with an online video course
    await callApi(harness, 'POST', '/api/ktn/admin/students/provision', seniorToken, {
      email: 'stu.single.del@khongtunhi.com',
      name: 'Học Viên 1 Lớp',
      classCode: 'DEL-CLS-A',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });

    // Multi-class student enrolled in DEL-CLS-A (primary) + DEL-CLS-B
    await callApi(harness, 'POST', '/api/ktn/admin/students/provision', seniorToken, {
      email: 'stu.multi.del@khongtunhi.com',
      name: 'Học Viên Đa Lớp',
      classCode: 'DEL-CLS-A',
    });
    await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.multi.del@khongtunhi.com',
      action: 'assign_class',
      classCode: 'DEL-CLS-A',
      enrolledClasses: ['DEL-CLS-A', 'DEL-CLS-B'],
    });

    // Tuition plan + pending tuition proposal on DEL-CLS-A
    await callApi(harness, 'PUT', '/api/ktn/tuition/class/DEL-CLS-A', seniorToken, {
      cycleLabel: 'Tháng 12',
      defaultAmount: 1800000,
      dueDate: '2026-12-10',
    });
    const propRes = await callApi(harness, 'POST', '/api/ktn/tuition/propose-paid', opsToken, {
      classCode: 'DEL-CLS-A',
      studentEmail: 'stu.single.del@khongtunhi.com',
      amountPaid: 1800000,
      note: 'Đề xuất chờ duyệt trước khi xóa lớp',
    });
    expect(propRes.status).toBe(200);
    const proposalId = propRes.data.proposalId as string;

    // Seed Arena profiles for both students in DEL-CLS-A
    if (!Array.isArray(harness.state.tables.ktn_arena_profiles)) {
      harness.state.tables.ktn_arena_profiles = [];
    }
    harness.state.tables.ktn_arena_profiles.push(
      { student_email: 'stu.single.del@khongtunhi.com', class_code: 'DEL-CLS-A', mmr: 1250 },
      { student_email: 'stu.multi.del@khongtunhi.com', class_code: 'DEL-CLS-A', mmr: 1300 }
    );

    // Non-admins (teacher / student / advisor) MUST still get 403
    const teacherToken = await signTestSessionToken({
      id: 'GV-DEL-01',
      email: 'gv.del@khongtunhi.com',
      name: 'Cô Xóa Lớp',
      role: 'teacher',
      roles: ['teacher'],
    });
    const studentToken = await signTestSessionToken({
      id: 'STU-DEL-1',
      email: 'stu.single.del@khongtunhi.com',
      name: 'Học Viên 1 Lớp',
      role: 'student',
      roles: ['student'],
    });
    const advisorToken = await signTestSessionToken({
      id: 'ADV-DEL-1',
      email: 'adv.del@khongtunhi.com',
      name: 'Tư vấn',
      role: 'advisor',
      roles: ['advisor'],
    });
    for (const nonAdminToken of [teacherToken, studentToken, advisorToken]) {
      const denied = await callApi(harness, 'DELETE', '/api/ktn/classes?id=DEL-CLS-A', nonAdminToken);
      expect(denied.status).toBe(403);
    }

    // Ops Manager deletes DEL-CLS-A -> succeeds, auto-unassigns both students, cancels pending proposal
    const opsDelRes = await callApi(harness, 'DELETE', '/api/ktn/classes?id=DEL-CLS-A', opsToken, {
      id: 'DEL-CLS-A',
      classCode: 'DEL-CLS-A',
      confirmClassCode: 'DEL-CLS-A',
    });
    expect(opsDelRes.status).toBe(200);
    expect(opsDelRes.data.ok).toBe(true);
    expect(opsDelRes.data.unassignedStudentCount).toBe(2);
    expect(opsDelRes.data.cancelledProposalCount).toBe(1);
    expect(opsDelRes.data.historyPreserved).toBe(true);

    // Class is soft-deleted & hidden from active list
    const clsRow = harness.state.tables.ktn_classes.find((c: any) => c.id === 'DEL-CLS-A');
    expect(clsRow?.active).toBe(false);
    expect(clsRow?.teacher_email).toBeNull();
    const activeClassesRes = await callApi(harness, 'GET', '/api/ktn/classes', opsToken);
    expect(activeClassesRes.data.classes.some((c: any) => c.id === 'DEL-CLS-A')).toBe(false);
    expect(activeClassesRes.data.classes.some((c: any) => c.id === 'DEL-CLS-B')).toBe(true);

    // Single-class student: unassigned from DEL-CLS-A, online courses preserved
    const singleStu = harness.state.tables.ktn_students.find(
      (s: any) => s.email === 'stu.single.del@khongtunhi.com'
    );
    expect(singleStu?.class_code).toBeNull();
    expect(singleStu?.has_live_class).toBe(false);
    expect(singleStu?.enrolled_classes).toEqual([]);
    expect(JSON.stringify(singleStu?.aliases || [])).not.toContain('DEL-CLS-A');
    expect(Array.isArray(singleStu?.online_courses) && singleStu.online_courses.length).toBeGreaterThan(0);

    // Multi-class student: primary class shifts to DEL-CLS-B, has_live_class stays true
    const multiStu = harness.state.tables.ktn_students.find(
      (s: any) => s.email === 'stu.multi.del@khongtunhi.com'
    );
    expect(multiStu?.class_code).toBe('DEL-CLS-B');
    expect(multiStu?.has_live_class).toBe(true);
    expect(multiStu?.enrolled_classes).toEqual(['DEL-CLS-B']);
    expect(JSON.stringify(multiStu?.aliases || [])).not.toContain('DEL-CLS-A');

    const multiEnrollA = harness.state.tables.ktn_class_enrollments.find(
      (e: any) => e.student_email === 'stu.multi.del@khongtunhi.com' && e.class_code === 'DEL-CLS-A'
    );
    const multiEnrollB = harness.state.tables.ktn_class_enrollments.find(
      (e: any) => e.student_email === 'stu.multi.del@khongtunhi.com' && e.class_code === 'DEL-CLS-B'
    );
    expect(multiEnrollA?.status).toBe('completed');
    expect(multiEnrollB?.status).toBe('active');
    expect(multiEnrollB?.is_primary).toBe(true);

    // Teacher is unassigned from DEL-CLS-A while keeping DEL-CLS-B
    const teacherRow = harness.state.tables.ktn_teachers.find(
      (t: any) => t.email === 'gv.del@khongtunhi.com'
    );
    expect(teacherRow?.assigned_classes).not.toContain('DEL-CLS-A');
    expect(teacherRow?.assigned_classes).toContain('DEL-CLS-B');
    expect(JSON.stringify(teacherRow?.aliases || [])).not.toContain('DEL-CLS-A');

    // Pending tuition proposal is cancelled and cannot be approved
    const execAfter = await callApi(harness, 'GET', '/api/ktn/admin/executive-overview', seniorToken);
    expect(execAfter.status).toBe(200);
    expect(execAfter.data.pendingApprovals.some((p: any) => p.id === proposalId)).toBe(false);
    const reviewCancelled = await callApi(harness, 'POST', '/api/ktn/admin/approvals/review', seniorToken, {
      id: proposalId,
      decision: 'approve',
    });
    expect(reviewCancelled.status).toBe(409);

    // Audit log recorded class_deleted with actor_tier='ops'
    const auditLogs = await callApi(harness, 'GET', '/api/ktn/admin/audit-logs', seniorToken);
    const delAuditBeforeRetry = auditLogs.data.logs.filter(
      (l: any) => l.action_type === 'class_deleted' && l.target_id === 'DEL-CLS-A'
    );
    expect(delAuditBeforeRetry.length).toBe(1);
    expect(delAuditBeforeRetry[0].actor_tier).toBe('ops');

    // Arena profiles updated without losing MMR/achievements
    const arenaSingle = harness.state.tables.ktn_arena_profiles.find(
      (p: any) => p.student_email === 'stu.single.del@khongtunhi.com'
    );
    const arenaMulti = harness.state.tables.ktn_arena_profiles.find(
      (p: any) => p.student_email === 'stu.multi.del@khongtunhi.com'
    );
    expect(arenaSingle?.class_code).toBe('');
    expect(arenaSingle?.mmr).toBe(1250);
    expect(arenaMulti?.class_code).toBe('DEL-CLS-B');
    expect(arenaMulti?.mmr).toBe(1300);

    // Repeating DELETE on already-archived DEL-CLS-A is idempotent and does not duplicate audit logs
    const repeatDelRes = await callApi(harness, 'DELETE', '/api/ktn/classes?id=DEL-CLS-A', opsToken);
    expect(repeatDelRes.status).toBe(200);
    const auditLogsAfterRetry = await callApi(harness, 'GET', '/api/ktn/admin/audit-logs', seniorToken);
    const delAuditAfterRetry = auditLogsAfterRetry.data.logs.filter(
      (l: any) => l.action_type === 'class_deleted' && l.target_id === 'DEL-CLS-A'
    );
    expect(delAuditAfterRetry.length).toBe(1);

    // Senior Admin can also delete DEL-CLS-B (still has multi-class student)
    const seniorDelRes = await callApi(harness, 'DELETE', '/api/ktn/classes?id=DEL-CLS-B', seniorToken);
    expect(seniorDelRes.status).toBe(200);
    expect(seniorDelRes.data.ok).toBe(true);
    expect(seniorDelRes.data.unassignedStudentCount).toBe(1);
    const multiStuAfterB = harness.state.tables.ktn_students.find(
      (s: any) => s.email === 'stu.multi.del@khongtunhi.com'
    );
    expect(multiStuAfterB?.class_code).toBeNull();
    expect(multiStuAfterB?.has_live_class).toBe(false);
  });

  it('preserves multi-class on provision with preserveExistingClasses, keeps suspended status on update_profile/unassign, and prunes legacy archived class residue safely', async () => {
    harness.state.tables.ktn_classes.push(
      { id: 'PROV-A', name: 'Lớp A', active: true, schedule: '20:00 T2' },
      { id: 'PROV-B', name: 'Lớp B', active: true, schedule: '20:00 T4' },
      { id: 'OLD-ARCHIVED', name: 'Lớp Cũ Lưu Trữ', active: false, schedule: '' }
    );
    harness.state.tables.ktn_students.push(
      {
        code: '20269901',
        email: '20269901@khongtunhi.com',
        name: 'Bé Học Hai Lớp',
        phone: '0909111222',
        class_code: 'PROV-A',
        enrolled_classes: ['PROV-A'],
        aliases: ['__class:PROV-A'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        account_status: 'active',
      },
      {
        code: '20269902',
        email: '20269902@khongtunhi.com',
        name: 'Bé Đang Tạm Khóa',
        phone: '0909333444',
        class_code: 'PROV-A',
        enrolled_classes: ['PROV-A', 'OLD-ARCHIVED'],
        aliases: ['__class:PROV-A', '__class:OLD-ARCHIVED'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        account_status: 'suspended',
      }
    );

    // 1. Provision existing student into PROV-B with preserveExistingClasses: true -> keeps PROV-A + adds PROV-B
    const provMulti = await callApi(
      harness,
      'POST',
      '/api/ktn/admin/students/provision',
      seniorToken,
      {
        name: 'Bé Học Hai Lớp',
        email: '20269901@khongtunhi.com',
        classCode: 'PROV-B',
        preserveExistingClasses: true,
        courseIds: [],
      }
    );
    expect(provMulti.status).toBe(200);
    expect(provMulti.data.ok).toBe(true);
    const stuMulti = harness.state.tables.ktn_students.find(
      (s: any) => s.email === '20269901@khongtunhi.com'
    );
    expect(stuMulti.class_code).toBe('PROV-A');
    expect(stuMulti.enrolled_classes).toEqual(expect.arrayContaining(['PROV-A', 'PROV-B']));

    // 2. Updating profile of suspended student keeps account_status === 'suspended'
    const updateSusp = await callApi(harness, 'POST', '/api/ktn/students/courses', seniorToken, {
      action: 'update_profile',
      email: '20269902@khongtunhi.com',
      name: 'Bé Đang Tạm Khóa (Sửa)',
    });
    expect(updateSusp.status).toBe(200);
    expect(updateSusp.data.accountStatus).toBe('suspended');

    // 3. Assigning a student who has legacy OLD-ARCHIVED residue to PROV-B succeeds and prunes OLD-ARCHIVED
    const transferWithLegacy = await callApi(
      harness,
      'POST',
      '/api/ktn/students/courses',
      seniorToken,
      {
        action: 'assign_class',
        email: '20269902@khongtunhi.com',
        classCode: 'PROV-B',
        enrolledClasses: ['PROV-B', 'OLD-ARCHIVED'],
      }
    );
    expect(transferWithLegacy.status).toBe(200);
    expect(transferWithLegacy.data.student.enrolled_classes).toEqual(['PROV-B']);

    // 4. Attempting to newly assign an un-enrolled archived class still returns 409
    const rejectNewArchived = await callApi(
      harness,
      'POST',
      '/api/ktn/students/courses',
      seniorToken,
      {
        action: 'assign_class',
        email: '20269901@khongtunhi.com',
        classCode: 'OLD-ARCHIVED',
        enrolledClasses: ['PROV-A', 'OLD-ARCHIVED'],
      }
    );
    expect(rejectNewArchived.status).toBe(409);
  });

  it('keeps Ops Manager login, adminTier=ops, password changes, and lock enforcement authoritative even when a shadow row exists in ktn_advisors', async () => {
    const opsEmail = 'ops.consult@khongtunhi.com';
    const opsName = 'Quản lý Vận hành Tư vấn';
    const opsPass = 'OpsConsult#2026';
    const opsNewPass = 'OpsConsultNew#2026';

    // 1. Senior Admin creates an Ops Manager account
    const createOps = await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: opsEmail,
      name: opsName,
      active: true,
      password: opsPass,
    });
    expect(createOps.status).toBe(200);
    expect(createOps.data.ok).toBe(true);

    // 2. Simulate consultation RPC / ensureManagerAdvisorRecord auto-inserting a shadow row in ktn_advisors
    if (!Array.isArray(harness.state.tables.ktn_advisors)) {
      harness.state.tables.ktn_advisors = [];
    }
    harness.state.tables.ktn_advisors.push({
      email: opsEmail,
      name: 'ops.consult',
      active: true,
      role: 'manager',
      updated_at: new Date().toISOString(),
    });

    // 3. Login succeeds with Ops Manager password, preserving adminTier='ops', no advisorRole, and authoritative name
    const loginOk = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsPass,
    });
    expect(loginOk.status).toBe(200);
    expect(loginOk.data.ok).toBe(true);
    expect(loginOk.data.user.role).toBe('admin');
    expect(loginOk.data.user.adminTier).toBe('ops');
    expect(loginOk.data.user.advisorRole).toBeUndefined();
    expect(loginOk.data.user.name).toBe(opsName);

    const opsToken = loginOk.data.token as string;

    // 4. Wrong password AND staff/test rotated password are both rejected with 401
    const loginWrong = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: 'WrongPass123',
    });
    expect(loginWrong.status).toBe(401);

    const staffSecret = String(harness.env?.KTN_STAFF_AND_TEST_PASSWORD || '').trim();
    if (staffSecret && staffSecret !== opsPass) {
      const loginRotated = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
        identifier: opsEmail,
        password: staffSecret,
      });
      expect(loginRotated.status).toBe(401);
    }

    // 5. Session revalidation keeps adminTier='ops'
    const sessionRes = await callApi(harness, 'GET', '/api/ktn/auth/session', opsToken);
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.data.user.role).toBe('admin');
    expect(sessionRes.data.user.adminTier).toBe('ops');

    // 6. No silent privilege escalation to senior admin
    const execDenied = await callApi(harness, 'GET', '/api/ktn/admin/executive-overview', opsToken);
    expect(execDenied.status).toBe(403);
    expect(execDenied.data.error).toBe('SENIOR_ADMIN_ONLY');

    // 7. Password change writes to ADMIN_CREDENTIAL_META, revokes old token, rejects old password, accepts new password
    const changePwd = await callApi(harness, 'POST', '/api/ktn/auth/change-password', opsToken, {
      currentPassword: opsPass,
      newPassword: opsNewPass,
    });
    expect(changePwd.status).toBe(200);
    expect(changePwd.data.ok).toBe(true);

    const oldTokenSession = await callApi(harness, 'GET', '/api/ktn/auth/session', opsToken);
    expect(oldTokenSession.status).toBe(401);

    const oldPwdLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsPass,
    });
    expect(oldPwdLogin.status).toBe(401);

    const newPwdLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsNewPass,
    });
    expect(newPwdLogin.status).toBe(200);
    expect(newPwdLogin.data.user.role).toBe('admin');
    expect(newPwdLogin.data.user.adminTier).toBe('ops');
    expect(newPwdLogin.data.user.advisorRole).toBeUndefined();
    const freshOpsToken = newPwdLogin.data.token as string;

    // 8. Senior Admin locks Ops Manager -> existing session & fresh login both return 403 OPS_MANAGER_INACTIVE
    const lockRes = await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: opsEmail,
      name: opsName,
      active: false,
    });
    expect(lockRes.status).toBe(200);
    expect(lockRes.data.manager.active).toBe(false);

    const lockedSession = await callApi(harness, 'GET', '/api/ktn/auth/session', freshOpsToken);
    expect(lockedSession.status).toBe(403);
    expect(lockedSession.data.error).toBe('OPS_MANAGER_INACTIVE');

    const lockedLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsNewPass,
    });
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.data.error).toBe('OPS_MANAGER_INACTIVE');

    // Edge case: even if ktn_advisors shadow row remained active=true, login must STILL block with 403 OPS_MANAGER_INACTIVE
    const shadowRow = harness.state.tables.ktn_advisors.find((a: any) => a.email === opsEmail);
    expect(shadowRow?.active).toBe(false);
    shadowRow.active = true;

    const lockedLoginWithActiveShadow = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: opsEmail,
      password: opsNewPass,
    });
    expect(lockedLoginWithActiveShadow.status).toBe(403);
    expect(lockedLoginWithActiveShadow.data.error).toBe('OPS_MANAGER_INACTIVE');
  });
});
