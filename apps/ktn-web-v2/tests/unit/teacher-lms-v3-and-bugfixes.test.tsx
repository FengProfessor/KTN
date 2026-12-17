import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { sanitizeMeetingUrl, resolveNotificationLink } from '@/lib/utils';
import { ClassScheduleModal } from '@/features/classrooms/components/ClassScheduleModal';
import { ClassroomsPage } from '@/features/classrooms/components/ClassroomsPage';
import { HomeworkPanel } from '@/features/learning/components/HomeworkPanel';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { MessageComposer } from '@/features/chat/components/MessageComposer';
import {
  extractMeetingUrlFromText,
  resolveSessionMeetingUrl,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import { TeacherWorkspace } from '@/features/teacher/components/TeacherWorkspace';
import { TeacherHome } from '@/features/teacher/components/TeacherHome';
import { TeacherAssignHomeworkPopup } from '@/features/teacher/components/TeacherAssignHomeworkPopup';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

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
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe('KTN Teacher LMS V3 & 4 Production Bugfixes Suite', () => {
  let harness: any;
  let adminToken: string;
  let linhTeacherToken: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false });
    harness = createLocalWorkerHarness();
    adminToken = signTestSessionToken({
      id: 'ADMIN-V3',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý KTN',
      role: 'admin',
      roles: ['admin'],
    });
    linhTeacherToken = signTestSessionToken({
      id: 'GV-LINH-V3',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04'],
    });
  });

  // =========================================================================
  // BUG (a): Sanitize zalo.me & junk from meetingUrl on read, write & UI
  // =========================================================================
  it('Bug (a): sanitizeMeetingUrl, resolveNotificationLink, Worker schedule API, and ClassScheduleModal strip/reject zalo.me and junk links', async () => {
    // 1. Utility & notification link checks
    expect(sanitizeMeetingUrl('https://zalo.me/g/abcdef')).toBe('');
    expect(sanitizeMeetingUrl('https://chat.zalo.me/join/123')).toBe('');
    expect(sanitizeMeetingUrl('http://voovmeeting.com/j/123')).toBe('');
    expect(sanitizeMeetingUrl('Chờ cô gửi link')).toBe('');
    expect(sanitizeMeetingUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeMeetingUrl('https://voovmeeting.com/j/998877')).toBe('https://voovmeeting.com/j/998877');
    expect(sanitizeMeetingUrl('https://meet.google.com/xyz-abcd-efg')).toBe('https://meet.google.com/xyz-abcd-efg');

    expect(
      resolveNotificationLink(
        {
          id: 'n-zalo',
          type: 'class_schedule_reminder',
          action_url: 'https://zalo.me/g/brokenlink',
          class_code: 'YCT2-04',
        } as any,
        'student'
      )
    ).toBe('/classrooms?class=YCT2-04');

    // 2. Worker read-sanitization of legacy dirty zalo.me persisted in CLASS_SCHEDULE_CONFIG
    harness.state.tables.ktn_dlp_alerts = harness.state.tables.ktn_dlp_alerts.filter(
      (r: any) => r.id !== 'SCHED_CFG_YCT2-04'
    );
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'SCHED_CFG_YCT2-04',
      room_id: 'CLASS_SCHEDULE_CONFIG',
      sender_email: 'admin@khongtunhi.com',
      sender_name: 'YCT2-04',
      sender_role: 'admin',
      reason: 'OFFICIAL_CLASS_SCHEDULE',
      blocked_content: JSON.stringify({
        classCode: 'YCT2-04',
        daysOfWeek: [2, 5],
        startTime: '19:30',
        endTime: '20:30',
        status: 'confirmed',
        meetingUrl: 'https://zalo.me/g/legacyzalo999',
        exceptions: [],
        customSessions: [],
      }),
      created_at: new Date().toISOString(),
    });

    const getRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule?classCode=YCT2-04', {
        headers: { Authorization: `Bearer ${linhTeacherToken}` },
      }),
      harness.env
    );
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.scheduleConfig?.meetingUrl || '').toBe('');

    // 3. Worker write-sanitization strips zalo.me on POST /api/ktn/classes/schedule
    const saveRes = await harness.workerModule.fetch(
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
          meetingUrl: 'https://zalo.me/g/newbadlink',
        }),
      }),
      harness.env
    );
    expect(saveRes.status).toBe(200);
    const saveData = await saveRes.json();
    expect(saveData.scheduleConfig?.meetingUrl || '').toBe('');

    // 4. ClassScheduleModal (admin official editor) reads Array scheduleSlots cleanly AND blocks zalo.me input on save
    const onSaveSpy = vi.fn();
    render(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="admin"
        classItem={{
          id: 'YCT2-04',
          name: 'Lớp YCT2-04',
          teacher_code: 'GV-01',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: '19:30 T3 & T6',
          total_lessons: 0,
          current_lesson: 1,
          active: true,
          scheduleConfig: {
            classCode: 'YCT2-04',
            daysOfWeek: [2, 5],
            startTime: '19:30',
            endTime: '20:30',
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-01',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            scheduleSlots: [{ dayOfWeek: 2, startTime: '18:30', endTime: '19:45' }] as any,
            customSessions: [],
            exceptions: [],
            meetingUrl: 'https://zalo.me/g/dirty',
            status: 'confirmed',
          },
        }}
        teachers={[]}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSaveSpy}
      />
    );

    const urlInput = screen.getByTestId('schedule-meeting-url-input') as HTMLInputElement;
    // Legacy dirty zalo.me is cleared on open; Array slot [2] mapped properly!
    expect(urlInput.value).toBe('');
    expect((screen.getByTestId('admin-weekly-start-0') as HTMLInputElement).value).toBe('18:30');

    // Entering a zalo.me URL shows validation error and refuses submit
    fireEvent.change(urlInput, { target: { value: 'https://zalo.me/g/cannotuse' } });
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(await screen.findByTestId('schedule-modal-error')).toBeInTheDocument();
    expect(onSaveSpy).not.toHaveBeenCalled();
  });

  // =========================================================================
  // BUG (b): MessageBubble URL linkification + unblocked text copy/selection
  // =========================================================================
  it('Bug (b): MessageBubble linkifies safe URLs with target=_blank rel=noopener noreferrer and allows copy/selection/contextmenu', () => {
    renderWithQuery(
      <MessageBubble
        message={{
          id: 'MSG-LINK-1',
          room_id: 'class:YCT2-04',
          class_code: 'YCT2-04',
          sender_email: 'linh.lam@khongtunhi.com',
          sender_name: 'Cô Lâm Linh',
          sender_role: 'teacher',
          status: 'sent',
          content: 'Vào lớp theo link này nhé: https://voovmeeting.com/j/123456?pwd=9. Cảm ơn các con!',
          created_at: new Date().toISOString(),
        }}
        currentUserEmail="hoangngan@khongtunhi.com"
        canManagePin={false}
        seenCount={3}
        onReply={vi.fn()}
        onReact={vi.fn()}
        onPinMessage={vi.fn()}
        onInspectSeenBy={vi.fn()}
      />
    );

    const textEl = screen.getByTestId('chat-message-text');
    expect(textEl.className).toContain('select-text');
    expect(textEl.className).toContain('cursor-text');
    expect(textEl.className).not.toContain('-webkit-touch-callout:none');

    // Linkification leaves trailing period outside href
    const linkEl = within(textEl).getByRole('link', {
      name: 'https://voovmeeting.com/j/123456?pwd=9',
    }) as HTMLAnchorElement;
    expect(linkEl.getAttribute('href')).toBe('https://voovmeeting.com/j/123456?pwd=9');
    expect(linkEl.getAttribute('target')).toBe('_blank');
    expect(linkEl.getAttribute('rel')).toContain('noopener');
    expect(linkEl.getAttribute('rel')).toContain('noreferrer');

    // Right-click / long-press context menu MUST NOT be blocked by preventDefault()
    const ctxEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    textEl.dispatchEvent(ctxEvt);
    expect(ctxEvt.defaultPrevented).toBe(false);

    // Seen-by button stays visible across mobile + desktop (not hidden class)
    const seenBtn = screen.getByTestId('msg-action-seen-by-btn');
    expect(seenBtn.className).not.toContain('hidden');
  });

  // =========================================================================
  // BUG (c): Student Multi-File Homework Upload + Viewing ALL Attachments
  // =========================================================================
  it('Bug (c): ClassroomsPage uploads ALL selected homework files (no dropped files #2/#3) and HomeworkPanel renders every submitted attachment', async () => {
    useAuthStore.setState({
      user: {
        id: 'STU-01',
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Nguyễn Hoàng Ngân',
        role: 'student',
        roles: ['student'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3 & T6',
        total_lessons: 0,
        current_lesson: 1,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([
      {
        id: 'YCT2-04-B1',
        classCode: 'YCT2-04',
        session_num: 1,
        sessionNum: 1,
        session_title: 'Buổi 1',
        title: 'Buổi 1',
        exercises: [
          {
            id: 'EX-1',
            num: 1,
            title: 'Chụp ảnh & thu âm đọc từ mới',
            prompt: 'Nộp ảnh vở viết và file thu âm',
            type: 'mixed',
            status: 'published',
            attachments: [],
          },
        ],
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);

    const uploadFileSpy = vi
      .spyOn(ktnApi, 'uploadHomeworkFile')
      .mockImplementation(async (_file, fileName, onProgress) => {
        onProgress?.(100);
        return {
          fileUrl: `https://cdn.khongtunhi.com/hw/${encodeURIComponent(fileName)}`,
          fileType: fileName.endsWith('.mp3') ? 'audio/mpeg' : 'image/jpeg',
          size: 2048,
        };
      });
    const submitHwSpy = vi.spyOn(ktnApi, 'submitHomework').mockResolvedValue({
      syncStatus: 'local_classroom_only',
      homework: {
        id: 'HW-MULTI-1',
        student_email: 'hoangngan@khongtunhi.com',
        student_name: 'Bé Nguyễn Hoàng Ngân',
        class_code: 'YCT2-04',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 101,
        lesson_title: 'Chụp ảnh & thu âm đọc từ mới',
        file_url: 'https://cdn.khongtunhi.com/hw/trang1.jpg',
        file_type: 'image/jpeg',
        attachments: [
          { title: 'trang1.jpg', fileUrl: 'https://cdn.khongtunhi.com/hw/trang1.jpg', mediaType: 'image/jpeg', size: 1024 },
          { title: 'trang2.jpg', fileUrl: 'https://cdn.khongtunhi.com/hw/trang2.jpg', mediaType: 'image/jpeg', size: 2048 },
        ],
        status: 'pending',
        score: null,
        teacher_feedback: '',
        student_note: '',
        submitted_at: new Date().toISOString(),
      },
    });

    renderWithQuery(<ClassroomsPage />, ['/classrooms']);

    // Expand exercise drawer by clicking Nộp bài
    const openPanelBtn = await screen.findByRole('button', { name: /Nộp bài|Submit/i });
    fireEvent.click(openPanelBtn);

    const fileInput = (await screen.findByTestId('homework-file-input')) as HTMLInputElement;
    const f1 = new File(['img1'], 'trang1.jpg', { type: 'image/jpeg' });
    const f2 = new File(['img2'], 'trang2.jpg', { type: 'image/jpeg' });
    const f3 = new File(['aud3'], 'doc.mp3', { type: 'audio/mpeg' });
    fireEvent.change(fileInput, { target: { files: [f1, f2, f3] } });

    expect(await screen.findByTestId('homework-selected-file-card')).toBeInTheDocument();
    expect(screen.getByTestId('homework-selected-file-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('homework-selected-file-card-2')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('homework-submit-btn'));
    await waitFor(() => {
      expect(submitHwSpy).toHaveBeenCalledTimes(1);
    });
    expect(uploadFileSpy).toHaveBeenCalledTimes(3);
    const submitPayload = submitHwSpy.mock.calls[0][0];
    expect(submitPayload.attachments).toHaveLength(3);

    // Viewing existing submission renders EVERY attachment (not just attachments[0])
    renderWithQuery(
      <HomeworkPanel
        courseId="CLASS_YCT2-04"
        unitId="U1"
        lessonNum={101}
        lessonTitle="Buổi 1"
        classCode="YCT2-04"
        isSubmitting={false}
        existingSubmission={{
          id: 'HW-VIEW-2',
          student_email: 'hoangngan@khongtunhi.com',
          student_name: 'Bé Ngân',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 101,
          lesson_title: 'Buổi 1',
          file_url: 'https://cdn.khongtunhi.com/hw/trang1.jpg',
          file_type: 'image/jpeg',
          attachments: [
            { title: 'trang1.jpg', fileUrl: 'https://cdn.khongtunhi.com/hw/trang1.jpg', mediaType: 'image/jpeg', size: 1024 },
            { title: 'doc.mp3', fileUrl: 'https://cdn.khongtunhi.com/hw/doc.mp3', mediaType: 'audio/mpeg', size: 2048 },
          ],
          status: 'pending',
          score: null,
          teacher_feedback: '',
          student_note: '',
          submitted_at: new Date().toISOString(),
        }}
        onSubmitHomework={vi.fn()}
      />
    );
    expect(screen.getAllByTestId('homework-submitted-attachment-item')).toHaveLength(2);
  });

  // =========================================================================
  // BUG (d) + Chat Video Policy (>30MB non-blocking hint)
  // =========================================================================
  it('Bug (d) & Chat Video Policy: exception diffing, postponed+makeup slots, >1000 student pagination, explicit recipient_role, and >30MB video hint', async () => {
    // 1. Seed initial schedule with 1 existing exception
    const initSave = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          effectiveFrom: '2026-11-01',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:30',
          scheduleSlots: [
            { dayOfWeek: 2, startTime: '19:00', endTime: '20:15' },
            { dayOfWeek: 5, startTime: '19:30', endTime: '20:30' },
          ],
          meetingUrl: 'https://meet.google.com/abc-defg-hij',
          exceptions: [{ date: '2026-12-01', type: 'holiday', note: 'Nghỉ lễ cũ' }],
        }),
      }),
      harness.env
    );
    expect(initSave.status).toBe(200);
    const cancelEvtCountAfterInit = (harness.state.tables.ktn_dlp_alerts || []).filter(
      (r: any) => r.room_id === 'CLASS_SCHEDULE_EVENT' && r.reason === 'SESSION_CANCELLED'
    ).length;
    expect(cancelEvtCountAfterInit).toBe(1);

    // Assign student #1043 (beyond the old PostgREST 1,000-row limit) into YCT2-04
    const lastStu = harness.state.tables.ktn_students[harness.state.tables.ktn_students.length - 1];
    expect(lastStu).toBeTruthy();
    lastStu.class_code = 'YCT2-04';
    lastStu.aliases = ['__class:YCT2-04'];

    // Edit unrelated slot WITHOUT changing exceptions -> must emit SCHEDULE_CHANGED, NEVER re-emit SESSION_CANCELLED for old 2026-12-01 holiday!
    const noChangeSave = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          effectiveFrom: '2026-11-01',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:30',
          scheduleSlots: [
            { dayOfWeek: 2, startTime: '19:05', endTime: '20:15' },
            { dayOfWeek: 5, startTime: '19:30', endTime: '20:30' },
          ],
          exceptions: [{ date: '2026-12-01', type: 'holiday', note: 'Nghỉ lễ cũ' }],
        }),
      }),
      harness.env
    );
    expect(noChangeSave.status).toBe(200);
    expect(
      (harness.state.tables.ktn_dlp_alerts || []).filter(
        (r: any) => r.room_id === 'CLASS_SCHEDULE_EVENT' && r.reason === 'SESSION_CANCELLED'
      ).length
    ).toBe(cancelEvtCountAfterInit);

    // Emit a teacher-targeted lifecycle notification (Admin creates new class -> notifies assigned teacher)
    // Verify ktn_notifications row receives explicit recipient_role: 'teacher' (never defaults to 'student')
    const newClsRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'HSK1-T26-NEW',
          name: 'Lớp HSK1 Mới',
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          teacherCode: 'GV-KTN-08',
          schedule: '19:30 Thứ 2 & Thứ 6',
        }),
      }),
      harness.env
    );
    expect([200, 201]).toContain(newClsRes.status);
    const teacherNotifs = (harness.state.tables.ktn_notifications || []).filter(
      (n: any) =>
        String(n.recipient_email).toLowerCase() === 'linh.lam@khongtunhi.com' &&
        n.type === 'class_created'
    );
    expect(teacherNotifs.length).toBeGreaterThanOrEqual(1);
    expect(teacherNotifs[0].recipient_role).toBe('teacher');

    // Trigger schedule reminders 25 minutes before a Tuesday 19:00 slot session (VN time 2026-11-24T18:35:00+07:00)
    // Verify student #1043 (>1000 offset) ALSO receives the reminder log!
    const remRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/schedule/run-reminders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          nowIso: '2026-11-24T18:35:00+07:00',
        }),
      }),
      harness.env
    );
    expect(remRes.status).toBe(200);
    const expectedRemKey = `REMIND_YCT2-04_2026-11-24_1905_30_${String(lastStu.email).toLowerCase()}`;
    const lastStuRemLog = (harness.state.tables.ktn_dlp_alerts || []).find(
      (r: any) => r.room_id === 'CLASS_REMINDER_LOG' && r.id === expectedRemKey
    );
    expect(lastStuRemLog).toBeTruthy();

    // Add postponed exception WITH makeupDate/makeupTime -> computeUpcomingClassSessions emits makeup session!
    const makeupDayYmd = new Date(Date.now() + 5 * 86400 * 1000 + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const postponedDayYmd = new Date(Date.now() + 4 * 86400 * 1000 + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const makeupRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          effectiveFrom: '2026-11-01',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:30',
          exceptions: [
            { date: '2026-12-01', type: 'holiday', note: 'Nghỉ lễ cũ' },
            {
              date: postponedDayYmd,
              type: 'postponed',
              status: 'postponed',
              makeupDate: makeupDayYmd,
              makeupTime: '18:30',
              note: 'Chuyển sang buổi học bù',
            },
          ],
        }),
      }),
      harness.env
    );
    const makeupData = await makeupRes.json();
    const makeupSlot = (makeupData.upcomingSessions || []).find(
      (s: any) => (s.date === makeupDayYmd || s.sessionDate === makeupDayYmd) && s.isMakeup
    );
    expect(makeupSlot).toBeTruthy();
    expect(makeupSlot.startTime).toBe('18:30');

    // 2. Chat Video Policy: 45MB video allowed (not blocked) with non-blocking >30MB hint
    renderWithQuery(
      <MessageComposer
        roomId="class:YCT2-04"
        classCode="YCT2-04"
        replyingTo={null}
        isSending={false}
        onClearReply={vi.fn()}
        onSend={vi.fn()}
      />
    );
    const chatFileInput = screen.getByTestId('chat-file-input') as HTMLInputElement;
    const largeVid = new File(['vid'], 'chua-bai-45mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(largeVid, 'size', { value: 45 * 1024 * 1024 });
    fireEvent.change(chatFileInput, { target: { files: [largeVid] } });
    expect(await screen.findByTestId('chat-large-video-hint')).toBeInTheDocument();
    expect((screen.getByTestId('chat-send-btn') as HTMLButtonElement).disabled).toBe(false);
  });

  // =========================================================================
  // TEACHER LMS V3: Strict +1, No /25 cap, Postpone chat sync, Att policy, Remind & Offline Grade, BFF Sheet UI
  // =========================================================================
  it('Teacher LMS V3 Backend & UI: strict +1 current_lesson, >25 sessions, postpone notifications+chat, absent/late-only push, remind & offline grade', async () => {
    // 1. Set arbitrary starting session > 25 (session 32)
    const anchorRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({ classCode: 'YCT2-04', action: 'set_current_lesson', sessionNum: 32 }),
      }),
      harness.env
    );
    expect(anchorRes.status).toBe(200);
    expect((await anchorRes.json()).currentLesson).toBe(32);

    // 2. Postpone without reason -> 400
    const badPostpone = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({ classCode: 'YCT2-04', action: 'postponed', sessionNum: 32 }),
      }),
      harness.env
    );
    expect(badPostpone.status).toBe(400);

    // 3. Postpone WITH reason & makeup -> preserves currentLesson=32, sends session_cancelled + class chat notice
    const okPostpone = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-23T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          action: 'postponed',
          sessionNum: 32,
          sessionDate: '2026-11-24',
          postponeReason: 'Cô đi công tác',
          makeupDate: '2026-11-26',
          makeupTime: '19:00',
        }),
      }),
      harness.env
    );
    expect(okPostpone.status).toBe(200);
    const okPostponeData = await okPostpone.json();
    expect(okPostponeData.currentLesson).toBe(32);
    expect(okPostponeData.sessionItem?.status).toBe('postponed');
    expect(
      harness.state.tables.ktn_messages.some(
        (m: any) =>
          String(m.class_code).toUpperCase() === 'YCT2-04' &&
          String(m.content).includes('Cô đi công tác')
      )
    ).toBe(true);
    expect(
      harness.state.tables.ktn_notifications.some(
        (n: any) => n.type === 'session_cancelled' && n.recipient_role === 'student'
      )
    ).toBe(true);

    // 4. Mark "Đã dạy" -> advances current_lesson = old + 1 = 33
    const taughtRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          action: 'taught',
          sessionNum: 32,
          sessionDate: '2026-11-24',
        }),
      }),
      harness.env
    );
    expect(taughtRes.status).toBe(200);
    expect((await taughtRes.json()).currentLesson).toBe(33);

    // 5. Attendance Push Policy: present & excused produce ZERO attendance_alert; absent/late DO emit attendance_alert
    const beforeAttAlerts = harness.state.tables.ktn_notifications.filter(
      (n: any) => n.type === 'attendance_alert'
    ).length;
    await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/attendance', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 32,
          date: '2026-11-24',
          records: [
            { studentEmail: 'hoangngan@khongtunhi.com', studentName: 'Bé Ngân', status: 'present' },
            { studentEmail: 'an@khongtunhi.com', studentName: 'Bé An', status: 'absent_excused' },
          ],
        }),
      }),
      harness.env
    );
    expect(
      harness.state.tables.ktn_notifications.filter((n: any) => n.type === 'attendance_alert').length
    ).toBe(beforeAttAlerts);

    await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/attendance', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 32,
          date: '2026-11-24',
          records: [
            { studentEmail: 'hoangngan@khongtunhi.com', studentName: 'Bé Ngân', status: 'absent_unexcused' },
          ],
        }),
      }),
      harness.env
    );
    const afterAbsentAlerts = harness.state.tables.ktn_notifications.filter(
      (n: any) =>
        n.type === 'attendance_alert' &&
        String(n.recipient_email).toLowerCase() === 'hoangngan@khongtunhi.com'
    );
    expect(afterAbsentAlerts.length).toBeGreaterThanOrEqual(1);
    expect(afterAbsentAlerts[0].recipient_role).toBe('student');

    // 6. Save BTVN >25 (session 32) with summary card -> auto posts to chat, remind endpoint sends homework_reminder, and offline_graded creates & grades row
    const saveSessRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 32,
          title: 'BTVN Buổi 32',
          summary: 'Luyện đọc đoạn 3',
          postToClassChat: true,
          exercises: [
            {
              id: 'YCT2-04-B32-E1',
              num: 1,
              title: 'BTVN Buổi 32',
              prompt: 'Luyện đọc đoạn 3',
              type: 'mixed',
              status: 'published',
              attachments: [],
            },
          ],
        }),
      }),
      harness.env
    );
    expect(saveSessRes.status).toBe(200);
    expect(
      harness.state.tables.ktn_messages.some(
        (m: any) =>
          String(m.class_code).toUpperCase() === 'YCT2-04' &&
          String(m.content).includes('Buổi 32')
      )
    ).toBe(true);

    const remindRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/homeworks/remind', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 32,
          studentEmail: 'hoangngan@khongtunhi.com',
          homeworkTitle: 'BTVN Buổi 32',
        }),
      }),
      harness.env
    );
    expect(remindRes.status).toBe(200);
    expect(
      harness.state.tables.ktn_notifications.some(
        (n: any) =>
          n.type === 'homework_reminder' &&
          String(n.recipient_email).toLowerCase() === 'hoangngan@khongtunhi.com'
      )
    ).toBe(true);

    const offlineGradeRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/homeworks/grade', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          submissionMode: 'offline_graded',
          classCode: 'YCT2-04',
          sessionNum: 32,
          studentEmail: 'hoangngan@khongtunhi.com',
          studentName: 'Bé Nguyễn Hoàng Ngân',
          status: 'graded',
          score: 9.5,
          teacherFeedback: 'Làm tốt trên lớp!',
        }),
      }),
      harness.env
    );
    expect(offlineGradeRes.status).toBe(200);
    const offlineData = await offlineGradeRes.json();
    expect(offlineData.homework?.status).toBe('graded');
    expect(offlineData.homework?.score).toBe(9.5);
    expect(offlineData.homework?.lesson_num).toBe(3201);
    expect(offlineData.homework?.course_id).toBe('CLASS_YCT2-04');

    // Updating recordingUrl on same session must produce a distinct clientMessageId and post updated chat summary card
    const updateRecRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 32,
          title: 'BTVN Buổi 32',
          summary: 'Luyện đọc đoạn 3',
          recordingUrl: 'https://drive.google.com/file/d/replay-32/view',
          postToClassChat: true,
          exercises: [
            {
              id: 'YCT2-04-B32-E1',
              num: 1,
              title: 'BTVN Buổi 32',
              prompt: 'Luyện đọc đoạn 3',
              type: 'mixed',
              status: 'published',
              attachments: [],
            },
          ],
        }),
      }),
      harness.env
    );
    expect(updateRecRes.status).toBe(200);
    const updateRecData = await updateRecRes.json();
    expect(updateRecData.chatSummaryMessage?.content || '').toContain('drive.google.com');

    // Invalid sessionNum (< 1) on /api/ktn/class-sessions must fail cleanly with 400 (no silent default to 1)
    const badSessRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/class-sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          sessionNum: 0,
          title: 'Invalid',
          exercises: [],
        }),
      }),
      harness.env
    );
    expect(badSessRes.status).toBe(400);

    // 7. BFF sheet endpoint enforces RBAC & returns sheet payload
    const forbiddenSheet = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/class-sheet?classCode=CAP2-UNASSIGNED', {
        headers: { Authorization: `Bearer ${linhTeacherToken}` },
      }),
      harness.env
    );
    expect(forbiddenSheet.status).toBe(403);

    const okSheetRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/class-sheet?classCode=YCT2-04', {
        headers: { Authorization: `Bearer ${linhTeacherToken}` },
      }),
      harness.env
    );
    expect(okSheetRes.status).toBe(200);
    const okSheetData = await okSheetRes.json();
    expect(okSheetData.ok).toBe(true);
    expect(Array.isArray(okSheetData.students)).toBe(true);
    expect(okSheetData.sessions.some((s: any) => Number(s.session_num) === 32)).toBe(true);

    // 8. Interactive TeacherWorkspace Google Sheet UI: 4-button attendance mini-menu & unsubmitted Xám -> Offline Grade
    useAuthStore.setState({
      user: {
        id: 'GV-LINH-V3',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: 0,
        current_lesson: 32,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: 0,
        current_lesson: 32,
        active: true,
      },
      students: [
        {
          code: 'HS-01',
          name: 'Bé Hoàng Ngân',
          email: 'hoangngan@khongtunhi.com',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
      ],
      sessions: [
        {
          id: 'YCT2-04-B32',
          classCode: 'YCT2-04',
          session_num: 32,
          sessionNum: 32,
          session_title: 'BTVN Buổi 32',
          title: 'BTVN Buổi 32',
          exercises: [
            { id: 'EX-32', num: 1, title: 'BTVN Buổi 32', prompt: 'Đọc bài', type: 'mixed', status: 'published' },
          ],
        },
      ],
      attendance: [],
      homeworks: [],
    });

    const attSpy = vi.spyOn(ktnApi, 'saveAttendance').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sessionNum: 32,
      records: [],
    } as any);
    const remindUiSpy = vi.spyOn(ktnApi, 'remindHomework').mockResolvedValue({
      ok: true,
      remindedCount: 1,
    });
    const gradeUiSpy = vi.spyOn(ktnApi, 'gradeHomework').mockResolvedValue({
      syncStatus: 'synced',
      homework: {
        id: 'HW-OFF-32',
        student_email: 'hoangngan@khongtunhi.com',
        student_name: 'Bé Hoàng Ngân',
        class_code: 'YCT2-04',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 3201,
        lesson_title: 'BTVN Buổi 32',
        file_url: '',
        file_type: 'offline',
        attachments: [],
        status: 'graded',
        score: 9,
        teacher_feedback: 'Làm offline rất tốt',
        submitted_at: new Date().toISOString(),
      },
    });

    renderWithQuery(<TeacherWorkspace />, ['/teacher?class=YCT2-04']);

    // Every click on attendance cell opens 4-button menu -> auto-saves immediately
    const attCell = await screen.findByTestId('sheet-att-cell-hoangngan@khongtunhi.com-S32');
    fireEvent.click(attCell);
    expect(await screen.findByTestId('att-cell-menu')).toBeInTheDocument();
    expect(screen.getByTestId('att-menu-btn-present')).toBeInTheDocument();
    expect(screen.getByTestId('att-menu-btn-late')).toBeInTheDocument();
    expect(screen.getByTestId('att-menu-btn-absent_excused')).toBeInTheDocument();
    expect(screen.getByTestId('att-menu-btn-absent_unexcused')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('att-menu-btn-absent_unexcused'));
    await waitFor(() => {
      expect(attSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 32,
          records: [expect.objectContaining({ studentEmail: 'hoangngan@khongtunhi.com', status: 'absent_unexcused' })],
        })
      );
    });

    // Click Xám (unsubmitted) BTVN cell -> Nhắc nộp bài + Ghi nhận làm ngoại tuyến
    const hwCell = await screen.findByTestId('sheet-hw-cell-hoangngan@khongtunhi.com-S32');
    expect(hwCell).toHaveAttribute('data-status', 'unsubmitted');
    fireEvent.click(hwCell);
    expect(await screen.findByTestId('grading-popup-unsubmitted-view')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('remind-unsubmitted-hw-btn'));
    await waitFor(() => {
      expect(remindUiSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 32,
          studentEmail: 'hoangngan@khongtunhi.com',
        })
      );
    });

    // Click "Ghi nhận làm ngoại tuyến" -> grades directly via offline_graded
    fireEvent.click(screen.getByTestId('record-offline-hw-btn'));
    expect(await screen.findByTestId('teacher-grading-form')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('teacher-score-pill-9'));
    fireEvent.click(screen.getByTestId('teacher-save-grade-btn'));
    await waitFor(() => {
      expect(gradeUiSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          submissionMode: 'offline_graded',
          allowOfflineUpsert: true,
          classCode: 'YCT2-04',
          lessonNum: 3201,
          studentEmail: 'hoangngan@khongtunhi.com',
          score: 9,
          status: 'graded',
        })
      );
    });
  });

  it('9. SW zalo.me block & deep links, ?session=19 column focus, TeacherHome hover + unset session guard, and replay URL zalo.me guard', async () => {
    // 1. SW resolveSwColdOpenUrl sync check + zalo.me rejection + homework_submitted class/session deep-link
    const swPath = path.resolve(__dirname, '../../../../sw.js');
    const publicSwPath = path.resolve(__dirname, '../../public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf8');
    const publicSwSource = fs.readFileSync(publicSwPath, 'utf8');
    expect(publicSwSource).toBe(swSource);

    const fnStart = swSource.indexOf('function resolveSwColdOpenUrl(data)');
    const fnEnd = swSource.indexOf('// 4. Khi người dùng chạm vào thông báo');
    const resolveSwColdOpenUrl = new Function(
      'data',
      `${swSource.slice(fnStart, fnEnd)}\nreturn resolveSwColdOpenUrl(data);`
    ) as (data: Record<string, unknown>) => string;

    expect(
      resolveSwColdOpenUrl({
        url: 'https://zalo.me/g/dirtyclass',
        eventType: 'class_reminder',
        classCode: 'YCT2-04',
      })
    ).toBe('/custom-page/so-lien-lac-test#/classrooms?class=YCT2-04');

    expect(
      resolveSwColdOpenUrl({
        eventType: 'homework_submitted',
        classCode: 'YCT2-04',
        sessionNum: 19,
        homeworkId: 'HW-19',
      })
    ).toBe('/custom-page/so-lien-lac-test#/teacher?class=YCT2-04&session=19&hwId=HW-19');

    // 2. ?session=19 deep-link reveals and highlights column 19 even before session 19 has rows
    useAuthStore.setState({
      user: {
        id: 'GV-LINH-V3',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: null,
        current_lesson: 0,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'YCT2-04',
          daysOfWeek: [new Date(Date.now() + 7 * 3600 * 1000).getUTCDay()],
          startTime: '19:00',
          endTime: '20:30',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-01-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: null,
        current_lesson: 0,
        active: true,
      },
      students: [
        {
          code: 'HS-01',
          name: 'Bé Hoàng Ngân',
          email: 'hoangngan@khongtunhi.com',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
      ],
      sessions: [],
      attendance: [],
      homeworks: [],
    });

    const { unmount: unmountWs } = renderWithQuery(<TeacherWorkspace />, [
      '/teacher?class=YCT2-04&session=19',
    ]);
    const header19 = await screen.findByTestId('sheet-session-header-19');
    expect(header19).toHaveAttribute('data-focused', 'true');
    unmountWs();

    // 3. TeacherHome hover/click popover + unset session # (0) blocks clicking "Đã dạy" instead of silently sending 1
    const classActionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sessionNum: 19,
      current_lesson: 20,
      currentLesson: 20,
      action: 'taught',
    } as any);
    const { unmount: unmountHome } = renderWithQuery(<TeacherHome />);
    const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const calBlock = await screen.findByTestId(`calendar-block-YCT2-04-${todayStr}`);
    expect(calBlock).not.toHaveTextContent('Buổi 1');

    // Hovering opens popover
    fireEvent.mouseEnter(calBlock);
    expect(await screen.findByTestId('calendar-session-popover')).toBeInTheDocument();

    // Clicking "Đã dạy" while session # is unset must show validation error and NOT call API with sessionNum=1
    fireEvent.click(screen.getByTestId('calendar-action-taught-btn'));
    expect(await screen.findByTestId('calendar-popover-error')).toBeInTheDocument();
    expect(classActionSpy).not.toHaveBeenCalled();

    // Clicking outside closes popover cleanly
    fireEvent.mouseDown(document.body);
    await waitFor(() => {
      expect(screen.queryByTestId('calendar-session-popover')).not.toBeInTheDocument();
    });
    unmountHome();

    // 4. TeacherAssignHomeworkPopup rejects zalo.me replay URL
    const saveSessionSpy = vi.spyOn(ktnApi, 'saveClassSession');
    renderWithQuery(
      <TeacherAssignHomeworkPopup
        open={true}
        onClose={vi.fn()}
        classCode="YCT2-04"
        sessionNum={19}
        existingSession={null}
      />
    );
    fireEvent.change(screen.getByTestId('assign-hw-prompt-input'), {
      target: { value: 'Đọc lại bài 19' },
    });
    fireEvent.change(screen.getByTestId('assign-hw-recording-url-input'), {
      target: { value: 'https://zalo.me/v/badreplay' },
    });
    fireEvent.click(screen.getByTestId('assign-hw-submit-btn'));
    expect(await screen.findByTestId('teacher-attachment-error')).toBeInTheDocument();
    expect(saveSessionSpy).not.toHaveBeenCalled();
  });

  it('10. Switching classes in TeacherWorkspace clears stale ?session= / ?sessionNum= / ?hwId= URL params', async () => {
    function LocationProbe() {
      const loc = useLocation();
      return <div data-testid="ws-location-probe">{loc.pathname + loc.search}</div>;
    }

    useAuthStore.setState({
      user: {
        id: 'GV-LINH-MULTI',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'HSK-N07',
        assignedClasses: ['HSK-N07', 'YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'HSK-N07',
        name: 'HSK N07',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:00 T2-T4',
        total_lessons: null,
        current_lesson: 0,
        active: true,
      },
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: null,
        current_lesson: 0,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockImplementation(async (classCode: string) => ({
      ok: true,
      classCode,
      classInfo: {
        id: classCode,
        name: classCode,
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30',
        total_lessons: null,
        current_lesson: 0,
        active: true,
      },
      students: [
        {
          code: 'HS-01',
          name: 'Bé Hoàng Ngân',
          email: 'hoangngan@khongtunhi.com',
          class_code: classCode,
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
      ],
      sessions: [],
      attendance: [],
      homeworks: [],
    }));

    renderWithQuery(
      <>
        <TeacherWorkspace />
        <LocationProbe />
      </>,
      ['/teacher?class=HSK-N07&session=19']
    );

    const header19 = await screen.findByTestId('sheet-session-header-19');
    expect(header19).toHaveAttribute('data-focused', 'true');
    expect(screen.getByTestId('ws-location-probe')).toHaveTextContent(
      '/teacher?class=HSK-N07&session=19'
    );

    // Switch to YCT2-04 via sidebar -> ?session=19 must be cleared and NOT injected into YCT2-04
    fireEvent.click(await screen.findByTestId('class-sidebar-item-YCT2-04'));
    await waitFor(() => {
      expect(screen.getByTestId('ws-location-probe')).toHaveTextContent('/teacher?class=YCT2-04');
    });
    expect(screen.getByTestId('ws-location-probe').textContent).not.toContain('session=');
    await screen.findByTestId('sheet-empty-sessions-state');
    expect(screen.queryByTestId('sheet-session-header-19')).not.toBeInTheDocument();

    // Also verify mobile chip switching clears ?sessionNum= and ?hwId=
    renderWithQuery(
      <>
        <TeacherWorkspace />
        <LocationProbe />
      </>,
      ['/teacher?classCode=YCT2-04&sessionNum=22&hwId=HW-22']
    );
    const header22 = await screen.findByTestId('sheet-session-header-22');
    expect(header22).toHaveAttribute('data-focused', 'true');
    const chipHsk = (await screen.findAllByTestId('class-chip-HSK-N07')).pop()!;
    fireEvent.click(chipHsk);
    await waitFor(() => {
      const probes = screen.getAllByTestId('ws-location-probe');
      const lastProbe = probes[probes.length - 1];
      expect(lastProbe).toHaveTextContent('/teacher?class=HSK-N07');
      expect(lastProbe.textContent).not.toContain('sessionNum=');
      expect(lastProbe.textContent).not.toContain('hwId=');
      expect(lastProbe.textContent).not.toContain('classCode=');
    });
  });

  it('11. StudentHoverCard dismisses on desktop hover-out, stays open while hovering card, persists when click-pinned, and uses valid Tailwind v3 classes', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-LINH-HOVER',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: null,
        current_lesson: 5,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30 T3-T6',
        total_lessons: null,
        current_lesson: 5,
        active: true,
      },
      students: [
        {
          code: 'HS-01',
          name: 'Bé Hoàng Ngân',
          email: 'hoangngan@khongtunhi.com',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
          parent_phone: '0912345678',
        },
      ],
      sessions: [
        {
          id: 'YCT2-04-B5',
          classCode: 'YCT2-04',
          session_num: 5,
          sessionNum: 5,
          session_title: 'Buổi 5',
          title: 'Buổi 5',
          status: 'taught',
          exercises: [],
        },
      ],
      attendance: [],
      homeworks: [],
    });

    renderWithQuery(<TeacherWorkspace />, ['/teacher?class=YCT2-04']);

    const studentCell = await screen.findByTestId('sheet-student-cell-hoangngan@khongtunhi.com');
    const studentNameBtn = screen.getByTestId('sheet-student-name-hoangngan@khongtunhi.com');

    // Verify no invalid Tailwind v3 classes remain in rendered Teacher V3 DOM
    expect(document.body.innerHTML).not.toContain('py-0.2');
    expect(document.body.innerHTML).not.toContain('w-68');

    vi.useFakeTimers();
    try {
      // 1. Hovering student cell opens card unpinned with valid w-72 class
      fireEvent.mouseEnter(studentCell);
      const card = screen.getByTestId('student-hover-card');
      expect(card).toBeInTheDocument();
      expect(card.className).toContain('w-72');
      expect(card.className).not.toContain('w-68');

      // 2. Moving mouse off cell onto StudentHoverCard cancels close timer and keeps card open
      fireEvent.mouseLeave(studentCell);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      fireEvent.mouseEnter(card);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getByTestId('student-hover-card')).toBeInTheDocument();

      // 3. Moving mouse out of StudentHoverCard schedules close and dismisses unpinned card
      fireEvent.mouseLeave(card);
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.queryByTestId('student-hover-card')).not.toBeInTheDocument();

      // 4. Hovering cell then moving directly onto grid cells dismisses after hover timer
      fireEvent.mouseEnter(studentCell);
      expect(screen.getByTestId('student-hover-card')).toBeInTheDocument();
      fireEvent.mouseLeave(studentCell);
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(screen.queryByTestId('student-hover-card')).not.toBeInTheDocument();

      // 5. Hovering cell then clicking name pins card so mouseLeave does NOT close it
      fireEvent.mouseEnter(studentCell);
      expect(screen.getByTestId('student-hover-card')).toBeInTheDocument();
      fireEvent.click(studentNameBtn);
      expect(screen.getByTestId('student-hover-card')).toBeInTheDocument();

      fireEvent.mouseLeave(studentCell);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      const pinnedCard = screen.getByTestId('student-hover-card');
      expect(pinnedCard).toBeInTheDocument();

      // Hovering & leaving pinned card itself also preserves pinned persistence
      fireEvent.mouseEnter(pinnedCard);
      fireEvent.mouseLeave(pinnedCard);
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getByTestId('student-hover-card')).toBeInTheDocument();

      // 6. Clicking pinned student name again toggles card closed
      fireEvent.click(studentNameBtn);
      expect(screen.queryByTestId('student-hover-card')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('12. TeacherHome in React.StrictMode handles mouseEnter + click on calendar block without Maximum update depth crash', async () => {
    const todayDow = new Date(Date.now() + 7 * 3600 * 1000).getUTCDay();
    const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    useAuthStore.setState({
      user: {
        id: 'GV-STRICT',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30',
        total_lessons: null,
        current_lesson: 18,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'YCT2-04',
          daysOfWeek: [todayDow],
          startTime: '19:30',
          endTime: '20:45',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-01-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);

    renderWithQuery(
      <React.StrictMode>
        <TeacherHome />
      </React.StrictMode>
    );

    const blk = await screen.findByTestId(`calendar-block-YCT2-04-${todayStr}`);
    // Real browsers dispatch mouseEnter immediately followed by click before paint
    act(() => {
      fireEvent.mouseEnter(blk);
      fireEvent.click(blk);
    });

    const pop = await screen.findByTestId('calendar-session-popover');
    expect(pop).toBeInTheDocument();
    expect(pop.className).toContain('!mt-0');
    expect((screen.getByTestId('calendar-anchor-session-input') as HTMLInputElement).value).toBe('18');
  });

  it('13. TeacherGradingPopup Save & Next advances to the next student instead of staying stuck on current student', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-NEXT',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30',
        total_lessons: null,
        current_lesson: 5,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'YCT2-04',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Lâm Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:30',
        total_lessons: null,
        current_lesson: 5,
        active: true,
      },
      students: [
        {
          code: 'HS-01',
          name: 'Nguyễn An',
          email: 'an@khongtunhi.com',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
        {
          code: 'HS-02',
          name: 'Trần Bình',
          email: 'binh@khongtunhi.com',
          class_code: 'YCT2-04',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
      ],
      sessions: [
        {
          id: 'YCT2-04-B5',
          classCode: 'YCT2-04',
          session_num: 5,
          sessionNum: 5,
          session_title: 'BTVN Buổi 5',
          title: 'BTVN Buổi 5',
          exercises: [{ id: 'EX-5', num: 1, title: 'BTVN Buổi 5', prompt: 'Đọc bài', type: 'mixed', status: 'published' }],
        },
      ],
      attendance: [],
      homeworks: [
        {
          id: 'HW-AN-5',
          student_email: 'an@khongtunhi.com',
          student_name: 'Nguyễn An',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 501,
          lesson_title: 'BTVN Buổi 5',
          file_url: 'https://cdn.example.com/an.mp3',
          file_type: 'audio/mpeg',
          attachments: [],
          status: 'pending',
          score: null,
          teacher_feedback: '',
          submitted_at: new Date().toISOString(),
        },
        {
          id: 'HW-BINH-5',
          student_email: 'binh@khongtunhi.com',
          student_name: 'Trần Bình',
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          lesson_num: 501,
          lesson_title: 'BTVN Buổi 5',
          file_url: 'https://cdn.example.com/binh.mp3',
          file_type: 'audio/mpeg',
          attachments: [],
          status: 'pending',
          score: null,
          teacher_feedback: '',
          submitted_at: new Date().toISOString(),
        },
      ],
    });
    const gradeSpy = vi.spyOn(ktnApi, 'gradeHomework').mockResolvedValue({
      syncStatus: 'synced',
      homework: {
        id: 'HW-AN-5',
        student_email: 'an@khongtunhi.com',
        student_name: 'Nguyễn An',
        class_code: 'YCT2-04',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 501,
        lesson_title: 'BTVN Buổi 5',
        file_url: '',
        file_type: 'audio/mpeg',
        attachments: [],
        status: 'graded',
        score: 9,
        teacher_feedback: 'Tốt',
        submitted_at: new Date().toISOString(),
      },
    });

    renderWithQuery(<TeacherWorkspace />, ['/teacher?class=YCT2-04']);

    fireEvent.click(await screen.findByTestId('sheet-hw-cell-an@khongtunhi.com-S5'));
    const popup = await screen.findByTestId('teacher-grading-popup');
    expect(popup).toHaveTextContent('Nguyễn An');

    fireEvent.click(screen.getByTestId('teacher-score-pill-9'));
    fireEvent.click(screen.getByTestId('teacher-save-and-next-btn'));

    await waitFor(() => {
      expect(gradeSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('teacher-grading-popup')).toHaveTextContent('Trần Bình');
    });
  });

  it('14. Pinned StudentHoverCard resists diagonal hover across another row, and ?session= scrollIntoView fires once without re-scrolling on attendance edits', async () => {
    const scrollIntoViewMock = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      useAuthStore.setState({
        user: {
          id: 'GV-MULTI-STU',
          email: 'linh.lam@khongtunhi.com',
          name: 'Cô Lâm Linh',
          role: 'teacher',
          roles: ['teacher'],
          classCode: 'YCT2-04',
          assignedClasses: ['YCT2-04'],
          hasLiveClass: true,
          hasOnlineCourses: false,
          onlineCourses: [],
        },
      });
      vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
        {
          id: 'YCT2-04',
          name: 'YCT2-04',
          teacher_code: 'GV-01',
          teacher_name: 'Cô Lâm Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: '19:30',
          total_lessons: null,
          current_lesson: 19,
          active: true,
        },
      ]);
      vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'saveAttendance').mockResolvedValue({ ok: true, classCode: 'YCT2-04', sessionNum: 1, records: [] } as any);
      vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
        ok: true,
        classCode: 'YCT2-04',
        classInfo: {
          id: 'YCT2-04',
          name: 'YCT2-04',
          teacher_code: 'GV-01',
          teacher_name: 'Cô Lâm Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: '19:30',
          total_lessons: null,
          current_lesson: 19,
          active: true,
        },
        students: [
          {
            code: 'HS-01',
            name: 'Nguyễn An',
            email: 'an@khongtunhi.com',
            class_code: 'YCT2-04',
            has_live_class: true,
            has_online_courses: false,
            online_courses: [],
            studentCase: 'sll_only',
          },
          {
            code: 'HS-02',
            name: 'Trần Bình',
            email: 'binh@khongtunhi.com',
            class_code: 'YCT2-04',
            has_live_class: true,
            has_online_courses: false,
            online_courses: [],
            studentCase: 'sll_only',
          },
        ],
        sessions: [
          { id: 'YCT2-04-B1', classCode: 'YCT2-04', session_num: 1, sessionNum: 1, session_title: 'Buổi 1', title: 'Buổi 1', exercises: [] },
        ],
        attendance: [],
        homeworks: [],
      });

      renderWithQuery(<TeacherWorkspace />, ['/teacher?class=YCT2-04&session=19']);

      await screen.findByTestId('sheet-session-header-19');
      await waitFor(() => {
        expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      });

      // Click pin Student 1 -> hovering Student 2's row must NOT steal pinned card
      fireEvent.click(screen.getByTestId('sheet-student-name-an@khongtunhi.com'));
      const card = screen.getByTestId('student-hover-card');
      expect(card).toHaveTextContent('Nguyễn An');
      expect(card.className).toContain('!mt-0');

      fireEvent.mouseEnter(screen.getByTestId('sheet-student-cell-binh@khongtunhi.com'));
      expect(screen.getByTestId('student-hover-card')).toHaveTextContent('Nguyễn An');

      // Clicking Student 2 explicitly switches pin to Student 2
      fireEvent.click(screen.getByTestId('sheet-student-name-binh@khongtunhi.com'));
      expect(screen.getByTestId('student-hover-card')).toHaveTextContent('Trần Bình');

      // Marking attendance in Session 1 must NOT re-trigger scrollIntoView back to Session 19
      fireEvent.click(screen.getByTestId('sheet-att-cell-an@khongtunhi.com-S1'));
      fireEvent.click(await screen.findByTestId('att-menu-btn-present'));
      await waitFor(() => {
        expect(screen.getByTestId('sheet-att-cell-an@khongtunhi.com-S1')).toHaveTextContent('Có');
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it('15. Per-session meeting links: Worker API validation, __NONE__ suppression, student PII strip & idempotent T-30m Class Chat auto-post', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = signTestSessionToken({
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý KTN',
      role: 'admin',
      roles: ['admin'],
    });
    const linhTeacherToken = signTestSessionToken({
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      classCode: 'YCT2-04',
      assignedClasses: ['YCT2-04'],
    });
    const otherTeacherToken = signTestSessionToken({
      email: 'gv.khac@khongtunhi.com',
      name: 'Cô Khác',
      role: 'teacher',
      roles: ['teacher'],
      classCode: 'HSK1-01',
      assignedClasses: ['HSK1-01'],
    });
    const studentToken = signTestSessionToken({
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04'],
    });

    // Confirm YCT2-04 schedule (Tue & Fri 19:30-20:30, class default Meet)
    const schedRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:30',
          meetingUrl: 'https://meet.google.com/default-yct2',
        }),
      }),
      harness.env
    );
    expect(schedRes.status).toBe(200);

    // 1. Unassigned teacher -> 403
    const forbiddenRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-meeting-link', {
        method: 'POST',
        headers: { Authorization: `Bearer ${otherTeacherToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          dateStr: '2026-12-15',
          startTime: '19:30',
          meetingUrl: 'https://voovmeeting.com/j/111222',
          scope: 'session',
          mode: 'set',
        }),
      }),
      harness.env
    );
    expect(forbiddenRes.status).toBe(403);

    // 2. Invalid / zalo.me URL -> 400 (never silently swallowed)
    const badUrlRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-meeting-link', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          dateStr: '2026-12-15',
          startTime: '19:30',
          meetingUrl: 'https://zalo.me/g/badlink',
          scope: 'session',
          mode: 'set',
        }),
      }),
      harness.env
    );
    expect(badUrlRes.status).toBe(400);

    // 3. Assigned teacher attaches session-specific Zoom link for 2026-12-15
    const setRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-meeting-link', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          dateStr: '2026-12-15',
          startTime: '19:30',
          meetingUrl: 'https://us02web.zoom.us/j/888999000',
          scope: 'session',
          mode: 'set',
        }),
      }),
      harness.env
    );
    expect(setRes.status).toBe(200);
    const setData = await setRes.json();
    expect(setData.scheduleConfig?.lastMeetingUrl).toBe('https://us02web.zoom.us/j/888999000');
    expect(setData.scheduleConfig?.sessionMeetingUrls?.['2026-12-15|19:30']).toBe(
      'https://us02web.zoom.us/j/888999000'
    );

    // 4. Student GET /api/ktn/classes sees per-session link on upcomingSessions, NEVER sees lastMeetingUrl
    const stuClassesRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes', {
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      harness.env
    );
    expect(stuClassesRes.status).toBe(200);
    const stuClassesData = await stuClassesRes.json();
    const yctCls = (stuClassesData.classes || []).find((c: any) => c.id === 'YCT2-04');
    expect(yctCls).toBeTruthy();
    expect(yctCls.scheduleConfig?.lastMeetingUrl).toBeUndefined();
    expect(yctCls.scheduleConfig?.sessionMeetingUrls?.['2026-12-15|19:30']).toBe(
      'https://us02web.zoom.us/j/888999000'
    );

    // 5. T-30m reminder tick (2026-12-15T19:00:00+07:00) uses per-session Zoom link & auto-posts to Class Chat ONCE
    const rem1Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/schedule/run-reminders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          nowIso: '2026-12-15T19:00:00+07:00',
        }),
      }),
      harness.env
    );
    expect(rem1Res.status).toBe(200);
    const rem1Data = await rem1Res.json();
    expect(rem1Data.chatLinksPostedCount).toBe(1);
    expect(rem1Data.dispatchedReminders?.[0]?.actionUrl).toBe('https://us02web.zoom.us/j/888999000');
    const autoChatMsgs = (harness.state.tables.ktn_messages || []).filter(
      (m: any) =>
        String(m.class_code || m.room_id).toUpperCase() === 'YCT2-04' &&
        String(m.content).includes('https://us02web.zoom.us/j/888999000')
    );
    expect(autoChatMsgs.length).toBe(1);

    // 6. Second T-25m cron tick MUST stay idempotent (no duplicate chat message)
    const rem2Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/schedule/run-reminders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          nowIso: '2026-12-15T19:05:00+07:00',
        }),
      }),
      harness.env
    );
    expect(rem2Res.status).toBe(200);
    const rem2Data = await rem2Res.json();
    expect(rem2Data.chatLinksPostedCount).toBe(0);
    const autoChatMsgsAfter = (harness.state.tables.ktn_messages || []).filter(
      (m: any) =>
        String(m.class_code || m.room_id).toUpperCase() === 'YCT2-04' &&
        String(m.content).includes('https://us02web.zoom.us/j/888999000')
    );
    expect(autoChatMsgsAfter.length).toBe(1);

    // 7. Clearing per-session link when class default exists sets '__NONE__' sentinel so session resolves ''
    const clearRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-meeting-link', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          dateStr: '2026-12-15',
          startTime: '19:30',
          scope: 'session',
          mode: 'clear',
        }),
      }),
      harness.env
    );
    expect(clearRes.status).toBe(200);
    const clearData = await clearRes.json();
    expect(clearData.scheduleConfig?.sessionMeetingUrls?.['2026-12-15|19:30']).toBe('__NONE__');
    const resolvedAfterClear = resolveSessionMeetingUrl(
      clearData.scheduleConfig,
      '2026-12-15',
      '19:30'
    );
    expect(resolvedAfterClear).toEqual({ url: '', source: 'none' });
  });

  it('16. TeacherHome popover supports "Dùng lại link cũ?" 1-click prompt, smart invite paste extraction, and live popover updates', async () => {
    const todayDow = new Date(Date.now() + 7 * 3600 * 1000).getUTCDay();
    const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    expect(
      extractMeetingUrlFromText(
        'Cô mời vào lớp:\nLink: https://voovmeeting.com/j/776655?pwd=1.\nĐúng giờ nhé!'
      )
    ).toBe('https://voovmeeting.com/j/776655?pwd=1');
    expect(extractMeetingUrlFromText('https://zalo.me/g/blocked')).toBe('');

    useAuthStore.setState({
      user: {
        id: 'GV-LINK',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
    });
    let currentClassItem: any = {
      id: 'YCT2-04',
      name: 'YCT2-04',
      teacher_code: 'GV-01',
      teacher_name: 'Cô Lâm Linh',
      teacher_email: 'linh.lam@khongtunhi.com',
      schedule: '19:30',
      total_lessons: null,
      current_lesson: 18,
      active: true,
      scheduleStatus: 'confirmed',
      scheduleConfig: {
        classCode: 'YCT2-04',
        daysOfWeek: [todayDow],
        startTime: '19:30',
        endTime: '20:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-01-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        lastMeetingUrl: 'https://meet.google.com/old-yct2-room',
        status: 'confirmed',
      },
    };
    vi.spyOn(ktnApi, 'getClasses').mockImplementation(async () => [currentClassItem]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    const setLinkSpy = vi
      .spyOn(ktnApi, 'setTeacherSessionMeetingLink')
      .mockImplementation(async (vars) => {
        const nextUrl = vars.mode === 'clear' ? '' : vars.meetingUrl || '';
        const slotKey = vars.startTime ? `${vars.dateStr}|${vars.startTime}` : String(vars.dateStr || '');
        const nextCfg = {
          ...currentClassItem.scheduleConfig,
          sessionMeetingUrls: {
            ...(currentClassItem.scheduleConfig.sessionMeetingUrls || {}),
            ...(vars.scope === 'session' && slotKey
              ? { [slotKey]: vars.mode === 'clear' ? '__NONE__' : nextUrl }
              : {}),
          },
          ...(vars.scope === 'class_default' ? { meetingUrl: nextUrl } : {}),
          ...(nextUrl ? { lastMeetingUrl: nextUrl } : {}),
        };
        currentClassItem = { ...currentClassItem, scheduleConfig: nextCfg };
        return {
          ok: true,
          classCode: 'YCT2-04',
          meetingUrl: nextUrl,
          scope: vars.scope,
          mode: vars.mode || 'set',
          postedToChat: Boolean(vars.postToClassChat),
          scheduleConfig: nextCfg,
        };
      });

    renderWithQuery(<TeacherHome />);

    const blk = await screen.findByTestId(`calendar-block-YCT2-04-${todayStr}`);
    fireEvent.click(blk);

    // Reuse prompt appears because lastMeetingUrl exists and session has no link yet
    expect(screen.getByTestId('teacher-reuse-meeting-link-prompt')).toHaveTextContent(
      'Dùng lại link cũ của lớp này?'
    );
    fireEvent.click(screen.getByTestId('teacher-reuse-meeting-link-btn'));

    await waitFor(() => {
      expect(setLinkSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          dateStr: todayStr,
          startTime: '19:30',
          meetingUrl: 'https://meet.google.com/old-yct2-room',
          scope: 'session',
          mode: 'set',
        })
      );
    });

    // Live popover updates immediately to show [Mở phòng] + block gets has-link icon!
    const joinBtn = await screen.findByTestId('teacher-popover-join-meeting-btn');
    expect(joinBtn).toHaveAttribute('href', 'https://meet.google.com/old-yct2-room');
    expect(screen.getByTestId('teacher-calendar-block-has-link')).toBeInTheDocument();

    // Open editor, paste Zalo -> shows inline error, paste full Zoom invite -> saves extracted URL
    fireEvent.click(screen.getByTestId('teacher-edit-meeting-link-btn'));
    const input = screen.getByTestId('teacher-meeting-link-input');
    fireEvent.change(input, { target: { value: 'https://zalo.me/g/nope' } });
    fireEvent.click(screen.getByTestId('teacher-save-meeting-link-btn'));
    expect(screen.getByTestId('calendar-popover-error')).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: 'Tham gia lớp: https://us02web.zoom.us/j/554433?pwd=xyz.' },
    });
    fireEvent.click(screen.getByTestId('teacher-post-link-chat-checkbox'));
    fireEvent.click(screen.getByTestId('teacher-save-meeting-link-btn'));
    await waitFor(() => {
      expect(setLinkSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          meetingUrl: 'https://us02web.zoom.us/j/554433?pwd=xyz',
          postToClassChat: true,
        })
      );
    });
  });

  it('Worker RBAC: teacher POST /api/ktn/classes/schedule allows 1-time weekly update, locks afterwards (allowing Tab 2), and supports Admin unlock', async () => {
    const adminInit = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          effectiveFrom: '2026-11-01',
          daysOfWeek: [2, 4],
          startTime: '20:00',
          endTime: '21:00',
          mode: 'weekly',
          meetingUrl: 'https://meet.google.com/official-room',
          exceptions: [],
          customSessions: [],
        }),
      }),
      harness.env
    );
    expect(adminInit.status).toBe(200);

    const extraDate = new Date(Date.now() + 3 * 86400 * 1000 + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const excDate = new Date(Date.now() + 10 * 86400 * 1000 + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);

    // Invalid slot time before lock returns 400 INVALID_SCHEDULE_SLOT_TIME
    const invalidTimeRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [1],
          scheduleSlots: [{ dayOfWeek: 1, startTime: '20:00', endTime: '19:00' }],
          teacherWeeklyUpdate: true,
        }),
      }),
      harness.env
    );
    expect(invalidTimeRes.status).toBe(400);
    const invalidTimeData = await invalidTimeRes.json();
    expect(invalidTimeData.error).toBe('INVALID_SCHEDULE_SLOT_TIME');

    // 1st valid Teacher weekly update succeeds & locks weekly schedule for future teacher edits
    const teacherRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${linhTeacherToken}`,
          'Content-Type': 'application/json',
          'X-KTN-QA-Simulated-Now': '2026-11-26T03:00:00Z',
        },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'paused',
          effectiveFrom: '2026-12-01',
          daysOfWeek: [1, 4],
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
            { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
          ],
          startTime: '18:00',
          endTime: '19:30',
          mode: 'custom_sessions',
          scheduleMode: 'custom_sessions',
          meetingUrl: 'https://zoom.us/j/999888777',
          teacherWeeklyUpdate: true,
          exceptions: [
            {
              date: excDate,
              type: 'rescheduled',
              newDate: excDate,
              startTime: '18:30',
              endTime: '19:30',
              note: 'Đổi giờ riêng 1 buổi',
            },
          ],
          customSessions: [
            {
              date: extraDate,
              startTime: '09:30',
              endTime: '11:00',
              title: 'Ôn tập tăng cường',
            },
          ],
          notifyMembers: true,
        }),
      }),
      harness.env
    );
    expect(teacherRes.status).toBe(200);
    const teacherData = await teacherRes.json();

    // Weekly days + independent per-day times are updated & locked
    expect(teacherData.scheduleConfig.teacherWeeklyLocked).toBe(true);
    expect(teacherData.officialScheduleText).toBe('T2 (18:00–19:30) · T5 (20:00–21:30)');
    expect(teacherData.scheduleConfig.daysOfWeek).toEqual([1, 4]);
    expect(teacherData.scheduleConfig.scheduleSlots).toEqual([
      { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
      { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
    ]);

    // Admin-only fields stay 100% locked
    expect(teacherData.scheduleConfig.status).toBe('confirmed');
    expect(teacherData.scheduleConfig.mode).toBe('weekly');
    expect(teacherData.scheduleConfig.meetingUrl).toBe('https://meet.google.com/official-room');
    expect(teacherData.scheduleConfig.effectiveFrom).toBe('2026-11-01');

    // Upcoming sessions reflect distinct times for Mon (18:00) & Thu (20:00)
    const monSession = (teacherData.upcomingSessions || []).find(
      (s: any) => s.dayOfWeek === 1 && !s.isExtraSession
    );
    const thuSession = (teacherData.upcomingSessions || []).find(
      (s: any) => s.dayOfWeek === 4 && !s.isExtraSession && s.date !== excDate
    );
    expect(monSession?.startTime).toBe('18:00');
    expect(monSession?.endTime).toBe('19:30');
    if (thuSession) {
      expect(thuSession.startTime).toBe('20:00');
      expect(thuSession.endTime).toBe('21:30');
    }

    // Per-session exceptions & extra customSessions ARE saved and emitted in upcomingSessions
    expect(teacherData.scheduleConfig.exceptions).toHaveLength(1);
    expect(teacherData.scheduleConfig.exceptions[0].note).toBe('Đổi giờ riêng 1 buổi');
    expect(teacherData.scheduleConfig.customSessions).toHaveLength(1);
    expect(teacherData.scheduleConfig.customSessions[0].title).toBe('Ôn tập tăng cường');
    const extraUpcoming = (teacherData.upcomingSessions || []).find(
      (s: any) => s.date === extraDate && s.startTime === '09:30'
    );
    expect(extraUpcoming).toBeTruthy();
    expect(extraUpcoming.isExtraSession).toBe(true);

    // 2nd Teacher attempt to modify weekly schedule (even with resetTeacherWeeklyLock tamper) -> 403 LOCKED
    const lockedRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${linhTeacherToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [2, 5],
          scheduleSlots: [{ dayOfWeek: 2, startTime: '19:00', endTime: '20:30' }],
          resetTeacherWeeklyLock: true,
        }),
      }),
      harness.env
    );
    expect(lockedRes.status).toBe(403);
    const lockedData = await lockedRes.json();
    expect(lockedData.error).toBe('TEACHER_WEEKLY_SCHEDULE_LOCKED');

    // Teacher CAN still save Tab-2-only exception/customSession changes while locked
    const secondExtraDate = new Date(Date.now() + 4 * 86400 * 1000 + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const tab2Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${linhTeacherToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [1, 4],
          scheduleSlots: {
            '1': { startTime: '18:00', endTime: '19:30' },
            '4': { startTime: '20:00', endTime: '21:30' },
          },
          teacherWeeklyUpdate: false,
          exceptions: teacherData.scheduleConfig.exceptions,
          customSessions: [
            ...teacherData.scheduleConfig.customSessions,
            { date: secondExtraDate, startTime: '10:00', endTime: '11:30', title: 'Buổi bổ sung 2' },
          ],
        }),
      }),
      harness.env
    );
    expect(tab2Res.status).toBe(200);
    const tab2Data = await tab2Res.json();
    expect(tab2Data.scheduleConfig.teacherWeeklyLocked).toBe(true);
    expect(tab2Data.scheduleConfig.customSessions).toHaveLength(2);

    // Admin can edit weekly schedule repeatedly without limit and without unlocking/consuming Teacher lock
    const adminEdit1 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [1, 3],
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '17:30', endTime: '19:00' },
            { dayOfWeek: 3, startTime: '19:00', endTime: '20:30' },
          ],
        }),
      }),
      harness.env
    );
    expect(adminEdit1.status).toBe(200);
    const adminEdit1Data = await adminEdit1.json();
    expect(adminEdit1Data.scheduleConfig.teacherWeeklyLocked).toBe(true);
    expect(adminEdit1Data.officialScheduleText).toBe('T2 (17:30–19:00) · T4 (19:00–20:30)');

    const adminEdit2 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [1, 4],
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
            { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
          ],
        }),
      }),
      harness.env
    );
    expect(adminEdit2.status).toBe(200);
    const adminEdit2Data = await adminEdit2.json();
    expect(adminEdit2Data.scheduleConfig.teacherWeeklyLocked).toBe(true);
    expect(adminEdit2Data.officialScheduleText).toBe('T2 (18:00–19:30) · T5 (20:00–21:30)');

    // Admin unlocks teacher weekly edit -> Teacher can edit 1 more time -> re-locks
    const adminUnlockRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [1, 4],
          scheduleSlots: [
            { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
            { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
          ],
          resetTeacherWeeklyLock: true,
        }),
      }),
      harness.env
    );
    expect(adminUnlockRes.status).toBe(200);
    const adminUnlockData = await adminUnlockRes.json();
    expect(adminUnlockData.scheduleConfig.teacherWeeklyLocked).toBe(false);

    const relockRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes/schedule', {
        method: 'POST',
        headers: { Authorization: `Bearer ${linhTeacherToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          daysOfWeek: [2, 5],
          scheduleSlots: [
            { dayOfWeek: 2, startTime: '18:30', endTime: '20:00' },
            { dayOfWeek: 5, startTime: '19:30', endTime: '21:00' },
          ],
          teacherWeeklyUpdate: true,
        }),
      }),
      harness.env
    );
    expect(relockRes.status).toBe(200);
    const relockData = await relockRes.json();
    expect(relockData.scheduleConfig.teacherWeeklyLocked).toBe(true);
    expect(relockData.officialScheduleText).toBe('T3 (18:30–20:00) · T6 (19:30–21:00)');
  });
});
