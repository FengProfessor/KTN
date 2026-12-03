/**
 * Opaque-Box Public-API Fixture Builder & Independent Asia/Ho_Chi_Minh Date Oracle
 *
 * Uses ONLY public HTTP APIs:
 *   - POST /api/ktn/teachers
 *   - POST /api/ktn/classes
 *   - POST /api/ktn/classes/schedule
 *   - POST /api/ktn/teacher/session-action
 *   - POST /api/ktn/attendance
 *   - POST /api/ktn/students/courses
 */

import { KTN_TEST_PASSWORD, apiCall, apiLogin, assert } from './harness.mjs';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function toVnYmd(epochMs) {
  const d = new Date(epochMs + VN_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function vnDateTimeToUtcMs(ymd, hhmm = '19:30') {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - VN_OFFSET_MS;
}

export function getVnDayOfWeek(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function getMonthLastDay(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function getMonthRange(ym) {
  const lastDay = String(getMonthLastDay(ym)).padStart(2, '0');
  return {
    start: `${ym}-01`,
    end: `${ym}-${lastDay}`,
  };
}

export function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Finds `count` dates matching `daysOfWeek` starting from `startYmd` up to `endYmd`.
 */
export function findDatesInRange(startYmd, endYmd, daysOfWeek) {
  const set = new Set(daysOfWeek);
  const out = [];
  let cur = startYmd;
  while (cur <= endYmd) {
    if (set.has(getVnDayOfWeek(cur))) {
      out.push(cur);
    }
    cur = addDaysYmd(cur, 1);
  }
  return out;
}

/**
 * Returns a deterministic recent past month (`YYYY-MM`) relative to Asia/Ho_Chi_Minh today,
 * guaranteed to be completely in the past so scheduled dates are past sessions.
 */
export function getCompletedPastMonth(monthsAgo = 1) {
  const nowVn = new Date(Date.now() + VN_OFFSET_MS);
  const d = new Date(Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth() - monthsAgo, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentVnMonth() {
  return toVnYmd(Date.now()).slice(0, 7);
}

/**
 * Independent test-side occurrence oracle for a class schedule in a target month.
 */
export function computeExpectedOccurrences({
  month,
  effectiveFrom,
  effectiveUntil,
  daysOfWeek = [],
  startTime = '19:30',
  endTime = '20:45',
  exceptions = [],
  customSessions = [],
}) {
  const { start, end } = getMonthRange(month);
  const effStart = effectiveFrom && effectiveFrom > start ? effectiveFrom : start;
  const effEnd = effectiveUntil && effectiveUntil < end ? effectiveUntil : end;
  const exMap = new Map(exceptions.map((e) => [e.date, e]));
  const result = new Map();

  if (effStart <= effEnd && daysOfWeek.length > 0) {
    for (const ymd of findDatesInRange(effStart, effEnd, daysOfWeek)) {
      const ex = exMap.get(ymd);
      result.set(ymd, {
        date: ymd,
        startTime: ex?.startTime || startTime,
        endTime: ex?.endTime || endTime,
        exceptionStatus: ex?.status || null,
        isMakeup: false,
      });
    }
  }

  for (const ex of exceptions) {
    const mk = ex.makeupDate || ex.newDate;
    if (mk && mk.startsWith(`${month}-`)) {
      result.set(mk, {
        date: mk,
        startTime: ex.makeupTime || ex.newStartTime || startTime,
        endTime: ex.makeupEndTime || endTime,
        exceptionStatus: null,
        isMakeup: true,
      });
    }
  }

  for (const cs of customSessions) {
    if (cs.date && cs.date.startsWith(`${month}-`)) {
      result.set(cs.date, {
        date: cs.date,
        startTime: cs.startTime || startTime,
        endTime: cs.endTime || endTime,
        exceptionStatus: cs.status || null,
        isMakeup: Boolean(cs.isMakeup),
      });
    }
  }

  return Array.from(result.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function createFixtureFactory(apiContext, baseUrl, adminToken, namespaceTag = 'AP') {
  let seq = 0;
  const runId = Math.random().toString(36).slice(2, 6).toUpperCase();

  function nextTag(prefix = 'X') {
    seq += 1;
    return `${namespaceTag}${runId}${prefix}${String(seq).padStart(2, '0')}`;
  }

  async function createTeacher(opts = {}) {
    const tag = nextTag('T');
    const code = opts.code || `GV-${tag}`;
    const email = (opts.email || `gv.${tag.toLowerCase()}@khongtunhi.com`).toLowerCase();
    const name = opts.name || `Cô Kiểm Định ${tag}`;
    const assignedClasses = opts.assignedClasses || [];
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/teachers', {
      method: 'POST',
      token: adminToken,
      body: {
        code,
        name,
        email,
        phone: opts.phone || '0901234567',
        specialty: opts.specialty || 'YCT Thiếu Nhi',
        assignedClasses,
        initialPassword: opts.password || KTN_TEST_PASSWORD,
        active: opts.active !== undefined ? opts.active : true,
        provisionOnIzTeach: false,
      },
    });
    assert(res.ok, `createTeacher(${email}) failed: ${res.status} ${res.text}`);
    return {
      code,
      email,
      name,
      password: opts.password || KTN_TEST_PASSWORD,
      raw: res.json,
      async login() {
        return await apiLogin(apiContext, baseUrl, email, opts.password || KTN_TEST_PASSWORD);
      },
    };
  }

  async function createClass(opts = {}) {
    const tag = nextTag('C');
    const classCode = (opts.classCode || tag).toUpperCase();
    const name = opts.name || `Lớp ${classCode}`;
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/classes', {
      method: 'POST',
      token: adminToken,
      body: {
        id: classCode,
        classCode,
        name,
        teacher_email: opts.teacherEmail || undefined,
        teacherEmail: opts.teacherEmail || undefined,
        teacher_code: opts.teacherCode || undefined,
        teacherCode: opts.teacherCode || undefined,
        total_lessons: opts.totalLessons || 25,
        totalLessons: opts.totalLessons || 25,
        schedule: opts.schedule || '',
      },
    });
    assert(res.ok, `createClass(${classCode}) failed: ${res.status} ${res.text}`);
    return {
      classCode,
      name,
      raw: res.json,
    };
  }

  async function setSchedule({
    classCode,
    mode = 'weekly',
    daysOfWeek = [2, 5],
    startTime = '19:30',
    endTime = '20:45',
    effectiveFrom,
    effectiveUntil = null,
    exceptions = [],
    customSessions = [],
    status = 'confirmed',
    notifyMembers = false,
  }) {
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/classes/schedule', {
      method: 'POST',
      token: adminToken,
      body: {
        classCode,
        mode,
        daysOfWeek,
        startTime,
        endTime,
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom,
        effectiveUntil,
        exceptions,
        customSessions,
        status,
        notifyMembers,
        sendPush: false,
      },
    });
    assert(res.ok, `setSchedule(${classCode}) failed: ${res.status} ${res.text}`);
    return res.json;
  }

  async function createTeacherWithClass(opts = {}) {
    const classCode = (opts.classCode || nextTag('CLS')).toUpperCase();
    const teacher = await createTeacher({
      ...opts.teacher,
      assignedClasses: [classCode, ...(opts.extraClasses || [])],
    });
    const cls = await createClass({
      classCode,
      name: opts.className || `Lớp ${classCode}`,
      teacherEmail: teacher.email,
      teacherCode: teacher.code,
      totalLessons: opts.totalLessons || 25,
    });
    if (opts.schedule) {
      await setSchedule({
        classCode,
        ...opts.schedule,
      });
    }
    return { teacher, cls, classCode };
  }

  async function recordSessionAction(token, payload) {
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/session-action', {
      method: 'POST',
      token,
      body: payload,
    });
    return res;
  }

  async function seedStudentInClass({ classCode, name, email, courseIds }) {
    const tag = nextTag('S');
    const stuEmail = (email || `hv.${tag.toLowerCase()}@khongtunhi.com`).toLowerCase();
    const stuName = name || `Học Viên ${tag}`;
    const hasCourses = Array.isArray(courseIds) && courseIds.length > 0;
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/students/courses', {
      method: 'POST',
      token: adminToken,
      body: {
        action: hasCourses ? 'grant' : 'assign_class',
        email: stuEmail,
        name: stuName,
        classCode,
        enrolledClasses: [classCode],
        initialPassword: KTN_TEST_PASSWORD,
        ...(hasCourses ? { courseIds } : {}),
      },
    });
    assert(res.ok, `seedStudentInClass(${stuEmail}) failed: ${res.status} ${res.text}`);
    return { email: stuEmail, name: stuName, raw: res.json };
  }

  async function seedAndGradeHomework({ teacherToken, classCode, courseId = 'yct1', lessonNum = 1 }) {
    const stu = await seedStudentInClass({ classCode, courseIds: [courseId] });
    const stuAuth = await apiLogin(apiContext, baseUrl, stu.email, KTN_TEST_PASSWORD);
    const hw = await apiCall(apiContext, baseUrl, '/api/ktn/homeworks', {
      method: 'POST',
      token: stuAuth.token,
      body: {
        courseId,
        classCode,
        lessonNum,
        lessonTitle: `Bài ${lessonNum}`,
        submissionMode: 'text',
        textAnswer: 'Ni hao',
      },
    });
    assert(
      hw.ok && hw.json?.homework?.id,
      `POST /api/ktn/homeworks failed (${hw.status}): ${hw.text}`
    );
    const gradeRes = await apiCall(apiContext, baseUrl, '/api/ktn/homeworks/grade', {
      method: 'PATCH',
      token: teacherToken,
      body: {
        id: hw.json.homework.id,
        score: 10,
        status: 'graded',
        teacherFeedback: 'Tốt',
      },
    });
    assert(
      gradeRes.ok,
      `PATCH /api/ktn/homeworks/grade failed (${gradeRes.status}): ${gradeRes.text}`
    );
    return { student: stu, homework: hw.json.homework, gradeRes };
  }

  async function recordStudentAttendance(token, { classCode, sessionNum, date, records }) {
    const res = await apiCall(apiContext, baseUrl, '/api/ktn/attendance', {
      method: 'POST',
      token,
      body: {
        classCode,
        sessionNum,
        date,
        records,
      },
    });
    assert(res.ok, `recordStudentAttendance(${classCode} S${sessionNum}) failed: ${res.status} ${res.text}`);
    return res.json;
  }

  return {
    nextTag,
    createTeacher,
    createClass,
    setSchedule,
    createTeacherWithClass,
    recordSessionAction,
    seedStudentInClass,
    seedAndGradeHomework,
    recordStudentAttendance,
  };
}
