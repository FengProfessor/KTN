// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ADMIN_CLASS_TRACKS,
  classifyAdminClassTrack,
  countClassesByTrack,
  filterAdminClasses,
  getClassLessonProgress,
  getClassTrackLabel,
} from '@/features/admin/components/classTrackFilter';
import type { KtnClassItem } from '@/types/ktn.types';

type MockAdminClass = KtnClassItem & { studentCount?: number };

function makeClass(overrides: Partial<MockAdminClass>): MockAdminClass {
  return {
    id: 'LO2-N01',
    name: 'LỘ 2 · Nhóm 1',
    teacher_code: 'GV016',
    teacher_email: 'gv016@khongtunhi.com',
    teacher_name: 'Cô Đào Nhẫn',
    schedule: 'Thứ 2 & Thứ 4 — 20:00–21:00',
    total_lessons: 25,
    current_lesson: 3,
    active: true,
    scheduleStatus: 'confirmed',
    officialScheduleText: 'Thứ 2 & Thứ 4 — 20:00–21:00',
    studentCount: 4,
    ...overrides,
  };
}

describe('Admin class track classification and search/filter logic', () => {
  it('classifies all 16 canonical KTN learning paths and renamed classes accurately', () => {
    const cases: Array<[string, string, ReturnType<typeof classifyAdminClassTrack>]> = [
      ['LOMINI23-N07', 'LỘ MINI · Nhóm 7', 'LO_MINI'],
      ['LO1', 'CT LỘ 1 T4-6 19H-20H', 'LO_1'],
      ['LO1-N02', 'LỘ 1 · Nhóm 2', 'LO_1'],
      ['LO2-N13', 'LỘ 2 · Nhóm 13', 'LO_2'],
      ['LO2-N04', 'LỘ 3 · Nhóm 4 (Cô Quỳnh Chi)', 'LO_3'],
      ['LO3-N06', 'LỘ 3 · Nhóm 6', 'LO_3'],
      ['LO4-N01', 'LỘ 4 · Nhóm 1', 'LO_4'],
      ['LO4-N02', 'LỘ 5 · Nhóm 2 (Cô Đinh Huyền)', 'LO_5'],
      ['LO5-N03', 'LỘ 5 · Nhóm 3', 'LO_5'],
      ['LO5-N02', 'LỘ 6 · Nhóm 2 (Cô Cao Thị Thanh Huyền)', 'LO_6'],
      ['LO6-N04', 'LỘ 6 · Nhóm 4', 'LO_6'],
      ['LO7-N03', 'LỘ 7 · Nhóm 3', 'LO_7'],
      ['LO7-N04', 'LỘ 7 · Nhóm 4', 'LO_7'],
      ['LO7-N01', 'CTKTN HSK 3_17h-18h_T4-T6_ Cô Linh', 'HSK'],
      ['LO7-N02', 'CTKTN HSK2 3.0 Cô Huyền', 'HSK'],
      ['HSKMINI-N03', 'HSK MINI · Nhóm 3', 'HSK_MINI'],
      ['HSK-4-MINI', 'HSK 4 mini - cô Thanh Ngọc', 'HSK_MINI'],
      ['HSK-N22', 'LỚP CHÍNH THỨC HSK 4 MINI', 'HSK_MINI'],
      ['HSK1', 'CT HSK 1 1-1 MINI 3.0', 'HSK_MINI'],
      ['HSK-N20', 'HSK 3 · Nhóm 20 (Cô Nguyễn Hà)', 'HSK'],
      ['HSK3-BT-01', 'Chữa BT Trên Trường - HSK 3', 'HSK'],
      ['HSK4', 'CTKTN_ HSK 4_ Cô Quỳnh', 'HSK'],
      ['CTKTN_ HSK 4', 'CTKTN_ HSK 4_ Cô Quỳnh', 'HSK'],
      ['PHONTHE-N01', 'CT TIẾNG TRUNG PHỒN THỂ', 'PHON_THE'],
      ['1BT-N01', 'CTKTN LỘ 5 - Cô Nguyễn Thị Huyền T3 18H-19H', 'ONE_PER_WEEK'],
      ['1V1-HSK1-01', 'Lớp 1-1 HSK 1 (Trần Đăng An Phú)', 'ONE_ON_ONE'],
      ['1V1-N20', 'CT HSK1 (1-1) T3-T5 20-21H30', 'ONE_ON_ONE'],
      ['CT11-TOAN5-01', 'Toán 5 1-1 T3-CN 19h-20h', 'VAN_HOA_TH_THCS'],
      ['NGUVAN06', 'Ngữ văn 6 THỨ 2-4 từ 20H-21H', 'VAN_HOA_TH_THCS'],
      ['TOAN7', 'TOÁN 7 T7-CN-T2 18H-19H', 'VAN_HOA_TH_THCS'],
      ['TH-TOAN5-01', 'CT TOÁN LỚP 5', 'VAN_HOA_TH_THCS'],
      ['THPT-ANH11-01', 'Lớp 1-1 Tiếng Anh 11', 'VAN_HOA_THPT'],
      ['TEST', 'TEST15/11', 'OTHER'],
    ];

    for (const [id, name, expected] of cases) {
      expect(classifyAdminClassTrack({ id, name })).toBe(expected);
    }

    expect(ADMIN_CLASS_TRACKS.map((t) => t.id)).toHaveLength(17);
  });

  const sampleClasses: MockAdminClass[] = [
    makeClass({
      id: 'LOMINI23-N07',
      name: 'LỘ MINI · Nhóm 7',
      teacher_code: 'GV068',
      teacher_email: 'gv068@khongtunhi.com',
      teacher_name: 'Cô Nguyễn Khánh Ngọc',
      officialScheduleText: 'Thứ 3 & Thứ 5 — 19:00–20:00',
      studentCount: 1,
    }),
    makeClass({
      id: 'LO2-N04',
      name: 'LỘ 3 · Nhóm 4 (Cô Quỳnh Chi)',
      teacher_code: 'GV004',
      teacher_email: 'gv004@khongtunhi.com',
      teacher_name: 'Cô Quỳnh Chi',
      officialScheduleText: 'Thứ 3 & Thứ 5 — 19:00–20:00',
      studentCount: 5,
    }),
    makeClass({
      id: 'LO4-N02',
      name: 'LỘ 5 · Nhóm 2 (Cô Đinh Huyền)',
      teacher_code: 'GV007',
      teacher_email: 'gv007@khongtunhi.com',
      teacher_name: 'Cô Đinh Huyền',
      officialScheduleText: 'Thứ 3 & Thứ 5 — 20:00–21:00',
      studentCount: 6,
    }),
    makeClass({
      id: 'HSK-N24',
      name: 'CTKTN HSK1 T7 18H-19H30 CÔ VÂN ANH',
      teacher_code: 'GV067',
      teacher_email: 'gv067@khongtunhi.com',
      teacher_name: 'Cô Nguyễn Thị Vân Anh',
      scheduleStatus: 'confirmed',
      officialScheduleText: 'Thứ 7 — 18:00–19:30',
      studentCount: 0,
    }),
    makeClass({
      id: 'HSK-N08',
      name: 'HSK · Nhóm 8',
      teacher_code: '',
      teacher_email: '',
      teacher_name: 'Chưa phân công giáo viên',
      scheduleStatus: 'unconfirmed',
      officialScheduleText: '',
      legacyScheduleText: 'Thứ 2 & Thứ 6 20h',
      studentCount: 2,
    }),
    makeClass({
      id: 'NGUVAN06',
      name: 'Ngữ văn 6 THỨ 2-4 từ 20H-21H',
      teacher_code: 'VH01',
      teacher_email: 'co.ngu.van@example.com',
      teacher_name: 'Cô Hải Yến',
      officialScheduleText: 'Thứ 2 & Thứ 4 — 20:00–21:00',
      studentCount: 2,
    }),
  ];

  const getCount = (cls: MockAdminClass) => cls.studentCount ?? 0;

  it('supports accent-insensitive multi-token manual search across code, name, teacher, and schedule', () => {
    const byTeacher = filterAdminClasses(sampleClasses, {
      query: 'dinh huyen 20:00',
      trackFilter: 'ALL',
      statusFilter: 'ALL',
      getStudentCount: getCount,
    });
    expect(byTeacher.map((c) => c.id)).toEqual(['LO4-N02']);

    const bySubjectNoAccent = filterAdminClasses(sampleClasses, {
      query: 'ngu van hai yen',
      trackFilter: 'ALL',
      statusFilter: 'ALL',
      getStudentCount: getCount,
    });
    expect(bySubjectNoAccent.map((c) => c.id)).toEqual(['NGUVAN06']);

    const byTeacherCode = filterAdminClasses(sampleClasses, {
      query: 'GV068',
      trackFilter: 'ALL',
      statusFilter: 'ALL',
      getStudentCount: getCount,
    });
    expect(byTeacherCode.map((c) => c.id)).toEqual(['LOMINI23-N07']);
  });

  it('combines track pill filter, manual search, and status filter in parallel (AND)', () => {
    const hskEmpty = filterAdminClasses(sampleClasses, {
      query: '',
      trackFilter: 'HSK',
      statusFilter: 'EMPTY',
      getStudentCount: getCount,
    });
    expect(hskEmpty.map((c) => c.id)).toEqual(['HSK-N24']);

    const hskNoTeacherWithScheduleText = filterAdminClasses(sampleClasses, {
      query: 'thu 2',
      trackFilter: 'HSK',
      statusFilter: 'NO_TEACHER',
      getStudentCount: getCount,
    });
    expect(hskNoTeacherWithScheduleText.map((c) => c.id)).toEqual(['HSK-N08']);

    const lo5ByUpgradedPill = filterAdminClasses(sampleClasses, {
      query: 'huyen',
      trackFilter: 'LO_5',
      statusFilter: 'CONFIRMED',
      getStudentCount: getCount,
    });
    expect(lo5ByUpgradedPill.map((c) => c.id)).toEqual(['LO4-N02']);

    const unconfirmedAll = filterAdminClasses(sampleClasses, {
      query: '',
      trackFilter: 'ALL',
      statusFilter: 'UNCONFIRMED',
      getStudentCount: getCount,
    });
    expect(unconfirmedAll.map((c) => c.id)).toEqual(['HSK-N08']);
  });

  it('dynamically updates matchingCounts per track when search/status change while preserving baseCounts', () => {
    const { baseCounts, matchingCounts } = countClassesByTrack(sampleClasses, {
      query: 'van anh',
      statusFilter: 'EMPTY',
      getStudentCount: getCount,
    });

    expect(baseCounts.ALL).toBe(6);
    expect(baseCounts.HSK).toBe(2);
    expect(baseCounts.LO_3).toBe(1);
    expect(baseCounts.LO_5).toBe(1);

    expect(matchingCounts.ALL).toBe(1);
    expect(matchingCounts.HSK).toBe(1);
    expect(matchingCounts.LO_MINI).toBe(0);
    expect(matchingCounts.VAN_HOA_TH_THCS).toBe(0);
  });

  it('returns localized labels in Vietnamese and English', () => {
    expect(getClassTrackLabel('LO_MINI', 'vi')).toBe('Lộ Mini');
    expect(getClassTrackLabel('LO_MINI', 'en')).toBe('Mini Track');
    expect(getClassTrackLabel('ONE_ON_ONE', 'vi')).toBe('Kèm 1-1');
    expect(getClassTrackLabel('VAN_HOA_TH_THCS', 'en')).toBe('K-9 Subjects');
  });

  it('accurately computes >=80% near-completion and >=100% completed lesson boundaries', () => {
    expect(getClassLessonProgress(makeClass({ current_lesson: 19, total_lessons: 25 }))).toMatchObject({
      current: 19,
      total: 25,
      percent: 76,
      remainingLessons: 6,
      isNearCompletion: false,
      isCompletedLessons: false,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 20, total_lessons: 25 }))).toMatchObject({
      current: 20,
      total: 25,
      percent: 80,
      remainingLessons: 5,
      isNearCompletion: true,
      isCompletedLessons: false,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 23, total_lessons: 25 }))).toMatchObject({
      current: 23,
      total: 25,
      percent: 92,
      remainingLessons: 2,
      isNearCompletion: true,
      isCompletedLessons: false,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 25, total_lessons: 25 }))).toMatchObject({
      current: 25,
      total: 25,
      percent: 100,
      remainingLessons: 0,
      isNearCompletion: true,
      isCompletedLessons: true,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 26, total_lessons: 25 }))).toMatchObject({
      current: 26,
      total: 25,
      percent: 104,
      remainingLessons: 0,
      isNearCompletion: true,
      isCompletedLessons: true,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 6, total_lessons: 8 }))).toMatchObject({
      percent: 75,
      isNearCompletion: false,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 7, total_lessons: 8 }))).toMatchObject({
      percent: 88,
      isNearCompletion: true,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 0, total_lessons: 0 }))).toMatchObject({
      total: null,
      percent: null,
      isNearCompletion: false,
      isCompletedLessons: false,
    });
    expect(getClassLessonProgress(makeClass({ current_lesson: 10, total_lessons: null }))).toMatchObject({
      total: null,
      percent: null,
      isNearCompletion: false,
      isCompletedLessons: false,
    });

    const progressClasses = [
      makeClass({ id: 'C-19', current_lesson: 19, total_lessons: 25 }),
      makeClass({ id: 'C-20', current_lesson: 20, total_lessons: 25 }),
      makeClass({ id: 'C-23', current_lesson: 23, total_lessons: 25 }),
      makeClass({ id: 'C-26', current_lesson: 26, total_lessons: 25 }),
      makeClass({ id: 'C-NULL', current_lesson: 12, total_lessons: null }),
    ];

    const near80 = filterAdminClasses(progressClasses, {
      query: '',
      trackFilter: 'ALL',
      statusFilter: 'NEAR_COMPLETION_80',
      getStudentCount: () => 2,
    });
    expect(near80.map((c) => c.id)).toEqual(['C-20', 'C-23', 'C-26']);

    const completed = filterAdminClasses(progressClasses, {
      query: '',
      trackFilter: 'ALL',
      statusFilter: 'COMPLETED_LESSONS',
      getStudentCount: () => 2,
    });
    expect(completed.map((c) => c.id)).toEqual(['C-26']);
  });
});
