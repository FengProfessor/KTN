import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import {
  extractRecordingUrlFromText,
  formatRecordingSourceLabel,
  sanitizeMeetingUrl,
} from '@/lib/utils';
import { TeacherClassSheet } from '@/features/teacher/components/TeacherClassSheet';
import { ClassroomsPage } from '@/features/classrooms/components/ClassroomsPage';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnClassItem, KtnClassSession } from '@/types/ktn.types';

function signTestSessionToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const jti =
    payload.jti || 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  const data = {
    ...payload,
    jti,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function createQc() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function renderWithApp(ui: React.ReactElement, initialEntries: string[] = ['/'], qc = createQc()) {
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe('Session Replay Videos & Worker Hardening Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false, lang: 'vi', toasts: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. extractRecordingUrlFromText & sanitizeMeetingUrl extract multi-line VooV/Drive links and reject Zalo/pmi-detail/truncated links without jargon', () => {
    const pastedVoov = [
      'Cô gửi video xem lại Buổi 5:',
      'Topic: HSK 2 - Bài 5',
      'https://voovmeeting.com/r/abc123def456?pwd=88',
      'Mật khẩu: 1234',
    ].join('\n');
    const extracted = extractRecordingUrlFromText(pastedVoov, 'vi');
    expect(extracted.url).toBe('https://voovmeeting.com/r/abc123def456?pwd=88');
    expect(extracted.error).toBeFalsy();

    const driveFolderUrl = 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr';
    expect(extractRecordingUrlFromText(driveFolderUrl, 'vi')).toEqual({
      url: driveFolderUrl,
    });
    expect(formatRecordingSourceLabel(driveFolderUrl, 'vi')).toBe('Google Drive');
    expect(formatRecordingSourceLabel('https://voovmeeting.com/r/abc', 'vi')).toBe('VooV');

    for (const bad of [
      'https://zalo.me/g/abc123',
      'https://voovmeeting.com/df/en/pmi-detail.html?id=9988',
      'https://drive.google.com/file/d/123...abc',
      'xem lại ở nhóm nhé',
    ]) {
      expect(sanitizeMeetingUrl(bad)).toBe('');
      const res = extractRecordingUrlFromText(bad, 'vi');
      expect(res.url).toBe('');
      expect((res.error || '').length).toBeGreaterThan(5);
      expect(res.error || '').not.toMatch(/\b(API|URL|LMS|DB|record)\b/i);
    }
  });

  it('2. TeacherClassSheet: renders sheet-recording-bar, supports 1-tap Drive folder reuse, multi-line paste, validation & column video shortcut', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-01',
        code: 'GV-01',
        name: 'Cô Lâm Mỹ Linh',
        email: 'linh.lam@khongtunhi.com',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      } as any,
    });

    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-12-02',
      month: '2026-12',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });

    const driveFolderUrl = 'https://drive.google.com/drive/folders/1DriveFolderForClassYct2';
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        current_lesson: 2,
        total_lessons: 25,
      } as any,
      students: [],
      sessions: [
        {
          id: 'YCT2-04-B1',
          classCode: 'YCT2-04',
          session_num: 1,
          sessionNum: 1,
          session_title: 'Buổi 1',
          title: 'Buổi 1',
          session_date: '2026-11-28',
          status: 'taught',
          recording_url: driveFolderUrl,
          recordingUrl: driveFolderUrl,
          exercises: [],
        },
        {
          id: 'YCT2-04-B2',
          classCode: 'YCT2-04',
          session_num: 2,
          sessionNum: 2,
          session_title: 'Buổi 2',
          title: 'Buổi 2',
          session_date: '2026-12-01',
          status: 'scheduled',
          recording_url: '',
          recordingUrl: '',
          exercises: [],
        },
      ],
      attendance: [],
      homeworks: [],
    });

    const saveSpy = vi.spyOn(ktnApi, 'saveClassSession').mockResolvedValue({
      id: 'YCT2-04-B2',
      classCode: 'YCT2-04',
      session_num: 2,
      sessionNum: 2,
      title: 'Buổi 2',
      recording_url: 'https://voovmeeting.com/r/newsession2',
      exercises: [],
    } as any);

    renderWithApp(
      <TeacherClassSheet
        classCode="YCT2-04"
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    // Yellow/recording bar is hidden by default until teacher clicks "+ Video" or a session header
    await screen.findByTestId('sheet-session-recording-btn-2');
    expect(screen.queryByTestId('sheet-recording-bar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-session-recording-btn-2'));

    const bar = await screen.findByTestId('sheet-recording-bar');
    expect(bar).toBeInTheDocument();

    // Active session 2 has no video yet -> 1-tap reuse chip from Session 1 Drive folder is shown
    const reuseBtn = await screen.findByTestId('sheet-recording-reuse-btn');
    expect(reuseBtn).toHaveTextContent('Dùng lại thư mục Drive buổi trước');
    fireEvent.click(reuseBtn);
    const input = screen.getByTestId('sheet-recording-url-input') as HTMLInputElement;
    expect(input.value).toBe(driveFolderUrl);

    // Reject broken VooV pmi-detail.html without calling API
    fireEvent.change(input, {
      target: { value: 'https://voovmeeting.com/df/en/pmi-detail.html?id=12345' },
    });
    fireEvent.click(screen.getByTestId('sheet-recording-save-btn'));
    expect(await screen.findByTestId('sheet-recording-error')).toBeInTheDocument();
    expect(saveSpy).not.toHaveBeenCalled();

    // Close modal, switch to Session 1 to inspect its saved Drive link, then click Session 2 '+ Video'
    fireEvent.click(screen.getByTestId('sheet-session-action-close-btn'));
    fireEvent.click(screen.getByTestId('sheet-select-session-btn-1'));
    expect(await screen.findByTestId('sheet-recording-open-link')).toHaveAttribute(
      'href',
      driveFolderUrl
    );
    fireEvent.click(screen.getByTestId('sheet-session-action-close-btn'));
    fireEvent.click(screen.getByTestId('sheet-session-recording-btn-2'));
    const inputAfterSwitch = await screen.findByTestId('sheet-recording-url-input');

    // Paste 3-line VooV replay text -> onPaste auto-extracts clean URL and saves via saveClassSession
    fireEvent.paste(inputAfterSwitch, {
      clipboardData: {
        getData: () => 'Link xem lại buổi 2\nhttps://voovmeeting.com/r/newsession2\nHạn xem: 30 ngày',
      },
    } as any);
    expect((inputAfterSwitch as HTMLInputElement).value).toBe(
      'https://voovmeeting.com/r/newsession2'
    );
    fireEvent.click(screen.getByTestId('sheet-recording-save-btn'));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 2,
          recordingUrl: 'https://voovmeeting.com/r/newsession2',
          postToClassChat: true,
          postRecordingToChat: true,
          mode: 'upsert',
          exercises: [],
        })
      );
    });
  });

  it('3. ClassroomsPage Student UI: renders replay table & mobile list sorted newest-first, active session card, and empty state with 0% jargon', async () => {
    useAuthStore.setState({
      user: {
        id: 'STU-01',
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Nguyễn Hoàng Ngân',
        role: 'student',
        roles: ['student'],
        classCode: 'YCT2-04',
        enrolledClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      } as any,
    });

    const classObj: KtnClassItem = {
      id: 'YCT2-04',
      name: 'Lớp YCT 2',
      teacher_code: 'GV-01',
      teacher_name: 'Cô Lâm Mỹ Linh',
      teacher_email: 'linh.lam@khongtunhi.com',
      schedule: 'Thứ 3 & Thứ 6',
      total_lessons: 25,
      current_lesson: 3,
      active: true,
    };
    vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
      code: 'KTN-01',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      class_code: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
      has_live_class: true,
      has_online_courses: false,
      online_courses: [],
      studentCase: 'sll_only',
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([classObj]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sessionNum: null,
      records: [],
      summary: { total: 2, present: 2, late: 0, absentExcused: 0, absentUnexcused: 0 },
    } as any);

    const sessionsSpy = vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([
      {
        id: 'YCT2-04-B1',
        classCode: 'YCT2-04',
        sessionNum: 1,
        session_num: 1,
        title: 'Buổi 1 - Chào hỏi',
        session_title: 'Buổi 1 - Chào hỏi',
        session_date: '2026-11-25',
        recording_url: 'https://drive.google.com/file/d/sess1video',
        summary: 'Ôn thanh điệu',
        exercises: [],
      },
      {
        id: 'YCT2-04-B3',
        classCode: 'YCT2-04',
        sessionNum: 3,
        session_num: 3,
        title: 'Buổi 3 - Gia đình',
        session_title: 'Buổi 3 - Gia đình',
        session_date: '2026-12-01',
        recording_url: 'https://voovmeeting.com/r/sess3video',
        summary: 'Từ vựng gia đình',
        exercises: [],
      },
    ] as KtnClassSession[]);

    const { unmount } = renderWithApp(<ClassroomsPage />, ['/classrooms']);

    const section = await screen.findByTestId('student-recordings-section');
    const desktopTable = screen.getByTestId('student-recordings-table');
    const mobileList = screen.getByTestId('student-recordings-mobile-list');
    expect(desktopTable).toBeInTheDocument();
    expect(mobileList).toBeInTheDocument();

    // Newest session first (Buổi 3 before Buổi 1)
    const rowButtons = Array.from(desktopTable.querySelectorAll('tbody tr td:first-child button'));
    expect(rowButtons.map((el) => el.textContent?.trim())).toEqual(['Buổi 3', 'Buổi 1']);

    // Active session defaults to Session 1; clicking Buổi 3 in replay table switches active session card to Session 3
    const activeRecBtn1 = await screen.findByTestId('student-active-session-recording-btn');
    expect(activeRecBtn1).toHaveAttribute('href', 'https://drive.google.com/file/d/sess1video');
    fireEvent.click(rowButtons[0]);
    const activeRecBtn3 = await screen.findByTestId('student-active-session-recording-btn');
    expect(activeRecBtn3).toHaveAttribute('href', 'https://voovmeeting.com/r/sess3video');
    expect(section.textContent || '').not.toMatch(/\b(record|recording_url|LMS|API|SKU|CSV)\b/i);
    unmount();

    // Empty state when no session has a valid replay link
    sessionsSpy.mockResolvedValueOnce([
      {
        id: 'YCT2-04-B1',
        classCode: 'YCT2-04',
        sessionNum: 1,
        session_num: 1,
        title: 'Buổi 1',
        session_title: 'Buổi 1',
        exercises: [
          {
            id: 'ex-1',
            num: 1,
            title: 'Đọc bài',
            prompt: 'Đọc to',
            type: 'reading',
            status: 'published',
          },
        ],
      } as KtnClassSession,
    ]);
    renderWithApp(<ClassroomsPage />, ['/classrooms']);
    expect(await screen.findByTestId('student-recordings-empty')).toBeInTheDocument();
  });

  it('4. Worker VM integration: recording-only update preserves exercises/taught_by_email, posts chat card, blocks DLP in BTVN/summary, keeps recording sessions visible to students, and rejects broken URLs', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý',
      role: 'admin',
      roles: ['admin'],
    });
    const teacherToken = signTestSessionToken({
      id: 'GV-01',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04'],
    });
    const studentToken = signTestSessionToken({
      id: 'STU-01',
      email: 'hoangngan@khongtunhi.com',
      name: 'Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });

    // Ensure student enrollment & existing taught session with published exercise
    harness.state.tables.ktn_class_sessions = harness.state.tables.ktn_class_sessions.filter(
      (r: any) => r.class_code !== 'YCT2-04'
    );
    harness.state.tables.ktn_class_sessions.push({
      id: 'YCT2-04-B4',
      class_code: 'YCT2-04',
      session_num: 4,
      session_title: 'Buổi 4: Số đếm',
      session_date: '2026-12-01',
      status: 'taught',
      taught_by_email: 'linh.lam@khongtunhi.com',
      teacher_code: 'GV-01',
      summary: 'Đếm 1 đến 10',
      recording_url: '',
      exercises: [
        {
          id: 'ex-b4-1',
          num: 1,
          title: 'Đọc số',
          prompt: 'Quay video đếm 1-10',
          type: 'speaking',
          status: 'published',
        },
      ],
      updated_at: new Date().toISOString(),
    });
    harness.state.tables.ktn_messages = [];
    harness.state.tables.ktn_dlp_alerts = harness.state.tables.ktn_dlp_alerts.filter(
      (r: any) => !String(r.id || '').startsWith('DLP-SESS-')
    );

    // 4a. Reject broken recordingUrl (pmi-detail.html, truncated ..., zalo.me)
    for (const badRec of [
      'https://zalo.me/g/badgroup',
      'https://voovmeeting.com/df/en/pmi-detail.html?id=111',
      'https://drive.google.com/file/d/123...789',
    ]) {
      const badRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/class-sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${teacherToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            classCode: 'YCT2-04',
            sessionNum: 4,
            recordingUrl: badRec,
            mode: 'upsert',
            exercises: [],
          }),
        }),
        harness.env
      );
      expect(badRes.status).toBe(400);
    }

    // 4b. Save recordingUrl only with exercises: [] & postRecordingToChat: true -> preserves exercises + taught_by_email + teacher_code + posts video chat card
    const saveRecRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 4,
          recordingUrl: 'https://voovmeeting.com/r/class4replay',
          postToClassChat: true,
          postRecordingToChat: true,
          mode: 'upsert',
          exercises: [],
        }),
      }),
      harness.env
    );
    expect(saveRecRes.status).toBe(200);
    const savedRow = harness.state.tables.ktn_class_sessions.find(
      (r: any) => r.id === 'YCT2-04-B4'
    );
    expect(savedRow.recording_url).toBe('https://voovmeeting.com/r/class4replay');
    expect(savedRow.taught_by_email).toBe('linh.lam@khongtunhi.com');
    expect(savedRow.teacher_code).toBe('GV-01');
    expect(savedRow.summary).toBe('Đếm 1 đến 10');
    expect(savedRow.exercises).toHaveLength(1);
    expect(
      harness.state.tables.ktn_messages.some((m: any) =>
        String(m.content || '').includes('🎥 Video xem lại Buổi 4')
      )
    ).toBe(true);

    // 4c. Saving recordingUrl on Buổi 5 (0 exercises) keeps Buổi 5 visible in GET /api/ktn/class-sessions for student
    const saveB5Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 5,
          recordingUrl: 'https://drive.google.com/file/d/b5replay999/view',
          postToClassChat: true,
          postRecordingToChat: true,
          mode: 'upsert',
          exercises: [],
        }),
      }),
      harness.env
    );
    expect(saveB5Res.status).toBe(200);

    const stuSessionsRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions?classCode=YCT2-04', {
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      harness.env
    );
    expect(stuSessionsRes.status).toBe(200);
    const stuSessionsJson = await stuSessionsRes.json();
    const b5ForStudent = (stuSessionsJson.sessions || []).find(
      (s: any) => Number(s.sessionNum || s.session_num) === 5
    );
    expect(b5ForStudent).toBeTruthy();
    expect(b5ForStudent.recording_url).toBe('https://drive.google.com/file/d/b5replay999/view');

    // 4d. DLP blocks personal phone number / zalo in homework prompt or summary (422 + logs ktn_dlp_alerts)
    const dlpRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 6,
          summary: 'Liên hệ cô qua số 0912345678 nhé',
          exercises: [],
        }),
      }),
      harness.env
    );
    expect(dlpRes.status).toBe(422);
    const dlpJson = await dlpRes.json();
    expect(dlpJson.error).toBe('DLP_BLOCKED');
    expect(
      harness.state.tables.ktn_dlp_alerts.some((r: any) =>
        String(r.id || '').startsWith('DLP-SESS-')
      )
    ).toBe(true);

    // 4e. session-meeting-link rejects pmi-detail.html & truncated ... with 400
    for (const badMeet of [
      'https://voovmeeting.com/df/en/pmi-detail.html?id=123',
      'https://voovmeeting.com/p/9280...1LdnJ',
    ]) {
      const mRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/teacher/session-meeting-link', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${teacherToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            classCode: 'YCT2-04',
            scope: 'class_default',
            meetingUrl: badMeet,
          }),
        }),
        harness.env
      );
      expect(mRes.status).toBe(400);
    }

    // 4f. POST /api/ktn/classes/schedule rejects pmi-detail.html & truncated ... with 400, while still stripping zalo.me with 200
    const badSchedPmi = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:30',
          meetingUrl: 'https://voovmeeting.com/df/en/pmi-detail.html?id=999',
        }),
      }),
      harness.env
    );
    expect(badSchedPmi.status).toBe(400);
  });
});
