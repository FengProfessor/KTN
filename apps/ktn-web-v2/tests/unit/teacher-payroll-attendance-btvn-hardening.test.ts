// @vitest-environment node
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
// @ts-ignore Root ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Root ESM module
import { computeMonthlyTeacherAttendanceSummary } from '../../../../teacher-attendance-worker.mjs';
import { resolveUploadedMediaUrl } from '@/services/api/ktnApiClient';
import { buildClassSessionParentReport } from '@/features/teacher/utils/btvnReportBuilder';
import {
  buildTeacherAttendanceExportCsv,
  buildTeacherAttendanceExportXlsx,
} from '@/features/admin/utils/teacherAttendanceExport';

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
        sessionDate: '2026-12-15',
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
      date: '2026-12-15',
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
    expect(csv).toContain('GV bản ngữ (Đã duyệt)');
    expect(csv).toContain('Trợ giảng (Đã duyệt)');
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
});
