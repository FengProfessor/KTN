import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { StudentHome } from '@/features/dashboard/components/StudentHome';
import { StudentScheduleCalendar } from '@/features/dashboard/components/StudentScheduleCalendar';
import { ClassroomsPage } from '@/features/classrooms/components/ClassroomsPage';
import {
  buildClassColorMap,
  computeWeekCalendarBlocks,
  getClassColorTheme,
  getVnWeekDays,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import {
  buildSmartPriorityHomeworks,
  filterStudentEnrolledClasses,
  formatCompactHomeworkLabel,
  layoutOverlappingDayBlocks,
  pickNextUpcomingClass,
  resolveStudentEnrolledClassCodes,
  resolveStudentFlowState,
  resolveStudentOnlineCourses,
  summarizeSessionHomeworkStatus,
} from '@/features/dashboard/utils/studentFlowUtils';
import { resolveHeaderTitle } from '@/app/navigation/roleRoutes';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_COURSES } from '@/lib/demoData';
import type { KtnClassItem, KtnClassSession, KtnHomework } from '@/types/ktn.types';

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="test-location">{`${loc.pathname}${loc.search}`}</div>;
}

function renderWithQuery(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={initialEntries}>
          {ui}
          <LocationEcho />
        </MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

// Fixed reference timestamp: Monday 2026-11-23 10:00 VN (+07:00)
const FIXED_NOW_MS = Date.parse('2026-11-23T10:00:00+07:00');

const CONFIRMED_CLASS_A: KtnClassItem = {
  id: 'YCT2-04',
  name: 'Lớp YCT 2 — Ca tối T3 & T6',
  teacher_code: 'GV-01',
  teacher_name: 'Cô Lâm Mỹ Linh',
  teacher_email: 'linh.lam@khongtunhi.com',
  schedule: 'Thứ 3 & Thứ 6 — 19:30–20:30',
  officialScheduleText: 'Thứ 3 & Thứ 6 — 19:30–20:30',
  scheduleStatus: 'confirmed',
  total_lessons: 24,
  current_lesson: 18,
  active: true,
  nextSession: {
    classCode: 'YCT2-04',
    sessionDate: '2026-11-24',
    dayOfWeek: 2,
    dayLabel: 'Thứ 3',
    startTime: '19:30',
    endTime: '20:30',
    startEpochMs: Date.parse('2026-11-24T19:30:00+07:00'),
    endEpochMs: Date.parse('2026-11-24T20:30:00+07:00'),
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'scheduled',
    meetingUrl: 'https://voovmeeting.com/j/998877',
  },
  scheduleConfig: {
    classCode: 'YCT2-04',
    daysOfWeek: [2, 5],
    startTime: '19:30',
    endTime: '20:30',
    timezone: 'Asia/Ho_Chi_Minh',
    effectiveFrom: '2026-01-01',
    effectiveUntil: null,
    mode: 'weekly',
    scheduleMode: 'weekly',
    scheduleSlots: [
      { dayOfWeek: 2, startTime: '19:30', endTime: '20:30' },
      { dayOfWeek: 5, startTime: '19:30', endTime: '20:30' },
    ],
    customSessions: [],
    exceptions: [
      {
        date: '2026-11-27',
        type: 'postponed',
        status: 'postponed',
        note: 'Cô bận họp chuyên môn',
        makeupDate: '2026-11-28',
        makeupTime: '09:00',
      },
    ],
    meetingUrl: 'https://voovmeeting.com/j/998877',
    status: 'confirmed',
  },
};

const CONFIRMED_CLASS_B: KtnClassItem = {
  id: 'VH-TOAN3',
  name: 'Lớp Toán Tư Duy 3',
  teacher_code: 'GV-02',
  teacher_name: 'Thầy Minh Quân',
  teacher_email: 'quan.minh@khongtunhi.com',
  schedule: 'Thứ 4 — 18:00–19:00',
  officialScheduleText: 'Thứ 4 — 18:00–19:00',
  scheduleStatus: 'confirmed',
  total_lessons: 20,
  current_lesson: 5,
  active: true,
  nextSession: {
    classCode: 'VH-TOAN3',
    sessionDate: '2026-11-25',
    dayOfWeek: 3,
    dayLabel: 'Thứ 4',
    startTime: '18:00',
    endTime: '19:00',
    startEpochMs: Date.parse('2026-11-25T18:00:00+07:00'),
    endEpochMs: Date.parse('2026-11-25T19:00:00+07:00'),
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'scheduled',
    meetingUrl: 'https://zalo.me/g/should-be-blocked',
  },
  scheduleConfig: {
    classCode: 'VH-TOAN3',
    daysOfWeek: [3],
    startTime: '18:00',
    endTime: '19:00',
    timezone: 'Asia/Ho_Chi_Minh',
    effectiveFrom: '2026-01-01',
    effectiveUntil: null,
    mode: 'weekly',
    scheduleMode: 'weekly',
    customSessions: [],
    exceptions: [],
    meetingUrl: 'https://zalo.me/g/should-be-blocked',
    status: 'confirmed',
  },
};

const UNSCHEDULED_CLASS: KtnClassItem = {
  id: 'NEW-01',
  name: 'Lớp Mới Mở',
  teacher_code: 'GV-03',
  teacher_name: 'Chưa phân công giáo viên',
  schedule: 'Chưa có lịch học chính thức',
  officialScheduleText: 'Chưa có lịch học chính thức',
  scheduleStatus: 'unconfirmed',
  total_lessons: 20,
  current_lesson: 0,
  active: true,
};

describe('Student Flows & Weekly Schedule Calendar Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false, completedLessons: {} });
  });

  // =========================================================================
  // 1. Pure Utility Unit Tests
  // =========================================================================
  describe('studentFlowUtils pure logic', () => {
    it('classifies all 4 canonical StudentCase states & calendar visibility accurately', () => {
      expect(
        resolveStudentFlowState({
          enrolledClassCodes: ['YCT2-04'],
          entitledCourses: [{ id: 'c1' }],
        })
      ).toMatchObject({
        studentCase: 'both',
        hasLiveClass: true,
        hasOnlineCourses: true,
        shouldShowScheduleCalendar: true,
      });

      expect(
        resolveStudentFlowState({
          enrolledClassCodes: ['YCT2-04'],
          entitledCourses: [],
        })
      ).toMatchObject({
        studentCase: 'sll_only',
        hasLiveClass: true,
        hasOnlineCourses: false,
        shouldShowScheduleCalendar: true,
      });

      expect(
        resolveStudentFlowState({
          enrolledClassCodes: [],
          entitledCourses: [{ id: 'c1' }],
        })
      ).toMatchObject({
        studentCase: 'online_only',
        hasLiveClass: false,
        hasOnlineCourses: true,
        shouldShowScheduleCalendar: false,
      });

      expect(
        resolveStudentFlowState({
          enrolledClassCodes: [],
          entitledCourses: [],
        })
      ).toMatchObject({
        studentCase: 'unassigned',
        hasLiveClass: false,
        hasOnlineCourses: false,
        shouldShowScheduleCalendar: false,
      });
    });

    it('resolves multi-class enrolledClasses, respects live removal in studentMe, and respects demo personas', () => {
      // Multi-class from studentMe
      expect(
        resolveStudentEnrolledClassCodes(
          { role: 'student', classCode: 'YCT2-04', hasLiveClass: true },
          { email: 'hs@ktn.vn', class_code: 'YCT2-04', enrolledClasses: ['YCT2-04', 'vh-toan3', 'YCT2-04'] },
          false
        )
      ).toEqual(['YCT2-04', 'VH-TOAN3']);

      // Live removal: studentMe explicitly returns null / [] -> immediately drops stale user.classCode
      expect(
        resolveStudentEnrolledClassCodes(
          { role: 'student', classCode: 'YCT2-04', hasLiveClass: true },
          { email: 'hs@ktn.vn', class_code: null, enrolledClasses: [] },
          false
        )
      ).toEqual([]);

      // Demo personas: student_online & student_unassigned MUST return [] (never fake YCT2-04!)
      expect(resolveStudentEnrolledClassCodes(DEMO_USERS.student_both, null, true)).toEqual(['YCT2-04']);
      expect(resolveStudentEnrolledClassCodes(DEMO_USERS.student_online, null, true)).toEqual([]);
      expect(resolveStudentEnrolledClassCodes(DEMO_USERS.student_unassigned, null, true)).toEqual([]);
    });

    it('filters enrolled classes, picks earliest upcoming class, and computes side-by-side overlap lanes', () => {
      const filtered = filterStudentEnrolledClasses(
        [CONFIRMED_CLASS_B, CONFIRMED_CLASS_A, UNSCHEDULED_CLASS],
        ['VH-TOAN3', 'YCT2-04']
      );
      expect(filtered.map((c) => c.id)).toEqual(['VH-TOAN3', 'YCT2-04']);

      // Earliest upcoming is YCT2-04 (2026-11-24) before VH-TOAN3 (2026-11-25)
      expect(pickNextUpcomingClass(filtered)?.id).toBe('YCT2-04');

      // Overlapping blocks get separate lanes (colCount = 2)
      const lanes = layoutOverlappingDayBlocks([
        {
          id: 'b1',
          classCode: 'A',
          className: 'A',
          classItem: CONFIRMED_CLASS_A,
          dateStr: '2026-11-24',
          dayOfWeek: 2,
          startTime: '19:00',
          endTime: '20:00',
          startMinutes: 1140,
          endMinutes: 1200,
          sessionNum: 1,
          status: 'scheduled',
        },
        {
          id: 'b2',
          classCode: 'B',
          className: 'B',
          classItem: CONFIRMED_CLASS_B,
          dateStr: '2026-11-24',
          dayOfWeek: 2,
          startTime: '19:30',
          endTime: '20:30',
          startMinutes: 1170,
          endMinutes: 1230,
          sessionNum: 2,
          status: 'scheduled',
        },
      ]);
      expect(lanes).toHaveLength(2);
      expect(lanes[0].colCount).toBe(2);
      expect(lanes[1].colCount).toBe(2);
      expect(lanes[0].colIndex).not.toBe(lanes[1].colIndex);
    });

    it('summarizes session homework excluding teacher draft exercises', () => {
      const sessions: Record<string, KtnClassSession[]> = {
        'YCT2-04': [
          {
            id: 's18',
            classCode: 'YCT2-04',
            session_num: 18,
            sessionNum: 18,
            session_title: 'Buổi 18',
            title: 'Buổi 18',
            exercises: [
              { id: 'e1', num: 1, title: 'Đọc hội thoại', prompt: '', type: 'audio', status: 'published' },
              { id: 'e2', num: 2, title: 'Viết chữ Hán', prompt: '', type: 'photo', status: 'published' },
              { id: 'e3', num: 3, title: 'Bài nháp ẩn', prompt: '', type: 'audio', status: 'draft' },
            ],
          },
        ],
      };
      const hws: KtnHomework[] = [
        {
          id: 'hw1',
          student_email: 'hs@ktn.vn',
          student_name: 'HS',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 1801,
          lesson_title: 'B18 E1',
          file_url: '',
          file_type: 'audio',
          attachments: [],
          student_note: '',
          status: 'graded',
          score: 9.5,
          teacher_feedback: 'Tốt',
          submitted_at: '2026-11-23T08:00:00Z',
        },
      ];
      expect(summarizeSessionHomeworkStatus('YCT2-04', 18, sessions, hws)).toEqual({
        totalExercises: 2,
        unsubmittedCount: 1,
        revisionCount: 0,
        gradedCount: 1,
        pendingCount: 0,
      });
    });

    it('resolves header title cleanly across multi-class, single-class, online_only, and unassigned students', () => {
      expect(
        resolveHeaderTitle('/', 'student', {
          ...DEMO_USERS.student_both,
          classCode: 'YCT2-04',
          enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
        }, 'vi').subtitle
      ).toContain('+1 lớp');
      expect(
        resolveHeaderTitle('/', 'student', DEMO_USERS.student_online, 'vi').subtitle
      ).toBe('Khóa học video');
      expect(
        resolveHeaderTitle('/', 'student', DEMO_USERS.student_unassigned, 'vi').subtitle
      ).toBeUndefined();
    });
  });

  // =========================================================================
  // 2. StudentHome UI Flows across all 4 Student Cases
  // =========================================================================
  describe('StudentHome renders tailored UI for each of the 4 student cases', () => {
    it('Case 1 (unassigned / học sinh trống): hides calendar & class/course cards, shows honest onboarding card + free utilities, skips redundant API calls', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_unassigned });
      const getClassesSpy = vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([]);
      const getCoursesSpy = vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
      const getHomeworksSpy = vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-VIP',
        email: DEMO_USERS.student_unassigned.email,
        name: DEMO_USERS.student_unassigned.name,
        class_code: null,
        enrolledClasses: [],
        has_live_class: false,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'unassigned',
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      expect(await screen.findByTestId('student-unassigned-home-card')).toBeInTheDocument();
      expect(screen.getByTestId('student-dashboard-page')).toHaveAttribute('data-student-case', 'unassigned');
      expect(screen.queryByTestId('student-next-class-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-schedule-calendar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-continue-learning-card')).not.toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-flashcard')).toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-games')).toBeInTheDocument();

      // Optimized: unassigned student does not waste bandwidth fetching classes/courses/homeworks
      expect(getClassesSpy).not.toHaveBeenCalled();
      expect(getCoursesSpy).not.toHaveBeenCalled();
      expect(getHomeworksSpy).not.toHaveBeenCalled();

      // Clicking "Khám phá khóa học" navigates to /learning
      fireEvent.click(screen.getByTestId('student-unassigned-browse-courses-btn'));
      expect(screen.getByTestId('test-location')).toHaveTextContent('/learning');
    });

    it('Case 2 (online_only / học sinh chỉ khóa học): hides calendar & next-class card, shows primary video course + secondary courses strip', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_online });
      const getClassesSpy = vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
      vi.spyOn(ktnApi, 'getCourseUnits').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-ONLINE',
        email: DEMO_USERS.student_online.email,
        name: DEMO_USERS.student_online.name,
        class_code: null,
        enrolledClasses: [],
        has_live_class: false,
        has_online_courses: true,
        online_courses: DEMO_USERS.student_online.onlineCourses,
        studentCase: 'online_only',
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      expect(await screen.findByTestId('student-continue-learning-card')).toBeInTheDocument();
      expect(screen.getByTestId('student-dashboard-page')).toHaveAttribute('data-student-case', 'online_only');
      expect(screen.queryByTestId('student-next-class-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-schedule-calendar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-unassigned-home-card')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-other-courses-strip')).toBeInTheDocument();
      expect(screen.getByTestId('student-quick-course-65e7704a9ea90c00080d5195')).toBeInTheDocument();
      expect(getClassesSpy).not.toHaveBeenCalled();
    });

    it('Case 3 (sll_only / học sinh được add vào lớp, không khóa video): renders Next Class + Weekly Calendar, hides video course card & skips catalog fetch', async () => {
      useAuthStore.setState({
        user: {
          id: 'stu-sll',
          email: 'sll@khongtunhi.com',
          name: 'Bé Minh An',
          role: 'student',
          roles: ['student'],
          classCode: 'YCT2-04',
          enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
          hasLiveClass: true,
          hasOnlineCourses: false,
          onlineCourses: [],
          studentCase: 'sll_only',
        },
      });
      const getCoursesSpy = vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-SLL',
        email: 'sll@khongtunhi.com',
        name: 'Bé Minh An',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      expect(await screen.findByTestId('student-schedule-calendar')).toBeInTheDocument();
      expect(screen.getByTestId('student-dashboard-page')).toHaveAttribute('data-student-case', 'sll_only');
      expect(screen.queryByTestId('student-next-class-card')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-today-status-banner')).toBeInTheDocument();
      expect(screen.getByTestId('student-enrolled-classes-strip')).toHaveTextContent('VH-TOAN3');
      expect(screen.getByTestId('student-calendar-class-count')).toHaveTextContent('2 lớp');
      expect(screen.queryByTestId('student-continue-learning-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-unassigned-home-card')).not.toBeInTheDocument();
      expect(getCoursesSpy).not.toHaveBeenCalled();
    });

    it('Case 4 (both): elevates unified Weekly Schedule Hero, drops redundant Next Class & Continue Learning cards, and keeps compact 4-icon Practice Dock', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_both });
      const getCoursesSpy = vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
      vi.spyOn(ktnApi, 'getCourseUnits').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([CONFIRMED_CLASS_A]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-BOTH',
        email: DEMO_USERS.student_both.email,
        name: DEMO_USERS.student_both.name,
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
        has_live_class: true,
        has_online_courses: true,
        online_courses: DEMO_USERS.student_both.onlineCourses,
        studentCase: 'both',
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      expect(await screen.findByTestId('student-schedule-calendar')).toBeInTheDocument();
      expect(screen.getByTestId('student-dashboard-page')).toHaveAttribute('data-student-case', 'both');
      expect(screen.getByTestId('student-today-status-banner')).toBeInTheDocument();
      // Redundant cards removed when student already has live schedule + bottom nav "Học" tab
      expect(screen.queryByTestId('student-next-class-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-continue-learning-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('student-other-courses-strip')).not.toBeInTheDocument();
      expect(getCoursesSpy).not.toHaveBeenCalled();

      // Compact 4-icon Practice Dock rendered cleanly
      expect(screen.getByTestId('chinese-discovery-section')).toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-flashcard')).toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-radicals')).toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-games')).toBeInTheDocument();
      expect(screen.getByTestId('discovery-card-short-video')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // 3. StudentScheduleCalendar Read-Only Popover, Exceptions & Safety Guards
  // =========================================================================
  describe('StudentScheduleCalendar interactions & safety guards', () => {
    it('shows read-only popover (NO teacher edit buttons), sanitizes meetingUrl (allows voovmeeting, strips zalo.me), and displays postponed + makeup details', () => {
      renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]}
          sessionsByClass={{
            'YCT2-04': [
              {
                id: 's18',
                classCode: 'YCT2-04',
                session_num: 18,
                sessionNum: 18,
                session_title: 'Buổi 18',
                title: 'Buổi 18',
                exercises: [
                  { id: 'e1', num: 1, title: 'Thu âm', prompt: '', type: 'audio', status: 'published' },
                ],
              },
            ],
          }}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      // Tuesday 2026-11-24 block for YCT2-04 (scheduled, valid voovmeeting URL)
      const tueBlock = screen.getByTestId('student-calendar-block-YCT2-04-2026-11-24');
      fireEvent.click(tueBlock);

      const popover = screen.getByTestId('student-calendar-popover');
      expect(popover).toHaveTextContent('YCT2-04');
      expect(popover).toHaveTextContent('Cô Lâm Mỹ Linh');
      expect(popover).toHaveTextContent('Buổi 18');
      expect(screen.getByTestId('student-calendar-popover-hw')).toHaveTextContent('1 bài tập');
      expect(screen.getByTestId('student-calendar-join-meeting-btn')).toHaveAttribute(
        'href',
        'https://voovmeeting.com/j/998877'
      );
      // Strictly read-only: NO teacher controls exist in DOM
      expect(screen.queryByTestId('calendar-action-taught-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('calendar-action-postpone-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('calendar-anchor-session-input')).not.toBeInTheDocument();

      // Wednesday 2026-11-25 block for VH-TOAN3 has dirty zalo.me meetingUrl -> join button MUST be hidden
      const wedBlock = screen.getByTestId('student-calendar-block-VH-TOAN3-2026-11-25');
      fireEvent.click(wedBlock);
      expect(screen.getByTestId('student-calendar-popover')).toHaveTextContent('VH-TOAN3');
      expect(screen.queryByTestId('student-calendar-join-meeting-btn')).not.toBeInTheDocument();

      // Friday 2026-11-27 is postponed with reason + makeup date -> join button hidden, reason & makeup visible
      const friBlock = screen.getByTestId('student-calendar-block-YCT2-04-2026-11-27');
      fireEvent.click(friBlock);
      const friPopover = screen.getByTestId('student-calendar-popover');
      expect(friPopover).toHaveTextContent('Cô bận họp chuyên môn');
      expect(friPopover).toHaveTextContent('28/11');
      expect(screen.queryByTestId('student-calendar-join-meeting-btn')).not.toBeInTheDocument();

      // Saturday 2026-11-28 has makeup block for 2026-11-27
      const satBlock = screen.getByTestId('student-calendar-block-YCT2-04-2026-11-28');
      fireEvent.click(satBlock);
      expect(screen.getByTestId('student-calendar-popover')).toHaveTextContent('Học bù');

      // Clicking "Xem buổi học" navigates to classrooms with class & session deep link
      fireEvent.click(screen.getByTestId('student-calendar-view-class-btn'));
      expect(screen.getByTestId('test-location')).toHaveTextContent('/classrooms?class=YCT2-04');
    });

    it('deduplicates single-class desktop popover (no repeated className, ISO date, or teacher) while surfacing topic, recording, and homework CTA', () => {
      renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A]}
          sessionsByClass={{
            'YCT2-04': [
              {
                id: 's18-custom',
                classCode: 'YCT2-04',
                session_num: 18,
                sessionNum: 18,
                session_date: '2026-11-24',
                session_title: 'Ôn tập hội thoại chủ đề Gia đình',
                title: 'Ôn tập hội thoại chủ đề Gia đình',
                summary: 'Luyện đọc thanh điệu 3-3 và viết bộ chữ Nhân.',
                recordingUrl: 'https://drive.google.com/file/d/abc123/view',
                exercises: [
                  { id: 'e1', num: 1, title: 'Thu âm', prompt: '', type: 'audio', status: 'published' },
                ],
              },
              {
                id: 's19-empty-hw',
                classCode: 'YCT2-04',
                session_num: 19,
                sessionNum: 19,
                session_date: '2026-11-28',
                session_title: 'Buổi 19',
                title: 'Buổi 19',
                exercises: [],
              },
            ],
          }}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      // Single-class desktop popover on Tuesday (session 18 with topic, recording, and 1 unsubmitted exercise)
      fireEvent.click(screen.getByTestId('student-calendar-block-YCT2-04-2026-11-24'));
      const pop = screen.getByTestId('student-calendar-popover');
      expect(pop).toHaveTextContent('Buổi 18');
      expect(pop).toHaveTextContent('Sắp học');
      // Must NOT repeat className, raw ISO date, or teacher name on single-class desktop
      expect(pop).not.toHaveTextContent('Lớp YCT 2 — Ca tối T3 & T6');
      expect(pop).not.toHaveTextContent('2026-11-24');
      expect(pop).not.toHaveTextContent('Cô Lâm Mỹ Linh');
      // Surfaces high-value session-only details instead
      expect(screen.getByTestId('student-calendar-popover-topic')).toHaveTextContent(
        'Ôn tập hội thoại chủ đề Gia đình'
      );
      expect(pop).toHaveTextContent('Luyện đọc thanh điệu 3-3 và viết bộ chữ Nhân.');
      expect(screen.getByTestId('student-calendar-popover-hw')).toHaveTextContent(
        '1 bài tập · 1 cần làm'
      );
      expect(screen.getByTestId('student-calendar-view-class-btn')).toHaveTextContent('Nộp BTVN');
      expect(screen.getByTestId('student-calendar-recording-btn')).toHaveAttribute(
        'href',
        'https://drive.google.com/file/d/abc123/view'
      );

      // Session 19 has default title "Buổi 19" and 0 exercises -> no topic duplication, explicit "Chưa có BTVN buổi này"
      fireEvent.click(screen.getByTestId('student-calendar-block-YCT2-04-2026-11-28'));
      expect(screen.queryByTestId('student-calendar-popover-topic')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-calendar-popover-hw')).toHaveTextContent(
        'Chưa có BTVN buổi này'
      );
      expect(screen.getByTestId('student-calendar-view-class-btn')).toHaveTextContent('Xem buổi học');
    });

    it('renders taught DB session status, closes popover on week switch and Escape key', () => {
      renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A]}
          sessionsByClass={{
            'YCT2-04': [
              {
                id: 's18-taught',
                classCode: 'YCT2-04',
                session_num: 18,
                sessionNum: 18,
                session_date: '2026-11-24',
                status: 'taught',
                session_title: 'Buổi 18',
                title: 'Buổi 18',
                exercises: [],
              },
            ],
          }}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      const tueBlock = screen.getByTestId('student-calendar-block-YCT2-04-2026-11-24');
      fireEvent.click(tueBlock);
      expect(screen.getByTestId('student-calendar-popover')).toHaveTextContent('Đã học');

      // Pressing Escape closes popover
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('student-calendar-popover')).not.toBeInTheDocument();

      // Re-open then click Next Week -> closes popover and advances week range
      fireEvent.click(tueBlock);
      expect(screen.getByTestId('student-calendar-popover')).toBeInTheDocument();
      const initialRange = screen.getByTestId('student-calendar-week-range').textContent;
      fireEvent.click(screen.getByTestId('student-calendar-next-week-btn'));
      expect(screen.queryByTestId('student-calendar-popover')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-calendar-week-range').textContent).not.toBe(initialRange);
    });

    it('renders compact unscheduled notice instead of an empty 7-day grid when enrolled class has unconfirmed schedule', () => {
      renderWithQuery(
        <StudentScheduleCalendar
          classes={[UNSCHEDULED_CLASS]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );
      expect(screen.getByTestId('student-calendar-unscheduled-notice')).toBeInTheDocument();
      expect(screen.queryByTestId('student-calendar-week-grid')).not.toBeInTheDocument();
    });

    it('renders nothing at all when classes array is empty', () => {
      const { container } = renderWithQuery(
        <StudentScheduleCalendar classes={[]} sessionsByClass={{}} homeworks={[]} nowMs={FIXED_NOW_MS} />
      );
      expect(container.querySelector('[data-testid="student-schedule-calendar"]')).toBeNull();
      expect(container.querySelector('[data-testid="student-calendar-unscheduled-notice"]')).toBeNull();
    });
  });

  // =========================================================================
  // 4. ClassroomsPage Multi-Class Switching & Strict RBAC
  // =========================================================================
  describe('ClassroomsPage multi-class support & RBAC', () => {
    it('allows switching between student own enrolled classes and strictly blocks foreign classes', async () => {
      useAuthStore.setState({
        user: {
          id: 'stu-multi',
          email: 'multi@khongtunhi.com',
          name: 'Bé Đa Lớp',
          role: 'student',
          roles: ['student'],
          classCode: 'YCT2-04',
          enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
          hasLiveClass: true,
          hasOnlineCourses: false,
          onlineCourses: [],
        },
      });
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({
        ok: true,
        classCode: 'VH-TOAN3',
        sessionNum: null,
        records: [],
        summary: { total: 1, present: 1, late: 0, absentExcused: 0, absentUnexcused: 0 },
      } as never);

      // Opening own 2nd class via URL is ALLOWED (no cross-class alert!)
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-MULTI',
        email: 'multi@khongtunhi.com',
        name: 'Bé Đa Lớp',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
      });
      const { unmount } = renderWithQuery(<ClassroomsPage />, ['/classrooms?class=VH-TOAN3']);
      expect(await screen.findByText('Lớp Toán Tư Duy 3')).toBeInTheDocument();
      expect(screen.queryByTestId('student-cross-class-blocked-alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-classroom-switcher')).toBeInTheDocument();
      unmount();

      // Opening foreign class HSK9-SECRET is strictly BLOCKED
      renderWithQuery(<ClassroomsPage />, ['/classrooms?class=HSK9-SECRET']);
      expect(await screen.findByTestId('student-cross-class-blocked-alert')).toBeInTheDocument();
    });

    it('supports cold direct deep-link to newly-added 2nd class via live /students/me without false cross-class block', async () => {
      // Stale session only knows YCT2-04, while live /students/me already includes VH-TOAN3
      useAuthStore.setState({
        user: {
          id: 'stu-cold',
          email: 'cold@khongtunhi.com',
          name: 'Bé Vừa Thêm Lớp',
          role: 'student',
          roles: ['student'],
          classCode: 'YCT2-04',
          enrolledClasses: ['YCT2-04'],
          hasLiveClass: true,
          hasOnlineCourses: false,
          onlineCourses: [],
        },
      });
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-COLD',
        email: 'cold@khongtunhi.com',
        name: 'Bé Vừa Thêm Lớp',
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04', 'VH-TOAN3'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
      });
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({
        ok: true,
        classCode: 'VH-TOAN3',
        sessionNum: null,
        records: [],
        summary: { total: 1, present: 1, late: 0, absentExcused: 0, absentUnexcused: 0 },
      } as never);

      renderWithQuery(<ClassroomsPage />, ['/classrooms?class=VH-TOAN3']);
      expect(await screen.findByText('Lớp Toán Tư Duy 3')).toBeInTheDocument();
      expect(screen.queryByTestId('student-cross-class-blocked-alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-classroom-switcher')).toBeInTheDocument();
    });

    it('shows online_only students a direct shortcut to My Video Courses on ClassroomsPage empty state and skips redundant class/homework fetches', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_online });
      const getClassesSpy = vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([]);
      const getHomeworksSpy = vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-ONLINE',
        email: DEMO_USERS.student_online.email,
        name: DEMO_USERS.student_online.name,
        class_code: null,
        enrolledClasses: [],
        has_live_class: false,
        has_online_courses: true,
        online_courses: DEMO_USERS.student_online.onlineCourses,
        studentCase: 'online_only',
      });

      renderWithQuery(<ClassroomsPage />, ['/classrooms']);
      expect(await screen.findByTestId('unassigned-class-empty-state')).toBeInTheDocument();
      expect(screen.getByTestId('unassigned-class-contact-btn')).toBeInTheDocument();
      expect(screen.getByTestId('unassigned-class-go-learning-btn')).toBeInTheDocument();
      expect(getClassesSpy).not.toHaveBeenCalled();
      expect(getHomeworksSpy).not.toHaveBeenCalled();
    });

    it('hides Join Room button on ClassroomsPage when nextSession is cancelled', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_both });
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-BOTH',
        email: DEMO_USERS.student_both.email,
        name: DEMO_USERS.student_both.name,
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
        has_live_class: true,
        has_online_courses: true,
        online_courses: DEMO_USERS.student_both.onlineCourses,
        studentCase: 'both',
      });
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
        {
          ...CONFIRMED_CLASS_A,
          nextSession: {
            ...CONFIRMED_CLASS_A.nextSession!,
            isCancelled: true,
            status: 'postponed',
            note: 'Nghỉ lễ',
          },
        },
      ]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({
        ok: true,
        classCode: 'YCT2-04',
        sessionNum: null,
        records: [],
        summary: { total: 1, present: 1, late: 0, absentExcused: 0, absentUnexcused: 0 },
      } as never);

      renderWithQuery(<ClassroomsPage />, ['/classrooms?class=YCT2-04']);
      expect(await screen.findByTestId('student-classroom-next-session-banner')).toHaveTextContent(
        'Buổi học tạm hoãn'
      );
      expect(screen.queryByTestId('student-classroom-join-meeting-btn')).not.toBeInTheDocument();
    });
  });

  // =========================================================================
  // 5. Regression Guards: Live Revocation, Error Recovery & Calendar Edge Cases
  // =========================================================================
  describe('Student flow regression & calendar edge-case guards', () => {
    it('immediately drops revoked online courses when authoritative /students/me returns online_courses: []', async () => {
      expect(
        resolveStudentOnlineCourses(
          { onlineCourses: DEMO_USERS.student_online.onlineCourses, hasOnlineCourses: true },
          { email: 'revoked@ktn.vn', online_courses: [] },
          false
        )
      ).toEqual([]);

      useAuthStore.setState({ user: DEMO_USERS.student_online });
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-ONLINE',
        email: DEMO_USERS.student_online.email,
        name: DEMO_USERS.student_online.name,
        class_code: null,
        enrolledClasses: [],
        has_live_class: false,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'unassigned',
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      // Transitions live from online_only -> unassigned immediately
      expect(await screen.findByTestId('student-unassigned-home-card')).toBeInTheDocument();
      expect(screen.getByTestId('student-dashboard-page')).toHaveAttribute('data-student-case', 'unassigned');
      expect(screen.queryByTestId('student-continue-learning-card')).not.toBeInTheDocument();
    });

    it('surfaces API error alert and allows retry when getClasses() fails for an enrolled student', async () => {
      useAuthStore.setState({ user: DEMO_USERS.student_both });
      vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
        code: 'KTN-BOTH',
        email: DEMO_USERS.student_both.email,
        name: DEMO_USERS.student_both.name,
        class_code: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
      });
      const getClassesSpy = vi
        .spyOn(ktnApi, 'getClasses')
        .mockRejectedValueOnce(new Error('502 Bad Gateway'))
        .mockResolvedValueOnce([CONFIRMED_CLASS_A]);
      vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });

      renderWithQuery(<StudentHome />, ['/']);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Chưa tải được dữ liệu mới nhất.');
      fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));

      expect(await screen.findByTestId('student-schedule-calendar')).toBeInTheDocument();
      expect(getClassesSpy).toHaveBeenCalledTimes(2);
    });

    it('picks the latest homework submission on resubmission and separates consecutive 30-min blocks into lanes', () => {
      const sessions: Record<string, KtnClassSession[]> = {
        'YCT2-04': [
          {
            id: 's18',
            classCode: 'YCT2-04',
            session_num: 18,
            sessionNum: 18,
            session_title: 'Buổi 18',
            title: 'Buổi 18',
            exercises: [
              { id: 'e1', num: 1, title: 'Đọc', prompt: '', type: 'audio', status: 'published' },
            ],
          },
        ],
      };
      // Oldest revision_requested appears FIRST in array; newer graded submission appears SECOND
      const hws: KtnHomework[] = [
        {
          id: 'hw-old',
          student_email: 'hs@ktn.vn',
          student_name: 'HS',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 1801,
          lesson_title: 'B18 E1',
          file_url: '',
          file_type: 'audio',
          attachments: [],
          student_note: '',
          status: 'revision_requested',
          score: null,
          teacher_feedback: 'Sửa lại',
          submitted_at: '2026-11-20T08:00:00Z',
        },
        {
          id: 'hw-new',
          student_email: 'hs@ktn.vn',
          student_name: 'HS',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 1801,
          lesson_title: 'B18 E1',
          file_url: '',
          file_type: 'audio',
          attachments: [],
          student_note: '',
          status: 'graded',
          score: 10,
          teacher_feedback: 'Tuyệt vời',
          submitted_at: '2026-11-22T08:00:00Z',
        },
      ];
      expect(summarizeSessionHomeworkStatus('YCT2-04', 18, sessions, hws)).toEqual({
        totalExercises: 1,
        unsubmittedCount: 0,
        revisionCount: 0,
        gradedCount: 1,
        pendingCount: 0,
      });

      // Consecutive 30-min sessions (19:00-19:30 & 19:30-20:00) get side-by-side lanes because min visual height is 46px
      const lanes = layoutOverlappingDayBlocks([
        {
          id: 'short-1',
          classCode: 'A',
          className: 'A',
          classItem: CONFIRMED_CLASS_A,
          dateStr: '2026-11-24',
          dayOfWeek: 2,
          startTime: '19:00',
          endTime: '19:30',
          startMinutes: 1140,
          endMinutes: 1170,
          sessionNum: 1,
          status: 'scheduled',
        },
        {
          id: 'short-2',
          classCode: 'B',
          className: 'B',
          classItem: CONFIRMED_CLASS_B,
          dateStr: '2026-11-24',
          dayOfWeek: 2,
          startTime: '19:30',
          endTime: '20:00',
          startMinutes: 1170,
          endMinutes: 1200,
          sessionNum: 2,
          status: 'scheduled',
        },
      ]);
      expect(lanes[0].colCount).toBe(2);
      expect(lanes[1].colCount).toBe(2);
    });

    it('renders empty-week notice with back-to-this-week button and supports custom_sessions with multiple same-day blocks and current_lesson=0', () => {
      const customSameDayClass: KtnClassItem = {
        ...CONFIRMED_CLASS_A,
        id: 'CUSTOM-01',
        current_lesson: 0,
        scheduleConfig: {
          ...CONFIRMED_CLASS_A.scheduleConfig!,
          classCode: 'CUSTOM-01',
          effectiveFrom: '2026-11-23',
          effectiveUntil: '2026-11-29',
          mode: 'custom_sessions',
          scheduleMode: 'custom_sessions',
          customSessions: [
            { date: '2026-11-24', startTime: '09:00', endTime: '10:00', title: 'Sáng' },
            { date: '2026-11-24', startTime: '19:00', endTime: '20:00', title: 'Tối' },
          ],
          exceptions: [],
        },
      };

      renderWithQuery(
        <StudentScheduleCalendar
          classes={[customSameDayClass]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      // Both same-day custom sessions render with unique testids (no collision)
      expect(screen.getByTestId('student-calendar-block-CUSTOM-01-2026-11-24')).toBeInTheDocument();
      expect(screen.getByTestId('student-calendar-block-CUSTOM-01-2026-11-24-2')).toBeInTheDocument();

      // Navigate to next week (past effectiveUntil) -> shows empty-week notice + "Về tuần này" button
      fireEvent.click(screen.getByTestId('student-calendar-next-week-btn'));
      expect(screen.getByTestId('student-calendar-empty-week-notice')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('student-calendar-back-to-current-week-btn'));
      expect(screen.queryByTestId('student-calendar-empty-week-notice')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-calendar-block-CUSTOM-01-2026-11-24')).toBeInTheDocument();
    });

    it('renders mobile bottom-sheet popover with backdrop on 390px viewport and closes on backdrop click', () => {
      const prevWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true, writable: true });
      try {
        renderWithQuery(
          <StudentScheduleCalendar
            classes={[CONFIRMED_CLASS_A]}
            sessionsByClass={{}}
            homeworks={[]}
            nowMs={FIXED_NOW_MS}
          />
        );
        // Select Tuesday 2026-11-24 on mobile strip, then tap the agenda card
        fireEvent.click(screen.getByTestId('student-calendar-mobile-day-2026-11-24'));
        fireEvent.click(screen.getByTestId('student-calendar-mobile-block-YCT2-04-2026-11-24'));
        expect(screen.getByTestId('student-calendar-popover')).toBeInTheDocument();
        expect(screen.getByTestId('student-calendar-popover-backdrop')).toBeInTheDocument();

        // Tap backdrop closes popover cleanly
        fireEvent.click(screen.getByTestId('student-calendar-popover-backdrop'));
        expect(screen.queryByTestId('student-calendar-popover')).not.toBeInTheDocument();
      } finally {
        Object.defineProperty(window, 'innerWidth', { value: prevWidth, configurable: true, writable: true });
      }
    });

    it('resolves per-session meetingUrl overrides, honors __NONE__ clear sentinel, and hides join link on taught sessions', () => {
      const multiLinkClass: KtnClassItem = {
        ...CONFIRMED_CLASS_A,
        scheduleConfig: {
          ...CONFIRMED_CLASS_A.scheduleConfig!,
          meetingUrl: 'https://meet.google.com/default-room',
          exceptions: [],
          sessionMeetingUrls: {
            '2026-11-24|19:30': 'https://us02web.zoom.us/j/242424',
            '2026-11-27|19:30': '__NONE__',
          },
        },
      };

      renderWithQuery(
        <StudentScheduleCalendar
          classes={[multiLinkClass]}
          sessionsByClass={{
            'YCT2-04': [
              {
                id: 's19-taught-only',
                classCode: 'YCT2-04',
                session_num: 19,
                sessionNum: 19,
                session_date: '2026-11-27',
                status: 'taught',
                session_title: 'Buổi 19',
                title: 'Buổi 19',
                recordingUrl: 'https://drive.google.com/file/d/rec19/view',
                exercises: [],
              },
            ],
          }}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      // Tuesday uses its per-session Zoom override instead of class-default Google Meet
      fireEvent.click(screen.getByTestId('student-calendar-block-YCT2-04-2026-11-24'));
      expect(screen.getByTestId('student-calendar-join-meeting-btn')).toHaveAttribute(
        'href',
        'https://us02web.zoom.us/j/242424'
      );

      // Friday is cleared via '__NONE__' AND taught -> NO join link, keeps Xem lại video
      fireEvent.click(screen.getByTestId('student-calendar-block-YCT2-04-2026-11-27'));
      expect(screen.queryByTestId('student-calendar-join-meeting-btn')).not.toBeInTheDocument();
      expect(screen.getByTestId('student-calendar-recording-btn')).toHaveAttribute(
        'href',
        'https://drive.google.com/file/d/rec19/view'
      );
    });

    it('assigns distinct collision-free colors per class across multiple classes and renders legend when > 1 class', () => {
      const codes = ['HSK-N07', 'HSK-N13', 'LO2-N02', 'LO5-N01', 'LO5-N03'];
      const colorMap = buildClassColorMap(codes);
      const assignedIds = new Set(codes.map((c) => getClassColorTheme(c, colorMap).id));
      expect(assignedIds.size).toBe(5);

      renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );

      expect(screen.getByTestId('student-calendar-class-legend')).toBeInTheDocument();
      const yctColor = screen
        .getByTestId('student-calendar-block-YCT2-04-2026-11-24')
        .getAttribute('data-class-color');
      const toanColor = screen
        .getByTestId('student-calendar-block-VH-TOAN3-2026-11-25')
        .getAttribute('data-class-color');
      expect(yctColor).toBeTruthy();
      expect(toanColor).toBeTruthy();
      expect(yctColor).not.toBe(toanColor);
    });
  });

  // =========================================================================
  // 6. Smart Compact Homework & Visual Today Schedule Status Banner
  // =========================================================================
  describe('Smart compact homework & visual Today schedule banner', () => {
    it('buildSmartPriorityHomeworks prioritizes revision_requested and unsubmitted exercises ahead of graded items and excludes drafts', () => {
      const gradedOlder: KtnHomework = {
        id: 'hw-graded-1',
        student_email: 'hs@ktn.vn',
        student_name: 'HS',
        class_code: 'YCT2-04',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 101,
        lesson_title: 'Lớp YCT2-04 · Buổi 1 · Bài 1: Chào hỏi',
        file_url: '',
        file_type: 'audio',
        attachments: [],
        student_note: '',
        status: 'graded',
        score: 9.5,
        teacher_feedback: 'Tốt',
        submitted_at: '2026-11-26T10:00:00Z',
      };
      const gradedOldest: KtnHomework = {
        ...gradedOlder,
        id: 'hw-graded-2',
        lesson_num: 102,
        lesson_title: 'Lớp YCT2-04 · Buổi 1 · Bài 2: Số đếm',
        submitted_at: '2026-11-25T10:00:00Z',
      };
      const pendingHw: KtnHomework = {
        ...gradedOlder,
        id: 'hw-pending-1',
        lesson_num: 201,
        status: 'pending',
        score: null,
        submitted_at: '2026-11-26T12:00:00Z',
      };
      const revisionHw: KtnHomework = {
        ...gradedOlder,
        id: 'hw-rev-1',
        lesson_num: 301,
        status: 'revision_requested',
        score: null,
        submitted_at: '2026-11-24T09:00:00Z',
      };

      const sessions: Record<string, KtnClassSession[]> = {
        'YCT2-04': [
          {
            id: 's4',
            classCode: 'YCT2-04',
            session_num: 4,
            sessionNum: 4,
            session_title: 'Buổi 4',
            title: 'Buổi 4',
            exercises: [
              { id: 'e4-1', num: 1, title: 'Thu âm hội thoại', prompt: '', type: 'audio', status: 'published' },
              { id: 'e4-2', num: 2, title: 'Bài nháp bí mật', prompt: '', type: 'audio', status: 'draft' },
            ],
          },
        ],
      };

      const res = buildSmartPriorityHomeworks({
        homeworks: [gradedOlder, gradedOldest, pendingHw, revisionHw],
        enrolledClassCodes: ['YCT2-04'],
        sessionsByClass: sessions,
        maxItems: 2,
      });

      expect(res.todoCount).toBe(2);
      expect(res.items.map((i) => i.id)).toEqual(['hw-rev-1', 'UNSUB-CLASS_YCT2-04-401']);
      expect(res.items.some((i) => i.lesson_title.includes('Bài nháp bí mật'))).toBe(false);
    });

    it('formatCompactHomeworkLabel produces crisp 1-line Vietnamese & English labels while preserving non-numbered titles', () => {
      expect(
        formatCompactHomeworkLabel(
          {
            course_id: 'CLASS_YCT2-04',
            class_code: 'YCT2-04',
            lesson_num: 101,
            lesson_title: 'Lớp YCT2-04 · Buổi 1 · Bài 1: Thu âm đọc 5 câu hội thoại',
          },
          false,
          'vi'
        )
      ).toBe('BTVN buổi 1 · Thu âm đọc 5 câu hội thoại');

      expect(
        formatCompactHomeworkLabel(
          {
            course_id: 'CLASS_YCT2-04',
            class_code: 'YCT2-04',
            lesson_num: 1802,
            lesson_title: 'Lớp YCT2-04 · Buổi 18 · Viết chữ Hán',
          },
          true,
          'vi'
        )
      ).toBe('YCT2-04 · BTVN buổi 18 · Viết chữ Hán');

      expect(
        formatCompactHomeworkLabel(
          {
            course_id: '6adadba969897b0002482ca5',
            lesson_num: 1,
            lesson_title: 'Bài 1: AI小语，你好！',
          },
          false,
          'vi'
        )
      ).toBe('Bài 1 · AI小语，你好！');

      expect(
        formatCompactHomeworkLabel(
          {
            course_id: 'CLASS_YCT2-04',
            class_code: 'YCT2-04',
            lesson_num: 102,
            lesson_title: 'Lớp YCT2-04 · Buổi 1 · Bài công khai cần nộp',
          },
          false,
          'vi'
        )
      ).toBe('BTVN buổi 1 · Bài công khai cần nộp');

      expect(
        formatCompactHomeworkLabel(
          {
            course_id: 'CLASS_YCT2-04',
            class_code: 'YCT2-04',
            lesson_num: 201,
            lesson_title: 'Class YCT2-04 · Session 2 · Audio Reading',
          },
          false,
          'en'
        )
      ).toBe('Session 2 HW · Audio Reading');
    });

    it('StudentScheduleCalendar renders all 4 Today Status Banner states, jumps to next class, marks color-coded 7-day strip, and exposes safe 1-tap mobile join links', () => {
      // 1. no_class (Monday 2026-11-23, while YCT2-04 is Tue & Fri)
      const { unmount: u1 } = renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={FIXED_NOW_MS}
        />
      );
      const bannerNoClass = screen.getByTestId('student-today-status-banner');
      expect(bannerNoClass).toHaveAttribute('data-today-status', 'no_class');
      expect(bannerNoClass).toHaveTextContent('Thứ 2, 23/11');
      expect(screen.getByTestId('student-calendar-mobile-day-2026-11-23')).toHaveAttribute('data-is-today', 'true');
      expect(screen.getByTestId('student-calendar-mobile-day-2026-11-24')).toHaveAttribute('data-has-class', 'true');
      expect(screen.getByTestId('student-calendar-mobile-day-2026-11-24')).toHaveTextContent('19:30');

      // Clicking "Buổi tới" shortcut selects Tuesday 2026-11-24 and reveals safe voovmeeting 1-tap Join button + secondary Xem lớp button
      fireEvent.click(screen.getByTestId('student-today-next-jump-btn'));
      const joinLink = screen.getByTestId('student-calendar-mobile-join-YCT2-04-2026-11-24');
      expect(joinLink).toHaveAttribute('href', 'https://voovmeeting.com/j/998877');
      expect(joinLink).toHaveTextContent('Vào học');
      expect(screen.getByLabelText('Xem lớp')).toBeInTheDocument();
      u1();

      // 2. has_class (Tuesday 2026-11-24 10:00 VN)
      const tueNowMs = Date.parse('2026-11-24T10:00:00+07:00');
      const { unmount: u2 } = renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A, CONFIRMED_CLASS_B]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={tueNowMs}
        />
      );
      const bannerHasClass = screen.getByTestId('student-today-status-banner');
      expect(bannerHasClass).toHaveAttribute('data-today-status', 'has_class');
      expect(bannerHasClass).toHaveTextContent('Có lịch học · 19:30');
      expect(screen.getByTestId('student-today-banner-join-btn')).toHaveAttribute(
        'href',
        'https://voovmeeting.com/j/998877'
      );

      // Wednesday VH-TOAN3 has blocked zalo.me meetingUrl -> mobile join link & today banner join link hidden
      fireEvent.click(screen.getByTestId('student-calendar-mobile-day-2026-11-25'));
      expect(screen.queryByTestId('student-calendar-mobile-join-VH-TOAN3-2026-11-25')).not.toBeInTheDocument();
      u2();

      // 3. taught (Tuesday 2026-11-24 marked taught in DB) -> join banner button hidden
      const { unmount: u3 } = renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A]}
          sessionsByClass={{
            'YCT2-04': [
              {
                id: 's18-tue-taught',
                classCode: 'YCT2-04',
                session_num: 18,
                sessionNum: 18,
                session_date: '2026-11-24',
                status: 'taught',
                session_title: 'Buổi 18',
                title: 'Buổi 18',
                exercises: [],
              },
            ],
          }}
          homeworks={[]}
          nowMs={tueNowMs}
        />
      );
      expect(screen.getByTestId('student-today-status-banner')).toHaveAttribute('data-today-status', 'taught');
      expect(screen.getByTestId('student-today-status-banner')).toHaveTextContent('Đã học hôm nay');
      expect(screen.queryByTestId('student-today-banner-join-btn')).not.toBeInTheDocument();
      u3();

      // 4. postponed (Friday 2026-11-27 has postponed exception with makeupDate 2026-11-28)
      const friNowMs = Date.parse('2026-11-27T10:00:00+07:00');
      renderWithQuery(
        <StudentScheduleCalendar
          classes={[CONFIRMED_CLASS_A]}
          sessionsByClass={{}}
          homeworks={[]}
          nowMs={friNowMs}
        />
      );
      const bannerPostponed = screen.getByTestId('student-today-status-banner');
      expect(bannerPostponed).toHaveAttribute('data-today-status', 'postponed');
      expect(bannerPostponed).toHaveTextContent('Bù 28/11');
      expect(screen.queryByTestId('student-today-banner-join-btn')).not.toBeInTheDocument();
    });

    it('computeWeekCalendarBlocks falls back to nextSession/upcomingSessions meetingUrl when scheduleConfig.meetingUrl is absent, while honoring __NONE__ and blocking zalo.me', () => {
      const weekDays = getVnWeekDays(0, FIXED_NOW_MS);
      const fallbackClass: KtnClassItem = {
        ...CONFIRMED_CLASS_A,
        scheduleConfig: {
          ...CONFIRMED_CLASS_A.scheduleConfig!,
          meetingUrl: '',
          exceptions: [],
          sessionMeetingUrls: {
            '2026-11-27|19:30': '__NONE__',
          },
        },
        upcomingSessions: [
          {
            classCode: 'YCT2-04',
            sessionDate: '2026-11-24',
            dayOfWeek: 2,
            dayLabel: 'Thứ 3',
            startTime: '19:30',
            endTime: '20:30',
            startEpochMs: Date.parse('2026-11-24T19:30:00+07:00'),
            endEpochMs: Date.parse('2026-11-24T20:30:00+07:00'),
            timezone: 'Asia/Ho_Chi_Minh',
            status: 'scheduled',
            meetingUrl: 'https://meet.google.com/safe-tue-room',
          },
          {
            classCode: 'YCT2-04',
            sessionDate: '2026-11-27',
            dayOfWeek: 5,
            dayLabel: 'Thứ 6',
            startTime: '19:30',
            endTime: '20:30',
            startEpochMs: Date.parse('2026-11-27T19:30:00+07:00'),
            endEpochMs: Date.parse('2026-11-27T20:30:00+07:00'),
            timezone: 'Asia/Ho_Chi_Minh',
            status: 'scheduled',
            meetingUrl: 'https://meet.google.com/should-remain-cleared',
          },
        ],
        nextSession: {
          ...CONFIRMED_CLASS_A.nextSession!,
          meetingUrl: 'https://zalo.me/g/unsafe-link',
        },
      };

      const blocks = computeWeekCalendarBlocks([fallbackClass], weekDays, {}, FIXED_NOW_MS);
      const tue = blocks.find((b) => b.dateStr === '2026-11-24');
      const fri = blocks.find((b) => b.dateStr === '2026-11-27');
      expect(tue?.meetingUrl).toBe('https://meet.google.com/safe-tue-room');
      expect(fri?.meetingUrl).toBeUndefined();

      // If upcomingSessions has no URL, falls back safely to nextSession.meetingUrl ONLY if safe HTTPS (never zalo.me)
      const nextSessionOnlyUnsafe = computeWeekCalendarBlocks(
        [{ ...fallbackClass, upcomingSessions: [] }],
        weekDays,
        {},
        FIXED_NOW_MS
      );
      expect(nextSessionOnlyUnsafe.find((b) => b.dateStr === '2026-11-24')?.meetingUrl).toBeUndefined();

      const nextSessionOnlySafe = computeWeekCalendarBlocks(
        [
          {
            ...fallbackClass,
            upcomingSessions: [],
            nextSession: {
              ...CONFIRMED_CLASS_A.nextSession!,
              meetingUrl: 'https://us02web.zoom.us/j/112233',
            },
          },
        ],
        weekDays,
        {},
        FIXED_NOW_MS
      );
      expect(nextSessionOnlySafe.find((b) => b.dateStr === '2026-11-24')?.meetingUrl).toBe(
        'https://us02web.zoom.us/j/112233'
      );
    });
  });
});
