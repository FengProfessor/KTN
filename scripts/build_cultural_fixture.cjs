'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ingestCode = fs.readFileSync(path.join(ROOT_DIR, 'scripts', 'ingest_cultural_classes.cjs'), 'utf8');

const tStart = ingestCode.indexOf('const TEACHERS =');
const mainStart = ingestCode.indexOf('async function main()');
const dataSnippet = ingestCode.slice(tStart, mainStart) + '\nreturn { TEACHERS, CLASSES, STUDENTS };';

const extractFn = new Function(dataSnippet);
const { TEACHERS, CLASSES, STUDENTS } = extractFn();

console.log(`Extracted: ${TEACHERS.length} teachers, ${CLASSES.length} classes, ${STUDENTS.length} students.`);

const studentsByClass = new Map();
const studentsByCode = new Map();
for (const s of STUDENTS) {
  studentsByClass.set(s.classCode, s);
  studentsByCode.set(s.code, s);
}

const teachersByCode = new Map();
for (const t of TEACHERS) {
  teachersByCode.set(t.code, t);
}

// Format classes
const formattedClasses = CLASSES.map((c) => {
  const stu = studentsByClass.get(c.id);
  const sourceSheet = c.id.startsWith('THPT-') ? 'CT THPT' : 'CT TOÁN-TV 1-1';
  return {
    id: c.id,
    name: c.name,
    subject: c.subject,
    sourceSheet,
    teacher_code: c.teacherCode,
    teacher_name: c.teacherName,
    teacher_email: c.teacherEmail,
    student_code: stu ? stu.code : c.studentCode,
    student_name: stu ? stu.name : '',
    student_email: stu ? stu.email : `${c.studentCode}@khongtunhi.com`,
    phone: stu ? stu.phone : '',
    schedule: c.scheduleDisplay,
    daysOfWeek: c.daysOfWeek,
    startTime: c.startTime,
    endTime: c.endTime,
    active: true
  };
});

// Format teachers
const formattedTeachers = TEACHERS.map((t) => {
  return {
    code: t.code,
    name: t.name,
    specialty: t.specialty,
    email: t.email,
    phone: t.phone || '',
    active: true,
    status: 'active',
    password: '12345678'
  };
});

// Format students
const formattedStudents = STUDENTS.map((s) => {
  return {
    code: s.code,
    email: s.email,
    name: s.name,
    class_code: s.classCode,
    teacher_name: s.teacherName,
    phone: s.phone || '',
    parent_name: s.parentName || '',
    active: true,
    has_live_class: true,
    cognito_user_id: `cccc0000-1111-2222-3333-0000${s.code}`,
    izteach_student_id: `6600cultural${s.code}`,
    sync_status: 'synced',
    account_status: 'active',
    initialPassword: '12345678'
  };
});

// Format schedule config alerts
const formattedAlerts = CLASSES.map((c) => {
  const cfg = {
    classCode: c.id,
    daysOfWeek: c.daysOfWeek,
    startTime: c.startTime,
    endTime: c.endTime,
    timezone: 'Asia/Ho_Chi_Minh',
    effectiveFrom: '2026-11-14',
    scheduleMode: 'weekly',
    mode: 'weekly',
    status: 'confirmed',
    customSessions: [],
    exceptions: [],
    historyNote: c.historyNote || `Initial schedule for cultural class ${c.id}`
  };
  return {
    id: `SCHED_CFG_${c.id}`,
    room_id: 'CLASS_SCHEDULE_CONFIG',
    user_email: 'admin@khongtunhi.com',
    user_name: 'Quản trị viên',
    blocked_content: JSON.stringify(cfg),
    reason: 'CLASS_SCHEDULE_CONFIG',
    resolved: true,
    created_at: '2026-11-14T02:00:00.000Z'
  };
});

const fixtureData = {
  metadata: {
    description: '16 Cultural Classes (THCS & THPT), 13 Teachers GV045-GV057, 16 Students 20260304-20260319',
    classCount: formattedClasses.length,
    teacherCount: formattedTeachers.length,
    studentCount: formattedStudents.length
  },
  classes: formattedClasses,
  teachers: formattedTeachers,
  students: formattedStudents,
  alerts: formattedAlerts
};

const targetPath = path.join(ROOT_DIR, 'tests', 'e2e', 'fixtures', 'cultural_classes_fixture.json');
fs.writeFileSync(targetPath, JSON.stringify(fixtureData, null, 2) + '\n', 'utf8');
console.log(`Successfully wrote synchronized cultural fixture to ${targetPath}`);
