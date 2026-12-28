// @vitest-environment node
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
// @ts-ignore Root ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Root ESM module
import { computeMonthlyTeacherAttendanceSummary, computeTeacherPendingCompletions } from '../../../../teacher-attendance-worker.mjs';
import { resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { buildClassSessionParentReport } from '@/features/teacher/utils/btvnReportBuilder';
import {
  buildTeacherAttendanceExportCsv,
  buildTeacherAttendanceExportXlsx,
} from '@/features/admin/utils/teacherAttendanceExport';
import {
  classifyCalendarBlockState,
  computeClassSheetSessionDates,
  computeWeekCalendarBlocks,
  getVnWeekDays,
  suggestNextLevelClassDraft,
} from '@/features/teacher/utils/scheduleCalendarUtils';

function signTestToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 7 * 86400 * 1000
): string {
  const data = {
    ...payload,
    jti: payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

async function callWorker(
  harness: any,
  method: string,
  urlPath: string,
  token?: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
) {
  const headers: Record<string, string> = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`http://localhost${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await harness.workerModule.fetch(req, harness.env);
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

describe('KTN Teacher Payroll, Attendance, Photo Proof & BTVN Security Hardening', () => {
  it('1. Allows substitute & trial teachers to presign proof photo upload with scopeHint=teaching_proof (never 403)', async () => {
    const harness = createLocalWorkerHarness();
    const subTeacherToken = signTestToken({
      role: 'teacher',
      email: 'thu.ha@khongtunhi.com',
      name: 'Cô Thu Hà',
      teacherCode: 'GV-09',
    });

    // Substitute upload for an unowned class YCT2-04 using scopeHint only
    const subUpload = await callWorker(harness, 'POST', '/api/ktn/upload-url', subTeacherToken, {
      fileName: 'proof-sub.jpg',
      fileType: 'image/jpeg',
      sizeBytes: 120000,
      classCode: 'YCT2-04',
      scopeHint: 'teaching_proof',
      folder: 'teaching-proofs',
    });
    expect(subUpload.status).toBe(200);
    expect(subUpload.data.ok).toBe(true);

    // Trial class upload ("DẠY THỬ")
    const trialUpload = await callWorker(harness, 'POST', '/api/ktn/upload-url', subTeacherToken, {
      fileName: 'proof-trial.jpg',
      fileType: 'image/jpeg',
      sizeBytes: 98000,
      classCode: 'DẠY THỬ',
      scopeHint: 'teaching_proof',
      folder: 'teaching-proofs',
    });
    expect(trialUpload.status).toBe(200);
    expect(trialUpload.data.ok).toBe(true);
  });

  it('2. Suppresses primary teacher credit when approved Native Teacher has replacesPrimaryCredit=true EVEN IF session is taught', () => {
    const summary = computeMonthlyTeacherAttendanceSummary({
      month: '2026-12',
      nowMs: Date.UTC(2026, 11, 20, 12, 0, 0),
      teachers: [
        { code: 'GV-08', email: 'linh.lam@khongtunhi.com', name: 'Cô Linh', assigned_classes: ['YCT2-04'] },
        { code: 'GV-NAT', email: 'native@khongtunhi.com', name: 'Teacher Alex', assigned_classes: [] },
        { code: 'GV-TA', email: 'ta@khongtunhi.com', name: 'Trợ giảng An', assigned_classes: [] },
      ],
      classes: [
        { id: 'YCT2-04', name: 'Lớp YCT2-04', teacher_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', active: true },
      ],
      scheduleConfigs: [
        {
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2], // Tuesdays
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-12-01',
          effectiveUntil: '2026-12-10',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        },
      ],
      classSessions: [
        // Dec 1 & Dec 8 marked taught by primary teacher
        { class_code: 'YCT2-04', session_num: 1, session_date: '2026-12-01', status: 'taught', taught_by_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', taught_at: '2026-12-01T14:00:00Z' },
        { class_code: 'YCT2-04', session_num: 2, session_date: '2026-12-08', status: 'taught', taught_by_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', taught_at: '2026-12-08T14:00:00Z' },
      ],
      teachingAssignments: [
        {
          id: 'COTEACH_YCT2-04_2026-12-08_native_teacher_GV-NAT',
          type: 'native_teacher',
          classCode: 'YCT2-04',
          sessionDate: '2026-12-08',
          assignedTeacherEmail: 'native@khongtunhi.com',
          assignedTeacherCode: 'GV-NAT',
          assignedTeacherName: 'Teacher Alex',
          originalTeacherEmail: 'linh.lam@khongtunhi.com',
          replacesPrimaryCredit: true,
          status: 'completed',
          taughtAt: '2026-12-08T14:05:00Z',
        },
        {
          id: 'COTEACH_YCT2-04_2026-12-08_assistant_GV-TA',
          type: 'assistant',
          classCode: 'YCT2-04',
          sessionDate: '2026-12-08',
          assignedTeacherEmail: 'ta@khongtunhi.com',
          assignedTeacherCode: 'GV-TA',
          assignedTeacherName: 'Trợ giảng An',
          originalTeacherEmail: 'linh.lam@khongtunhi.com',
          replacesPrimaryCredit: false,
          status: 'completed',
          taughtAt: '2026-12-08T14:05:00Z',
        },
      ],
      attendance: [],
    });

    const linh = summary.items.find((i: any) => i.teacherEmail === 'linh.lam@khongtunhi.com');
    const native = summary.items.find((i: any) => i.teacherEmail === 'native@khongtunhi.com');
    const ta = summary.items.find((i: any) => i.teacherEmail === 'ta@khongtunhi.com');

    // Linh taught Dec 1 (+1) and Dec 8 was replaced by approved Native Teacher (+0) => total 1!
    expect(linh.completedCountedCount).toBe(1);
    expect(native.nativeTaughtCount).toBe(1);
    expect(native.completedCountedCount).toBe(1);
    expect(ta.assistantTaughtCount).toBe(1);
    expect(ta.completedCountedCount).toBe(1);
  });

  it('3. Filters student GET /api/ktn/attendance strictly by classCode and grants substitute teacher GET & POST attendance access', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestToken({
      role: 'student',
      email: 'minhkhang@khongtunhi.com',
      name: 'Minh Khang',
      classCode: 'YCT1-01',
    });
    harness.state.tables.ktn_attendance.push(
      { id: 'ATT-YCT1-01-S1-minhkhang@khongtunhi.com', class_code: 'YCT1-01', student_email: 'minhkhang@khongtunhi.com', lesson_num: 1, session_num: 1, date: '2026-12-01', status: 'present' },
      { id: 'ATT-HSK1-02-S1-minhkhang@khongtunhi.com', class_code: 'HSK1-02', student_email: 'minhkhang@khongtunhi.com', lesson_num: 1, session_num: 1, date: '2026-12-02', status: 'absent_unexcused' }
    );

    const stuAttRes = await callWorker(harness, 'GET', '/api/ktn/attendance?classCode=YCT1-01', stuToken);
    expect(stuAttRes.status).toBe(200);
    expect(stuAttRes.data.records).toHaveLength(1);
    expect(stuAttRes.data.records[0].class_code).toBe('YCT1-01');

    // Assign thu.ha@khongtunhi.com as active substitute for YCT2-04
    const subId = 'SUB_YCT2-04_2026-12-15_TEST';
    harness.state.tables.ktn_dlp_alerts.push({
      id: subId,
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      sender_email: 'admin@khongtunhi.com',
      sender_name: 'YCT2-04',
      sender_role: 'admin',
      reason: 'TEACHING_ASSIGNMENT_SUB',
      blocked_content: JSON.stringify({
        id: subId,
        type: 'substitute',
        classCode: 'YCT2-04',
        sessionDate: new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
        assignedTeacherEmail: 'thu.ha@khongtunhi.com',
        assignedTeacherCode: 'GV-09',
        originalTeacherEmail: 'linh.lam@khongtunhi.com',
        status: 'assigned',
      }),
      created_at: new Date().toISOString(),
    });
    const subToken = signTestToken({
      role: 'teacher',
      email: 'thu.ha@khongtunhi.com',
      name: 'Cô Thu Hà',
      teacherCode: 'GV-09',
    });

    const getSubAtt = await callWorker(harness, 'GET', '/api/ktn/attendance?classCode=YCT2-04', subToken);
    expect(getSubAtt.status).toBe(200);

    const postSubAtt = await callWorker(harness, 'POST', '/api/ktn/attendance', subToken, {
      classCode: 'YCT2-04',
      sessionNum: 12,
      date: new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
      records: [{ studentEmail: 'hoangngan@khongtunhi.com', studentName: 'Hoàng Ngân', status: 'present' }],
    });
    expect(postSubAtt.status).toBe(200);
    expect(postSubAtt.data.records).toHaveLength(1);
  });

  it('4. buildClassSessionParentReport generates accurate Vietnamese Zalo parent report & Excel/CSV totals reconcile', async () => {
    const report = buildClassSessionParentReport({
      className: 'Lớp YCT2-04',
      classCode: 'YCT2-04',
      sessionNum: 5,
      sessionDate: '2026-12-13',
      recordingUrl: 'https://zoom.us/rec/share/demo123',
      exercises: [
        { id: 'ex1', num: 1, type: 'text', title: 'Đọc từ mới Bài 5', prompt: 'Quay video đọc 10 từ mới', status: 'published' },
      ],
      students: [
        { email: 'an@khongtunhi.com', name: 'Bé An', code: 'HS01' },
        { email: 'binh@khongtunhi.com', name: 'Bé Bình', code: 'HS02' },
      ],
      attendanceByEmail: { 'an@khongtunhi.com': 'present', 'binh@khongtunhi.com': 'absent_unexcused' },
      homeworksByEmailSession: new Map([
        ['an@khongtunhi.com|5', [{ id: 'hw1', student_email: 'an@khongtunhi.com', course_id: 'CLASS_YCT2-04', lesson_num: 501, status: 'graded', score: 9.5 } as any]],
      ]),
    });
    expect(report).toContain('BÁO CÁO BUỔI 5 - LỚP YCT2-04');
    expect(report).toContain('Có mặt: 1');
    expect(report).toContain('Vắng: 1');
    expect(report).toContain('Bé An: 9.5/10');
    expect(report).toContain('Bé Bình');
    expect(report).toContain('https://zoom.us/rec/share/demo123');

    const sampleSummary: any = {
      ok: true,
      month: '2026-12',
      generatedAt: '2026-12-31T10:00:00Z',
      kpi: { totalTeachers: 1, totalScheduledPastSessions: 1, totalCountedSessions: 2, totalUncompletedExcluded: 0, totalPostponedExcluded: 0, teachersWithMissingConfirmations: 0 },
      items: [
        {
          teacherCode: 'GV-08',
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Linh',
          assignedClasses: ['YCT2-04'],
          scheduledTotalCount: 1,
          scheduledPastCount: 1,
          upcomingScheduledCount: 0,
          completedCountedCount: 2,
          uncompletedExcludedCount: 0,
          postponedExcludedCount: 0,
          extraTaughtCount: 0,
          substituteTaughtCount: 0,
          trialTaughtCount: 1,
          nativeTaughtCount: 0,
          assistantTaughtCount: 0,
          pendingApprovalCount: 0,
          classBreakdown: [{ classCode: 'YCT2-04', className: 'YCT2-04', taughtCount: 1, uncompletedCount: 0, postponedCount: 0 }],
        },
      ],
      sessionDetails: [],
      missingItems: [],
      pendingApprovals: [],
    };
    const csv = buildTeacherAttendanceExportCsv(sampleSummary);
    expect(csv).toContain('GV bản ngữ');
    expect(csv).toContain('Trợ giảng');
    expect(csv).toContain('Chờ duyệt');

    const xlsxBytes = buildTeacherAttendanceExportXlsx(sampleSummary);
    const zip = await JSZip.loadAsync(xlsxBytes);
    const sheet2Xml = await zip.file('xl/worksheets/sheet2.xml')!.async('string');
    expect(sheet2Xml).toContain('DẠY THỬ');
  });

  it('5. Blocks javascript:/data: XSS URLs & preserves existing exercise numbering on delete', async () => {
    expect(resolveUploadedMediaUrl('javascript:alert(1)')).toBe('');
    expect(resolveUploadedMediaUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(resolveUploadedMediaUrl('https://d21acfi38wn3iy.cloudfront.net/resource/ok.png')).toContain('cloudfront.net');

    const harness = createLocalWorkerHarness();
    const adminToken = signTestToken({ role: 'admin', email: 'quanly@khongtunhi.com', name: 'Admin' });

    const xssRes = await callWorker(harness, 'POST', '/api/ktn/class-sessions', adminToken, {
      classCode: 'YCT2-04',
      sessionNum: 7,
      exercises: [
        {
          id: 'ex-xss',
          title: 'Bad',
          attachments: [{ id: 'a1', name: 'evil.pdf', url: 'javascript:alert(1)' }],
        },
      ],
    });
    expect(xssRes.status).toBe(400);
    expect(xssRes.data.error).toBe('INVALID_ATTACHMENT_URL');

    // Create 2 exercises -> delete #1 -> add #3 => #2 stays num=2 (never shifts to 1!), new exercise gets num=3
    const createRes = await callWorker(harness, 'POST', '/api/ktn/class-sessions', adminToken, {
      classCode: 'YCT2-04',
      sessionNum: 8,
      exercises: [
        { id: 'ex-1', title: 'Ex 1', prompt: 'One' },
        { id: 'ex-2', title: 'Ex 2', prompt: 'Two' },
      ],
    });
    expect(createRes.status).toBe(200);
    expect(createRes.data.sessionItem.exercises.map((e: any) => e.num)).toEqual([1, 2]);

    const delAndAddRes = await callWorker(harness, 'POST', '/api/ktn/class-sessions', adminToken, {
      classCode: 'YCT2-04',
      sessionNum: 8,
      deletedExerciseIds: ['ex-1'],
      exercises: [
        { id: 'ex-2', title: 'Ex 2', prompt: 'Two updated' },
        { id: 'ex-3', title: 'Ex 3', prompt: 'Three' },
      ],
    });
    expect(delAndAddRes.status).toBe(200);
    expect(delAndAddRes.data.sessionItem.exercises.map((e: any) => ({ id: e.id, num: e.num }))).toEqual([
      { id: 'ex-2', num: 2 },
      { id: 'ex-3', num: 3 },
    ]);
  });

  it('6. Forum answers preserve pending/revision_requested without fake grading and sync correction attachments', async () => {
    const harness = createLocalWorkerHarness();
    const teacherToken = signTestToken({
      role: 'teacher',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Linh',
      teacherCode: 'GV-08',
    });

    harness.state.tables.ktn_homeworks.push({
      id: 'HW-SYNC-1',
      student_email: 'hoangngan@khongtunhi.com',
      student_name: 'Hoàng Ngân',
      class_code: null,
      course_id: '6adadba969897b0002482ca5',
      lesson_num: 1,
      status: 'pending',
      score: null,
      workbook_answers: { q1: 'A' },
      submitted_at: new Date().toISOString(),
    });
    const forumQuestion = {
      id: 'FQ-HW-SYNC-1',
      homework_id: 'HW-SYNC-1',
      course_id: '6adadba969897b0002482ca5',
      lesson_num: 1,
      author_email: 'hoangngan@khongtunhi.com',
      author_name: 'Hoàng Ngân',
      author_role: 'student',
      title: 'Bài tập Bài 1',
      content: 'Em nộp bài ạ',
      status: 'open',
      homework_status: 'pending',
      created_at: new Date().toISOString(),
    };
    harness.state.tables.ktn_forum_questions = harness.state.tables.ktn_forum_questions || [];
    harness.state.tables.ktn_forum_questions.push(forumQuestion);
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'FQ-HW-SYNC-1',
      room_id: 'FORUM_QUESTION',
      sender_email: 'hoangngan@khongtunhi.com',
      sender_name: 'Hoàng Ngân',
      sender_role: 'student',
      reason: 'FORUM_QUESTION',
      blocked_content: JSON.stringify(forumQuestion),
      created_at: forumQuestion.created_at,
    });

    // Plain follow-up comment by teacher without homeworkStatus or homeworkScore must KEEP homework pending!
    const commentRes = await callWorker(harness, 'POST', '/api/ktn/forum/answers', teacherToken, {
      questionId: 'FQ-HW-SYNC-1',
      content: 'Cô đang xem bài con nhé',
    });
    expect(commentRes.status).toBe(200);
    const hwAfterComment = harness.state.tables.ktn_homeworks.find((h: any) => h.id === 'HW-SYNC-1');
    expect(hwAfterComment.status).toBe('pending');

    // Explicit revision_requested WITHOUT numeric score + annotated image attachment
    const revRes = await callWorker(harness, 'POST', '/api/ktn/forum/answers', teacherToken, {
      questionId: 'FQ-HW-SYNC-1',
      content: 'Con viết lại nét phẩy giúp cô nhé',
      homeworkStatus: 'revision_requested',
      attachments: [
        {
          id: 'att-corr-1',
          name: 'sua-net-chua-bai.png',
          url: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/sua-net-chua-bai.png',
          mimeType: 'image/png',
          sizeBytes: 24500,
        },
      ],
    });
    expect(revRes.status).toBe(200);
    const hwAfterRev = harness.state.tables.ktn_homeworks.find((h: any) => h.id === 'HW-SYNC-1');
    expect(hwAfterRev.status).toBe('revision_requested');
    expect(hwAfterRev.score).toBeNull();
    expect(hwAfterRev.workbook_answers?._gradedViaForum?.attachments).toHaveLength(1);
    const syncedAtt = hwAfterRev.workbook_answers?._gradedViaForum?.attachments[0];
    expect(syncedAtt?.fileUrl || syncedAtt?.url).toContain('sua-net-chua-bai.png');

    // Security check: on real production host, spoofed X-KTN-QA-Simulated-Now must NEVER bypass PAST_MONTH_LOCKED
    const prodSpoofRes = await harness.workerModule.fetch(
      new Request('https://khongtunhi.com/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2025-01-15T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 1,
          sessionDate: '2025-01-10',
          action: 'taught',
          proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/proof.jpg',
        }),
      }),
      harness.env
    );
    expect(prodSpoofRes.status).toBe(403);
    const prodSpoofData = await prodSpoofRes.json();
    expect(prodSpoofData.error).toBe('PAST_MONTH_LOCKED');
  });

  it('6. Supports multi-shift same day payroll + duplicate-proof flags, blocks future taught date, enforces co-teach Rules 2 & 3, preserves pending_approval, and supports cancel', async () => {
    const multiSummary = computeMonthlyTeacherAttendanceSummary({
      month: '2026-12',
      nowMs: Date.UTC(2026, 11, 20, 12, 0, 0),
      teachers: [
        { code: 'GV-08', email: 'linh.lam@khongtunhi.com', name: 'Cô Linh', assigned_classes: ['YCT2-04'] },
      ],
      classes: [
        { id: 'YCT2-04', name: 'Lớp YCT2-04', teacher_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', active: true },
      ],
      scheduleConfigs: [
        {
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [4],
          startTime: '19:00',
          endTime: '20:00',
          effectiveFrom: '2026-12-01',
          effectiveUntil: '2026-12-20',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        },
      ],
      classSessions: [
        {
          class_code: 'YCT2-04',
          session_num: 1,
          session_date: '2026-12-10',
          status: 'taught',
          taught_by_email: 'linh.lam@khongtunhi.com',
          teacher_code: 'GV-08',
          proof_image_url: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/same.jpg',
          taught_at: '2026-12-10T12:00:00Z',
        },
        {
          class_code: 'YCT2-04',
          session_num: 2,
          session_date: '2026-12-10',
          status: 'taught',
          taught_by_email: 'linh.lam@khongtunhi.com',
          teacher_code: 'GV-08',
          proof_image_url: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/same.jpg',
          taught_at: '2026-12-10T14:00:00Z',
        },
      ],
      teachingAssignments: [],
      attendance: [],
    });
    const linhRow = multiSummary.items.find((i: any) => i.teacherEmail === 'linh.lam@khongtunhi.com');
    expect(linhRow.completedCountedCount).toBe(2);
    const sameDayDetails = multiSummary.sessionDetails.filter((d: any) => d.sessionDate === '2026-12-10');
    expect(sameDayDetails).toHaveLength(2);
    expect(sameDayDetails.every((d: any) => d.sameDayShiftCount === 2 && d.sameDayDuplicateProof === true)).toBe(true);

    // Worker API checks
    const harness = createLocalWorkerHarness();
    harness.state.tables.ktn_teachers.push(
      { code: 'GV-08', email: 'linh.lam@khongtunhi.com', name: 'Cô Linh', active: true, assigned_classes: ['YCT2-04'] },
      { code: 'GV-NAT', email: 'native@khongtunhi.com', name: 'Teacher Alex', active: true, assigned_classes: [] }
    );
    harness.state.tables.ktn_classes.push({
      id: 'YCT2-04',
      name: 'Lớp YCT2-04',
      teacher_email: 'linh.lam@khongtunhi.com',
      teacher_code: 'GV-08',
      active: true,
    });
    const linhToken = signTestToken({
      role: 'teacher',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Linh',
      teacherCode: 'GV-08',
    });

    // Future date taught blocked
    const futureRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 3,
      sessionDate: '2099-12-25',
      action: 'taught',
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/proof.jpg',
    });
    expect(futureRes.status).toBe(400);
    expect(futureRes.data.error).toBe('FUTURE_SESSION_DATE_FORBIDDEN');

    const nowVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    // Solo self-assistant still forbidden
    const soloSelfRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-co-teachers', linhToken, {
      classCode: 'YCT2-04',
      sessionDate: nowVn,
      participants: [{ role: 'assistant', teacherEmail: 'linh.lam@khongtunhi.com' }],
    });
    expect(soloSelfRes.status).toBe(400);
    expect(soloSelfRes.data.error).toBe('SELF_ASSIGNMENT_FORBIDDEN');

    // Native + self assistant succeeds AND auto-enforces replacesPrimaryCredit = true (Rule 2 + Rule 3)
    const comboRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-co-teachers', linhToken, {
      classCode: 'YCT2-04',
      sessionDate: nowVn,
      replacesPrimaryCredit: false,
      participants: [
        { role: 'native_teacher', teacherEmail: 'native@khongtunhi.com' },
        { role: 'assistant', teacherEmail: 'linh.lam@khongtunhi.com' },
      ],
    });
    expect(comboRes.status).toBe(200);
    const nativeRec = comboRes.data.assignments.find((a: any) => a.type === 'native_teacher');
    const taRec = comboRes.data.assignments.find((a: any) => a.type === 'assistant');
    expect(nativeRec.replacesPrimaryCredit).toBe(true);
    expect(nativeRec.status).toBe('assigned');
    expect(taRec.status).toBe('assigned');

    // Teacher can withdraw assigned co-teach BEFORE completion via cancel endpoint
    const cancelRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-co-teachers/cancel', linhToken, {
      assignmentId: taRec.id,
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.data.assignment.status).toBe('cancelled');

    // Future-date native_teacher completion MUST be blocked with 400 FUTURE_SESSION_DATE_FORBIDDEN
    const futureCoRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-co-teachers', linhToken, {
      classCode: 'YCT2-04',
      sessionDate: '2099-12-25',
      participants: [{ role: 'native_teacher', teacherEmail: 'native@khongtunhi.com' }],
    });
    expect(futureCoRes.status).toBe(200);
    const futureNativeRec = futureCoRes.data.assignments[0];
    const futureCompleteRes = await callWorker(harness, 'POST', '/api/ktn/teacher/teaching-assignments/complete', linhToken, {
      assignmentId: futureNativeRec.id,
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/coteach-future.jpg',
    });
    expect(futureCompleteRes.status).toBe(400);
    expect(futureCompleteRes.data.error).toBe('FUTURE_SESSION_DATE_FORBIDDEN');

    // Uploading proof by homeroom teacher directly completes the assigned co-teach session (no manager approval)
    const proofRes = await callWorker(harness, 'POST', '/api/ktn/teacher/teaching-assignments/complete', linhToken, {
      assignmentId: nativeRec.id,
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/coteach.jpg',
    });
    expect(proofRes.status).toBe(200);
    expect(proofRes.data.assignment.status).toBe('completed');
    expect(proofRes.data.assignment.proofImageUrl).toContain('coteach.jpg');

    // After completion, teacher cannot self-cancel (409 ALREADY_COMPLETED)
    const cancelAfterRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-co-teachers/cancel', linhToken, {
      assignmentId: nativeRec.id,
    });
    expect(cancelAfterRes.status).toBe(409);
    expect(cancelAfterRes.data.error).toBe('ALREADY_COMPLETED');
  });

  it('7. Never overwrites Shift 1 on confirmAdditionalShift=true, preserves taught status on BTVN save, surfaces unconfirmed attendance on unscheduled classes, and lists crossMonthAnomalies', async () => {
    const harness = createLocalWorkerHarness();
    harness.state.tables.ktn_teachers.push({
      code: 'GV-08',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Linh',
      active: true,
      assigned_classes: ['YCT2-04'],
    });
    harness.state.tables.ktn_classes.push({
      id: 'YCT2-04',
      name: 'Lớp YCT2-04',
      teacher_email: 'linh.lam@khongtunhi.com',
      teacher_code: 'GV-08',
      active: true,
      current_lesson: 1,
    });
    const linhToken = signTestToken({
      role: 'teacher',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Linh',
      teacherCode: 'GV-08',
    });
    const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    // Confirm Shift 1 on B1
    const shift1Res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 1,
      sessionDate: todayVn,
      action: 'taught',
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/s1.jpg',
    });
    expect(shift1Res.status).toBe(200);
    expect(shift1Res.data.sessionNum).toBe(1);

    // Confirm Shift 2 on same date passing sessionNum: 1 + confirmAdditionalShift: true -> MUST allocate B2 instead of overwriting B1
    const shift2Res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 1,
      sessionDate: todayVn,
      action: 'taught',
      confirmAdditionalShift: true,
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/s2.jpg',
    });
    expect(shift2Res.status).toBe(200);
    expect(shift2Res.data.sessionNum).toBe(2);

    const b1 = harness.state.tables.ktn_class_sessions.find((r: any) => r.id === 'YCT2-04-B1');
    const b2 = harness.state.tables.ktn_class_sessions.find((r: any) => r.id === 'YCT2-04-B2');
    expect(b1.status).toBe('taught');
    expect(b1.proof_image_url).toContain('s1.jpg');
    expect(b2.status).toBe('taught');
    expect(b2.proof_image_url).toContain('s2.jpg');

    // Saving BTVN via POST /api/ktn/class-sessions even with accidental sessionStatus:'scheduled' preserves status:'taught'
    const btvnSaveRes = await callWorker(harness, 'POST', '/api/ktn/class-sessions', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 1,
      sessionStatus: 'scheduled',
      summary: 'Làm bài tập về nhà',
      exercises: [{ title: 'BT1', prompt: 'Viết chữ Hán', status: 'published' }],
    });
    expect(btvnSaveRes.status).toBe(200);
    expect(b1.status).toBe('taught');
    expect(b1.proof_image_url).toContain('s1.jpg');

    // Unscheduled class with recorded ktn_attendance MUST appear in pending & monthly uncompleted_excluded, and cross-month photo-backed session surfaces in crossMonthAnomalies
    const attRows = [
      { class_code: 'UNSCHED-1', session_num: 5, student_code: 'HV-1', date: '2026-12-11', status: 'present' },
      { class_code: 'UNSCHED-1', session_num: 6, student_code: 'HV-1', date: '2026-12-11', status: 'present' },
    ];
    const pendingRes = computeTeacherPendingCompletions({
      teacherEmail: 'gv@khongtunhi.com',
      nowMs: Date.UTC(2026, 11, 17, 5, 0, 0),
      teachers: [{ code: 'GV-99', email: 'gv@khongtunhi.com', name: 'Cô Test', active: true }],
      classes: [{ id: 'UNSCHED-1', name: 'Lớp tự do', teacher_email: 'gv@khongtunhi.com', teacher_code: 'GV-99', active: true }],
      classSessions: [
        { class_code: 'UNSCHED-1', session_num: 4, session_date: '2026-11-20', status: 'taught', taught_by_email: 'gv@khongtunhi.com', taught_at: '2026-12-05T14:00:00Z', proof_image_url: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/anom.jpg' },
      ],
      attendanceRows: attRows,
      defaultWebStartDate: '2026-12-10',
    });
    expect(pendingRes.pendingCount).toBe(2);
    expect(pendingRes.items.map((it: any) => it.sessionNum)).toEqual([5, 6]);

    const sumRes = computeMonthlyTeacherAttendanceSummary({
      month: '2026-12',
      nowMs: Date.UTC(2026, 11, 17, 5, 0, 0),
      teachers: [{ code: 'GV-99', email: 'gv@khongtunhi.com', name: 'Cô Test', active: true }],
      classes: [{ id: 'UNSCHED-1', name: 'Lớp tự do', teacher_email: 'gv@khongtunhi.com', teacher_code: 'GV-99', active: true }],
      classSessions: [
        { class_code: 'UNSCHED-1', session_num: 4, session_date: '2026-11-20', status: 'taught', taught_by_email: 'gv@khongtunhi.com', taught_at: '2026-12-05T14:00:00Z', proof_image_url: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/anom.jpg' },
      ],
      attendanceRows: attRows,
      defaultWebStartDate: '2026-12-10',
    });
    const gvRow = sumRes.items.find((i: any) => i.teacherEmail === 'gv@khongtunhi.com');
    expect(gvRow.uncompletedExcludedCount).toBe(2);
    expect(sumRes.crossMonthAnomalies).toHaveLength(1);
    expect(sumRes.crossMonthAnomalies[0].sessionNum).toBe(4);
    expect(sumRes.crossMonthAnomalies[0].taughtVnDate).toBe('2026-12-05');
  });

  it('8. Numbers explicit webStartDate (< 10/12) sequentially from Buoi 1 (09/12=B1, 11/12=B2, 16/12=B3) while suppressing red alerts before 10/12', () => {
    const nowMs = Date.parse('2026-12-17T10:00:00+07:00');
    const cls: any = {
      id: 'LO7-THANH-NGOC',
      name: 'CTKTN Lộ 7- T4 - T6 19-20h_KG 9/12',
      teacher_code: 'GV023',
      teacher_email: 'gv023@khongtunhi.com',
      current_lesson: 4,
      total_lessons: 25,
      active: true,
      scheduleConfig: {
        classCode: 'LO7-THANH-NGOC',
        daysOfWeek: [3, 5],
        startTime: '19:00',
        endTime: '20:00',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-12-09',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
        webStartDate: '2026-12-09',
        webStartSessionNum: 1,
      },
    };
    const dbSess: any[] = [
      {
        id: 'LO7-THANH-NGOC-B3',
        class_code: 'LO7-THANH-NGOC',
        session_num: 3,
        session_date: '2026-12-16',
        status: 'taught',
        taught_at: '2026-12-17T09:40:31.752+00:00',
      },
    ];

    const dec9Week = getVnWeekDays(-1, nowMs); // 07/12 - 13/12
    const dec14Week = getVnWeekDays(0, nowMs); // 14/12 - 20/12
    const dec9Blocks = computeWeekCalendarBlocks([cls], dec9Week, { 'LO7-THANH-NGOC': dbSess }, nowMs);
    const dec14Blocks = computeWeekCalendarBlocks([cls], dec14Week, { 'LO7-THANH-NGOC': dbSess }, nowMs);

    expect(dec9Blocks.map((b) => [b.dateStr, b.sessionNum, b.isPreWebStart])).toEqual([
      ['2026-12-09', 1, false],
      ['2026-12-11', 2, false],
    ]);
    expect(classifyCalendarBlockState(dec9Blocks[0], nowMs)).toBe('upcoming');
    expect(classifyCalendarBlockState(dec9Blocks[1], nowMs)).toBe('unconfirmed_overdue');

    expect(dec14Blocks.map((b) => [b.dateStr, b.sessionNum, b.status])).toEqual([
      ['2026-12-16', 3, 'taught'],
      ['2026-12-18', 4, 'scheduled'],
    ]);

    const sheetDates = computeClassSheetSessionDates({
      sessionNumbers: [1, 2, 3, 4],
      dbSessions: dbSess,
      scheduleConfig: cls.scheduleConfig,
      vnToday: '2026-12-17',
    });
    expect(sheetDates.get(1)).toBe('2026-12-09');
    expect(sheetDates.get(2)).toBe('2026-12-11');
    expect(sheetDates.get(3)).toBe('2026-12-16');
    expect(sheetDates.get(4)).toBe('2026-12-18');

    const schedMap = new Map([['LO7-THANH-NGOC', cls.scheduleConfig]]);
    const pendingRes = computeTeacherPendingCompletions({
      teacherEmail: 'gv023@khongtunhi.com',
      nowMs,
      teachers: [{ code: 'GV023', email: 'gv023@khongtunhi.com', name: 'Cô Thanh Ngọc', active: true }],
      classes: [cls],
      scheduleConfigsMap: schedMap,
      classSessions: dbSess,
      defaultWebStartDate: '2026-12-10',
    });
    expect(pendingRes.items.map((i: any) => [i.sessionDate, i.sessionNum])).toEqual([
      ['2026-12-11', 2],
    ]);
  });

  it('9. Suggests collision-free next-level code and lets Ops Manager rename a class code while preserving all sessions & students', async () => {
    const draft = suggestNextLevelClassDraft(
      { id: 'LO6-N01', name: 'CTKTN Lộ 6 · Nhóm 1 KG 15/10', total_lessons: 25 },
      ['LO7-N01', 'LO7-N02', 'LO7-N03', 'LO7-N04']
    );
    expect(draft.newClassCode).toBe('LO7-N05');
    expect(draft.newClassName).toContain('Lộ 7');

    const harness = createLocalWorkerHarness();
    const opsEmail = 'ops.manager@khongtunhi.com';
    harness.state.tables.ktn_dlp_alerts.push({
      id: `OPS_MGR_${opsEmail}`,
      room_id: 'OPS_MANAGER_DIRECTORY',
      sender_email: opsEmail,
      sender_name: 'Ops Manager',
      sender_role: 'admin',
      reason: 'OPS_MANAGER_ACTIVE',
      blocked_content: JSON.stringify({ email: opsEmail, name: 'Ops Manager', active: true }),
      created_at: '2026-12-01T00:00:00Z',
    });
    const opsToken = signTestToken({ email: opsEmail, role: 'admin', adminTier: 'ops', name: 'Ops Manager' });

    const yctSess = (harness.state.tables.ktn_class_sessions || []).find((s: any) => s.class_code === 'YCT2-04');
    expect(yctSess).toBeTruthy();

    // Duplicate target code must 409
    const dupRes = await callWorker(harness, 'POST', '/api/ktn/classes/rename-code', opsToken, {
      oldClassCode: 'YCT2-04',
      newClassCode: 'YCT3-02',
    });
    expect(dupRes.status).toBe(409);

    const renameRes = await callWorker(harness, 'POST', '/api/ktn/classes/rename-code', opsToken, {
      oldClassCode: 'YCT2-04',
      newClassCode: 'YCT2-RENAME',
      newName: 'YCT 2 (Mã chuẩn)',
    });
    expect(renameRes.status).toBe(200);
    expect(renameRes.data.ok).toBe(true);
    expect(renameRes.data.newClassCode).toBe('YCT2-RENAME');
    expect(harness.state.tables.ktn_classes.some((c: any) => c.id === 'YCT2-04')).toBe(false);
    expect(harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-RENAME')?.name).toBe('YCT 2 (Mã chuẩn)');
    expect(harness.state.tables.ktn_class_sessions.some((s: any) => s.class_code === 'YCT2-RENAME')).toBe(true);
    expect(harness.state.tables.ktn_class_sessions.some((s: any) => s.class_code === 'YCT2-04')).toBe(false);
    const stuMoved = harness.state.tables.ktn_students.some((s: any) => s.class_code === 'YCT2-RENAME');
    expect(stuMoved).toBe(true);
  });

  it('10. Supports teacher advance-level close request and Ops Manager 1-click advance-level creation preserving old payroll', async () => {
    const harness = createLocalWorkerHarness();
    const opsEmail = 'ops.manager@khongtunhi.com';
    harness.state.tables.ktn_dlp_alerts.push({
      id: `OPS_MGR_${opsEmail}`,
      room_id: 'OPS_MANAGER_DIRECTORY',
      sender_email: opsEmail,
      sender_name: 'Ops Manager',
      sender_role: 'admin',
      reason: 'OPS_MANAGER_ACTIVE',
      blocked_content: JSON.stringify({ email: opsEmail, name: 'Ops Manager', active: true }),
      created_at: '2026-12-01T00:00:00Z',
    });
    const opsToken = signTestToken({ email: opsEmail, role: 'admin', adminTier: 'ops', name: 'Ops Manager' });
    const linhToken = signTestToken({
      email: 'linh.lam@khongtunhi.com',
      role: 'teacher',
      code: 'GV-01',
      name: 'Cô Lâm Linh',
      assignedClasses: ['YCT2-04'],
    });

    await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-action',
      linhToken,
      {
        classCode: 'YCT2-04',
        sessionNum: 25,
        sessionDate: '2026-12-16',
        action: 'taught',
        proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/b25.jpg',
      },
      { 'X-KTN-QA-Simulated-Now': '2026-12-17T03:00:00Z' }
    );

    const reqRes = await callWorker(harness, 'POST', '/api/ktn/classes/close-request', linhToken, {
      classCode: 'YCT2-04',
      requestType: 'advance_level',
      reason: 'Đã dạy xong khóa — đề xuất lên lộ mới',
    });
    expect(reqRes.status).toBe(200);
    expect(reqRes.data.request.requestType).toBe('advance_level');

    const beforeOldStuCount = harness.state.tables.ktn_students.filter(
      (s: any) => s.class_code === 'YCT2-04'
    ).length;
    expect(beforeOldStuCount).toBeGreaterThan(0);

    const advRes = await callWorker(harness, 'POST', '/api/ktn/classes/advance-level', opsToken, {
      sourceClassCode: 'YCT2-04',
      newClassCode: 'YCT3-04',
      newClassName: 'YCT 3 · Nhóm 4',
      startDate: '2026-12-17',
      totalLessons: 25,
      requestId: reqRes.data.request.id,
    });
    expect(advRes.status).toBe(200);
    expect(advRes.data.ok).toBe(true);
    expect(advRes.data.transferredStudentCount).toBe(beforeOldStuCount);
    expect(advRes.data.payrollPreserved).toBe(true);

    const oldCls = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-04');
    const newCls = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT3-04');
    expect(oldCls.active).toBe(false);
    expect(newCls.active).toBe(true);
    expect(newCls.current_lesson).toBe(1);
    expect(newCls.teacher_email).toBe('linh.lam@khongtunhi.com');

    // Old session B25 stays attributed and counted on closed class
    const oldB25 = harness.state.tables.ktn_class_sessions.find(
      (s: any) => s.class_code === 'YCT2-04' && s.session_num === 25
    );
    expect(oldB25.status).toBe('taught');

    // Students transferred to YCT3-04
    const newStuCount = harness.state.tables.ktn_students.filter(
      (s: any) => s.class_code === 'YCT3-04'
    ).length;
    expect(newStuCount).toBe(beforeOldStuCount);

    // Close request marked approved
    const reqListRes = await callWorker(harness, 'GET', '/api/ktn/classes/close-requests?classCode=YCT2-04', opsToken);
    expect(reqListRes.data.requests[0].status).toBe('approved');

    // New class schedule has webStartDate = 2026-12-17 & webStartSessionNum = 1
    const schedRow = harness.state.tables.ktn_dlp_alerts.find(
      (a: any) => a.id === 'SCHED_CFG_YCT3-04'
    );
    const schedParsed = JSON.parse(schedRow.blocked_content);
    expect(schedParsed.webStartDate).toBe('2026-12-17');
    expect(schedParsed.webStartSessionNum).toBe(1);
  });
});
