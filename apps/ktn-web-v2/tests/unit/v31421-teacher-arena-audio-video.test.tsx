import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore Local worker harness
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Root Arena worker ESM
import { handleArenaRequest } from '../../../../arena-worker.mjs';
import {
  HSK1_COURSE_ID,
  HSK2_COURSE_ID,
  HSK3_COURSE_ID,
  buildStandardHskHomeworkAssignment,
  // @ts-ignore Root ESM module
} from '../../../../hsk-homework-curriculum.mjs';
import {
  loadHskLessonBundle,
  loadHskMockBundle,
  loadHskSgkBundle,
} from '@/features/learning/data/hskLessonBundles';
import { ArenaLeaderboardPanel } from '@/features/games/components/arena/ArenaLeaderboardPanel';
import { WordCrushPvPArena } from '@/features/games/components/arena/WordCrushPvPArena';
import * as arenaClient from '@/features/games/arena/arenaClient';
import { chatApi } from '@/features/chat/services/chatApi';
import { HomeworkPanel } from '@/features/learning/components/HomeworkPanel';
import { HlsVideoPlayer } from '@/features/learning/components/HlsVideoPlayer';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function signLocalToken(payload: Record<string, unknown>): string {
  const full = {
    jti: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    iat: Date.now(),
    exp: Date.now() + 86400_000,
    ...payload,
  };
  const bodyB64 = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', 'ktn-v2-local-hmac-secret-2026')
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

async function callHarness(
  harness: any,
  method: string,
  path: string,
  opts?: { token?: string; body?: unknown; session?: any }
) {
  const headers: Record<string, string> = {};
  if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`http://localhost${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (path.startsWith('/api/ktn/arena/')) {
    const decodeSession = () => {
      if (opts?.session) return opts.session;
      if (!opts?.token) return null;
      const [b64] = opts.token.split('.');
      return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    };
    const sbReq = async (_env: any, subPath: string, init?: any) => {
      const m = (init?.method || 'GET').toUpperCase();
      const [tblName, rawQs = ''] = subPath.split('?');
      const sp = new URLSearchParams(rawQs);
      if (!Array.isArray(harness.state.tables[tblName])) {
        harness.state.tables[tblName] = [];
      }
      const tbl: any[] = harness.state.tables[tblName];
      const matchRow = (row: any) => {
        for (const [k, v] of sp.entries()) {
          if (k === 'select' || k === 'order' || k === 'limit' || k === 'offset' || k === 'on_conflict') continue;
          if (v.startsWith('eq.')) {
            const target = v.slice(3);
            if (String(row[k] ?? '') !== target) return false;
          } else if (v.startsWith('gte.')) {
            if (String(row[k] ?? '') < v.slice(4)) return false;
          } else if (v.startsWith('lt.')) {
            if (String(row[k] ?? '') >= v.slice(3)) return false;
          } else if (v.startsWith('gt.')) {
            if (String(row[k] ?? '') <= v.slice(3)) return false;
          }
        }
        return true;
      };
      if (m === 'GET') {
        const filtered = tbl.filter(matchRow);
        const lim = Number(sp.get('limit') || 0);
        const data = lim > 0 ? filtered.slice(0, lim) : filtered;
        return { ok: true, status: 200, data };
      }
      if (m === 'POST') {
        const rows = Array.isArray(init?.body) ? init.body : [init?.body];
        for (const r of rows) tbl.push({ ...r });
        return { ok: true, status: 201, data: rows };
      }
      if (m === 'PATCH') {
        const updated: any[] = [];
        for (const r of tbl) {
          if (matchRow(r)) {
            Object.assign(r, init?.body || {});
            updated.push({ ...r });
          }
        }
        return { ok: true, status: 200, data: updated };
      }
      if (m === 'DELETE') {
        const kept = tbl.filter((r) => !matchRow(r));
        harness.state.tables[tblName] = kept;
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: [] };
    };
    const arenaDeps = {
      supabaseRequest: sbReq,
      extractSessionFromRequest: async () => decodeSession(),
      normalizeEmail: (em: string) => String(em || '').trim().toLowerCase(),
      jsonResponse: (obj: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
        new Response(JSON.stringify(obj), {
          status,
          headers: { 'Content-Type': 'application/json', ...extraHeaders },
        }),
    };
    const res = await handleArenaRequest(req, harness.env, null, arenaDeps);
    const data = await res.json();
    return { status: res.status, data };
  }
  const res = await harness.workerModule.fetch(req, harness.env);
  const data = await res.json();
  return { status: res.status, data };
}

describe('v3.14.21 — Teacher Arena Exhibition Mode, 100% 770 Listening Audio Slices & Video Watch Telemetry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false, lang: 'vi', toasts: [] });
  });

  it('1. Teacher vs Student 4-digit room match runs in Exhibition Mode without touching student MMR/AP, score_events, ghost_replays, or leaderboard', async () => {
    const harness = createLocalWorkerHarness();
    const teacherEmail = 'linh.lam@khongtunhi.com';
    const studentEmail = 'hoangngan@khongtunhi.com';

    const stuProfileBefore = harness.state.tables.ktn_arena_profiles.find(
      (p: any) => p.student_email === studentEmail
    );
    expect(stuProfileBefore).toBeTruthy();
    const prevMmr = stuProfileBefore.mmr;
    const prevTotalAp = stuProfileBefore.total_arena_points;
    const prevEventsCount = harness.state.tables.ktn_arena_score_events.length;

    const teacherToken = signLocalToken({
      id: 'GV-01',
      code: 'GV-01',
      email: teacherEmail,
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04', 'HSK3-01'],
    });
    const studentToken = signLocalToken({
      id: 'KTN-2026-089',
      code: 'KTN-2026-089',
      email: studentEmail,
      name: 'Bé Nguyễn Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
    });

    // Teacher creates 4-digit room
    const createRes = await callHarness(harness, 'POST', '/api/ktn/arena/pvp/room', {
      token: teacherToken,
      body: { action: 'create', difficulty: 3, levelId: 'hsk1' },
    });
    expect(createRes.status).toBe(200);
    expect(createRes.data.ok).toBe(true);
    const { roomCode, matchId } = createRes.data;
    expect(roomCode).toMatch(/^\d{4}$/);

    // Student joins teacher's 4-digit room
    const joinRes = await callHarness(harness, 'POST', '/api/ktn/arena/pvp/room', {
      token: studentToken,
      body: { action: 'join', roomCode },
    });
    expect(joinRes.status).toBe(200);
    expect(joinRes.data.status).toBe('matched');

    // Teacher finishes high score, student finishes lower score -> student must NOT lose MMR or AP!
    await callHarness(harness, 'POST', `/api/ktn/arena/pvp/match/${matchId}`, {
      token: teacherToken,
      body: { action: 'finish', score: 920, wordsCrushed: 8, bestCombo: 5, accuracy: 96, done: true },
    });
    const settleRes = await callHarness(harness, 'POST', `/api/ktn/arena/pvp/match/${matchId}`, {
      token: studentToken,
      body: { action: 'finish', score: 410, wordsCrushed: 4, bestCombo: 2, accuracy: 88, done: true },
    });
    expect(settleRes.status).toBe(200);
    expect(settleRes.data.match.status).toBe('finished');
    expect(settleRes.data.match.unranked).toBe(true);
    expect(settleRes.data.match.myBreakdown.finalArenaPoints).toBe(0);
    expect(settleRes.data.match.myBreakdown.mmrDelta).toBe(0);
    expect(settleRes.data.match.myBreakdown.notes.join(' ')).toContain('Giao lưu cùng Giáo viên');

    // Verify student profile & score_events untouched, and teacher email excluded from leaderboard
    const stuProfileAfter = harness.state.tables.ktn_arena_profiles.find(
      (p: any) => p.student_email === studentEmail
    );
    expect(stuProfileAfter.mmr).toBe(prevMmr);
    expect(stuProfileAfter.total_arena_points).toBe(prevTotalAp);
    expect(harness.state.tables.ktn_arena_score_events.length).toBe(prevEventsCount);

    const lbRes = await callHarness(
      harness,
      'GET',
      '/api/ktn/arena/leaderboard?period=week&nocache=1',
      { token: teacherToken }
    );
    expect(lbRes.status).toBe(200);
    expect(
      lbRes.data.entries.some((e: any) => String(e.studentEmail).toLowerCase() === teacherEmail)
    ).toBe(false);

    // Teacher class-activity endpoint returns active vs inactive students for YCT2-04
    const actRes = await callHarness(
      harness,
      'GET',
      '/api/ktn/arena/class-activity?classCode=YCT2-04&period=week',
      { token: teacherToken }
    );
    expect(actRes.status).toBe(200);
    expect(actRes.data.ok).toBe(true);
    expect(actRes.data.classCode).toBe('YCT2-04');
    expect(actRes.data.totalStudents).toBeGreaterThanOrEqual(1);
    expect(actRes.data.activeCount + actRes.data.inactiveCount).toBe(actRes.data.totalStudents);

    // Student role is forbidden from class-activity teacher endpoint
    const stuActRes = await callHarness(
      harness,
      'GET',
      '/api/ktn/arena/class-activity?classCode=YCT2-04&period=week',
      { token: studentToken }
    );
    expect(stuActRes.status).toBe(403);
  });

  it('2. ArenaLeaderboardPanel wires teacher assignedClasses & WordCrushPvPArena 1-click shares 4-digit room code into class chat', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-01',
        code: 'GV-01',
        name: 'Cô Lâm Mỹ Linh',
        email: 'linh.lam@khongtunhi.com',
        role: 'teacher',
        roles: ['teacher'],
        classCode: null,
        assignedClasses: ['YCT2-04', 'HSK3-01'],
      } as any,
    });

    vi.spyOn(arenaClient, 'fetchArenaLeaderboard').mockResolvedValue({
      ok: true,
      period: 'week',
      window: {
        period: 'week',
        labelVi: 'Tuần này',
        subLabelVi: 'Thứ 2 – CN',
        startIso: new Date().toISOString(),
        endIso: new Date().toISOString(),
        resetInMs: 86400000,
      },
      scope: 'class',
      track: 'overall',
      entries: [],
      me: null,
      totalPlayers: 0,
    });
    vi.spyOn(arenaClient, 'fetchArenaClassActivity').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      period: 'week',
      totalStudents: 3,
      activeCount: 2,
      inactiveCount: 1,
      activeStudents: [
        { studentEmail: 'a@test.vn', displayName: 'Bé Hoàng Ngân', studentCode: 'HS1', gamesPlayed: 4 },
        { studentEmail: 'b@test.vn', displayName: 'Bé Gia Bảo', studentCode: 'HS2', gamesPlayed: 2 },
      ],
      inactiveStudents: [{ studentEmail: 'c@test.vn', displayName: 'Bé Thảo Vy', studentCode: 'HS3' }],
    });

    const { unmount } = render(<ArenaLeaderboardPanel profile={null} />);
    const classScopeBtn = screen.getByTestId('lb-scope-class') as HTMLButtonElement;
    expect(classScopeBtn.disabled).toBe(false);
    expect(classScopeBtn.textContent).toContain('YCT2-04');

    fireEvent.click(classScopeBtn);
    const actBanner = await screen.findByTestId('teacher-class-arena-activity');
    expect(actBanner.textContent).toContain('2/3');
    expect(actBanner.textContent).toContain('Bé Thảo Vy');
    unmount();

    vi.spyOn(arenaClient, 'createPvPRoom').mockResolvedValue({
      ok: true,
      roomCode: '6886',
      matchId: 'local-room-6886',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    const sendChatSpy = vi.spyOn(chatApi, 'sendMessage').mockResolvedValue({
      message: { id: 'MSG-ARENA-1' } as any,
      clientMessageId: 'cid-1',
      serverMessageId: 'MSG-ARENA-1',
    });

    render(<WordCrushPvPArena profile={null} defaultLevelId="hsk1" defaultDifficulty={2} />);
    const shareBtn = await screen.findByTestId('pvp-create-and-share-class-btn');
    fireEvent.click(shareBtn);

    await waitFor(() => {
      expect(sendChatSpy).toHaveBeenCalledTimes(1);
    });
    expect(sendChatSpy.mock.calls[0][0].roomId).toBe('class:YCT2-04');
    expect(sendChatSpy.mock.calls[0][0].content).toContain('6886');
    expect((await screen.findByTestId('pvp-shared-room-notice')).textContent).toContain('6886');
  });

  it('3. Achieves 100% per-question audioSlice & playPos across all 770 listening questions in 69 bundles and submits HSK 3 SGK Bài 1 with structured workbookAnswers', async () => {
    let totalListenQuestions = 0;
    const missing: string[] = [];

    for (let l = 1; l <= 15; l++) {
      for (const cid of [HSK1_COURSE_ID, HSK2_COURSE_ID]) {
        const b = await loadHskLessonBundle(cid, l);
        expect(b).not.toBeNull();
        const ovByQ = new Map(
          b!.overlay.pages.flatMap((p) => p.questionOverlays).map((o) => [o.questionId, o])
        );
        for (const s of b!.worksheet.sections) {
          for (const q of s.questions) {
            const isListen =
              q.type.startsWith('listen') ||
              (cid === HSK1_COURSE_ID && l <= 3 && q.type === 'write_pinyin_hanzi');
            if (isListen) {
              totalListenQuestions++;
              const ov = ovByQ.get(q.id);
              if (!q.audioSlice || !ov?.playPos) missing.push(`${cid}:L${l}:${q.id}`);
            }
          }
        }
      }
    }

    for (let l = 1; l <= 18; l++) {
      const [sbt3, sgk3] = await Promise.all([
        loadHskLessonBundle(HSK3_COURSE_ID, l),
        loadHskSgkBundle(HSK3_COURSE_ID, l),
      ]);
      for (const b of [sbt3, sgk3]) {
        expect(b).not.toBeNull();
        const ovByQ = new Map(
          b!.overlay.pages.flatMap((p) => p.questionOverlays).map((o) => [o.questionId, o])
        );
        for (const s of b!.worksheet.sections) {
          for (const q of s.questions) {
            if (q.type.startsWith('listen')) {
              totalListenQuestions++;
              const ov = ovByQ.get(q.id);
              if (!q.audioSlice || !ov?.playPos) missing.push(`${b!.key}:${q.id}`);
            }
          }
        }
      }
    }

    for (const [cid, l] of [
      [HSK1_COURSE_ID, 15],
      [HSK2_COURSE_ID, 15],
      [HSK3_COURSE_ID, 18],
    ] as const) {
      const mb = await loadHskMockBundle(cid, l);
      expect(mb).not.toBeNull();
      const ovByQ = new Map(
        mb!.overlay.pages.flatMap((p) => p.questionOverlays).map((o) => [o.questionId, o])
      );
      for (const s of mb!.worksheet.sections) {
        for (const q of s.questions) {
          if (q.type.startsWith('listen')) {
            totalListenQuestions++;
            const ov = ovByQ.get(q.id);
            if (!q.audioSlice || !ov?.playPos) missing.push(`${mb!.key}:${q.id}`);
          }
        }
      }
    }

    expect(totalListenQuestions).toBe(770);
    expect(missing).toEqual([]);

    // Verify HSK 3 SGK Bài 1 renders per-question audio buttons AND submits structured workbookAnswers!
    const submitSpy = vi.fn().mockResolvedValue(undefined);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK3_COURSE_ID}
            lessonNum={1}
            lessonTitle="Bài 1: 我们去机场接你们"
            classCode="HSK3-30"
            preferredBookTab="sgk"
            homeworkAssignment={buildStandardHskHomeworkAssignment(HSK3_COURSE_ID, 1)}
            sbtMaterial={{
              id: 'hsk3-sbt-1',
              title: 'SBT HSK 3 Bài 1',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK3_SBT.pdf#page=1',
              canDownload: false,
            }}
            sgkMaterial={{
              id: 'hsk3-sgk-1',
              title: 'SGK HSK 3 Bài 1',
              type: 'sgk_pdf',
              url: '/api/ktn/media/doc/mock/HSK3_SGK.pdf#page=14',
              canDownload: false,
            }}
            audioTracks={[
              { id: 'a1', name: '01-1', filename: '01-1.mp3', category: 'mp3_sgk', url: '/mock/01-1.mp3' },
              { id: 'a7', name: '01-7', filename: '01-7.mp3', category: 'mp3_sgk', url: '/mock/01-7.mp3' },
            ]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={submitSpy}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await screen.findByTestId('pdf-overlay-workbook');
    expect(screen.getByTestId('overlay-play-q-1')).toBeTruthy();
    expect(screen.getByTestId('overlay-play-q-2')).toBeTruthy();
    expect(screen.getByTestId('overlay-play-q-3')).toBeTruthy();
    expect(screen.getByTestId('overlay-play-q-4')).toBeTruthy();

    fireEvent.click(screen.getByTestId('overlay-opt-hsk3-l01-sgk-q1-B'));
    fireEvent.click(screen.getByTestId('overlay-opt-hsk3-l01-sgk-q2-C'));
    fireEvent.click(screen.getByTestId('overlay-opt-hsk3-l01-sgk-q3-B'));
    fireEvent.click(screen.getByTestId('overlay-opt-hsk3-l01-sgk-q4-B'));

    const submitBtn = screen.getByTestId('overlay-check-submit-btn');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    const submittedArg = submitSpy.mock.calls[0][0];
    expect(submittedArg.workbookAnswers).toMatchObject({
      bookTab: 'sgk',
      mode: 'pdf_overlay',
      totalQuestions: 4,
      answeredCount: 4,
      autoTotalCount: 4,
      autoCorrectCount: 4,
      score10: 10,
      answers: {
        'hsk3-l01-sgk-q1': 'B',
        'hsk3-l01-sgk-q2': 'C',
        'hsk3-l01-sgk-q3': 'B',
        'hsk3-l01-sgk-q4': 'B',
      },
    });
  }, 20000);

  it('4. Persists HlsVideoPlayer resume in localStorage, blocks fake seek scrubbing, and stores watched_seconds in /api/ktn/learning-progress without premature completion', async () => {
    const watchSpy = vi.fn();
    localStorage.setItem('ktn_vid_pos_v2_unit-hsk1-l5', '84');
    sessionStorage.clear();

    const { container } = render(
      <HlsVideoPlayer
        unitId="unit-hsk1-l5"
        lessonTitle="Bài 5: Khóa quay sẵn"
        courseName="HSK 1 (3.0)"
        streamUrl="/mock/lesson5.mp4"
        isCompleted={false}
        onMarkCompleted={() => {}}
        onRetryStream={() => {}}
        onWatchProgress={watchSpy}
      />
    );

    const videoEl = container.querySelector('video') as HTMLVideoElement;
    expect(videoEl).toBeTruthy();
    Object.defineProperty(videoEl, 'duration', { value: 600, configurable: true });
    Object.defineProperty(videoEl, 'paused', { value: false, configurable: true });

    // LoadedMetadata restores position 84s from localStorage even though sessionStorage was cleared
    fireEvent.loadedMetadata(videoEl);
    expect(videoEl.currentTime).toBe(84);

    // Play + 31 genuine 1-second ticks -> fires 30s heartbeat
    fireEvent.play(videoEl);
    for (let t = 85; t <= 115; t++) {
      videoEl.currentTime = t;
      fireEvent.timeUpdate(videoEl);
    }
    expect(watchSpy).toHaveBeenCalledTimes(1);
    expect(watchSpy.mock.calls[0][0]).toMatchObject({
      unitId: 'unit-hsk1-l5',
      watchedSeconds: 30,
      durationSeconds: 600,
      reason: 'heartbeat',
    });

    // Huge jump seek to 550s must NOT add 435 fake seconds!
    videoEl.currentTime = 550;
    fireEvent.timeUpdate(videoEl);
    expect(watchSpy).toHaveBeenCalledTimes(1);

    // Worker /api/ktn/learning-progress watchOnly heartbeat vs completion
    const harness = createLocalWorkerHarness();
    const stuToken = signLocalToken({
      id: 'KTN-2026-089',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      role: 'student',
      roles: ['student'],
    });
    const lessonKey = `${HSK1_COURSE_ID}-L5`;

    const hb1 = await callHarness(harness, 'POST', '/api/ktn/learning-progress', {
      token: stuToken,
      body: {
        lessonKey,
        courseId: HSK1_COURSE_ID,
        unitId: 'unit-hsk1-l5',
        lessonNum: 5,
        watchedSeconds: 135,
        durationSeconds: 600,
        watchOnly: true,
      },
    });
    expect(hb1.status).toBe(200);
    expect(hb1.data.completedLessons).not.toContain(lessonKey);
    expect(hb1.data.watchStats[lessonKey]).toMatchObject({
      watchedSeconds: 135,
      durationSeconds: 600,
      unitId: 'unit-hsk1-l5',
      completed: false,
    });

    // Monotonic GREATEST(135, 45) = 135
    const hb2 = await callHarness(harness, 'POST', '/api/ktn/learning-progress', {
      token: stuToken,
      body: {
        lessonKey,
        courseId: HSK1_COURSE_ID,
        unitId: 'unit-hsk1-l5',
        lessonNum: 5,
        watchedSeconds: 45,
        durationSeconds: 600,
        watchOnly: true,
      },
    });
    expect(hb2.data.watchStats[lessonKey].watchedSeconds).toBe(135);
    expect(hb2.data.completedLessons).not.toContain(lessonKey);

    // Final completion preserves watchedSeconds=135 & sets completed=true
    const fin = await callHarness(harness, 'POST', '/api/ktn/learning-progress', {
      token: stuToken,
      body: {
        lessonKey,
        courseId: HSK1_COURSE_ID,
        lessonNum: 5,
        completed: true,
      },
    });
    expect(fin.data.completedLessons).toContain(lessonKey);
    expect(fin.data.watchStats[lessonKey]).toMatchObject({
      watchedSeconds: 135,
      durationSeconds: 600,
      completed: true,
    });
  });
});
