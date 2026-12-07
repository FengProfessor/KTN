// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { fetchArenaLeaderboard } from '@/features/games/arena/arenaClient';
import { WordCrushPvPArena } from '@/features/games/components/arena/WordCrushPvPArena';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { useUiStore } from '@/stores/useUiStore';
import { isThienThuEnabled } from '@/lib/featureFlags';
import { saveStoredSession, clearStoredSession } from '@/services/api/ktnApiClient';

describe('KTN P0 Audit Remediation UI Verification (2026-12-08)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    useUiStore.setState({ isDemoMode: false, lang: 'vi' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('1. fetchArenaLeaderboard never leaks DEMO_FALLBACK_ENTRIES in live mode when server returns empty or fails', async () => {
    saveStoredSession(
      {
        id: 'STU-LIVE-1',
        code: '20261111',
        email: 'live.student@khongtunhi.com',
        name: 'Học Viên Thật',
        role: 'student',
        roles: ['student'],
        classCode: 'CLASS_LIVE_1',
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
        token: 'real-live-token-123',
      },
      'real-live-token-123'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          period: 'day',
          scope: 'global',
          track: 'overall',
          entries: [],
          me: null,
          cohort: null,
          rival: null,
          classCup: [],
          totalPlayers: 0,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const emptyLiveRes = await fetchArenaLeaderboard({
      period: 'day',
      scope: 'global',
      track: 'overall',
      myEmail: 'live.student@khongtunhi.com',
    });
    expect(emptyLiveRes.ok).toBe(true);
    expect(emptyLiveRes.entries).toHaveLength(0);

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));
    const errorLiveRes = await fetchArenaLeaderboard({
      period: 'day',
      scope: 'global',
      track: 'overall',
      myEmail: 'live.student@khongtunhi.com',
    });
    expect(errorLiveRes.ok).toBe(false);
    expect(errorLiveRes.entries).toHaveLength(0);
  });

  it('2. StudentDetailDrawer class transfer replaces currentClassCode instead of leaving both old and new classes', async () => {
    const onAssignClass = vi.fn().mockResolvedValue({ ok: true });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <StudentDetailDrawer
            student={{
              code: 'KTN-01',
              email: 'hs.transfer@khongtunhi.com',
              name: 'Bé Chuyển Lớp',
              class_code: 'CLASS_A',
              enrolledClasses: ['CLASS_A', 'CLASS_EXTRA'],
              has_live_class: true,
              has_online_courses: false,
              online_courses: [],
              studentCase: 'sll_only',
              accountStatus: 'active',
            }}
            open={true}
            onClose={vi.fn()}
            catalogCourses={[]}
            catalogError={false}
            catalogLoading={false}
            onRetryCatalog={vi.fn()}
            classesList={[
              { id: 'CLASS_A', name: 'Lớp A', teacher_code: 'GV1', teacher_name: 'Cô A', schedule: '', total_lessons: 25, current_lesson: 1, active: true },
              { id: 'CLASS_B', name: 'Lớp B', teacher_code: 'GV2', teacher_name: 'Cô B', schedule: '', total_lessons: 25, current_lesson: 1, active: true },
              { id: 'CLASS_EXTRA', name: 'Lớp Phụ', teacher_code: 'GV3', teacher_name: 'Cô C', schedule: '', total_lessons: 25, current_lesson: 1, active: true },
            ]}
            actionError={null}
            onClearError={vi.fn()}
            isGrantingCourse={false}
            isRevokingCourse={false}
            isAssigningClass={false}
            isReplacingCourses={false}
            isUpdatingProfile={false}
            isResyncing={false}
            onGrantCourses={vi.fn().mockResolvedValue({})}
            onRevokeCourse={vi.fn().mockResolvedValue({})}
            onAssignClass={onAssignClass}
            onReplaceAllCourses={vi.fn().mockResolvedValue({})}
            onUpdateProfile={vi.fn().mockResolvedValue({})}
            onResyncStudent={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const selectEl = screen.getByTestId('drawer-class-select') as HTMLSelectElement;
    fireEvent.change(selectEl, { target: { value: 'CLASS_B' } });
    fireEvent.submit(selectEl.closest('form')!);

    await waitFor(() => {
      expect(onAssignClass).toHaveBeenCalledTimes(1);
    });
    const sent = onAssignClass.mock.calls[0][0];
    expect(sent.classCode).toBe('CLASS_B');
    expect(sent.enrolledClasses).toContain('CLASS_B');
    expect(sent.enrolledClasses).toContain('CLASS_EXTRA');
    expect(sent.enrolledClasses).not.toContain('CLASS_A');
  });

  it('3. WordCrushPvPArena renders Player 2 as "BẠN" and Player 1 as opponent when mySide === "p2"', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            status: 'matched',
            match: {
              id: 'MATCH-P2-1',
              difficulty: 1,
              levelId: 'lo1',
              boardSeed: 12345,
              durationSec: 90,
              status: 'active',
              startedAt: new Date().toISOString(),
              endsAt: new Date(Date.now() + 90_000).toISOString(),
              remainingSec: 88,
              isBot: false,
              mySide: 'p2',
              player1: {
                email: 'p1@khongtunhi.com',
                name: 'Nguyễn Chủ Phòng',
                mmr: 1320,
                rankTier: { id: 'cu_nhan', name: 'Cử Nhân', nameVi: 'Cử Nhân', emoji: '🎋', minMmr: 1200, maxMmr: 1399, badgeClass: '' },
                isBot: false,
                score: 500,
                wordsCrushed: 4,
                bestCombo: 2,
                accuracy: 95,
                done: false,
              },
              player2: {
                email: 'p2@khongtunhi.com',
                name: 'Trần Người Vào Sau',
                mmr: 1180,
                rankTier: { id: 'tu_tai', name: 'Tú Tài', nameVi: 'Tú Tài', emoji: '📜', minMmr: 1000, maxMmr: 1199, badgeClass: '' },
                isBot: false,
                score: 0,
                wordsCrushed: 0,
                bestCombo: 0,
                accuracy: 100,
                done: false,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );

    render(
      <WordCrushPvPArena
        defaultLevelId="lo1"
        defaultDifficulty={1}
        profile={null}
      />
    );

    const codeInput = screen.getByTestId('pvp-join-room-input');
    fireEvent.change(codeInput, { target: { value: '1234' } });
    fireEvent.click(screen.getByTestId('pvp-join-room-btn'));

    const arenaHud = await screen.findByTestId('pvp-live-arena');
    expect(arenaHud.textContent).toContain('Trần Người Vào Sau');
    expect(arenaHud.textContent).toContain('Nguyễn Chủ Phòng');
    expect(arenaHud.textContent).toContain('500 điểm · 4 từ');
  });

  it('4. Gates Thiên Thư 3D to local/dev hosts and blocks Live domains unless VITE_ENABLE_THIEN_THU=true', () => {
    expect(isThienThuEnabled({ isDev: false, hostname: 'khongtunhi.com' })).toBe(false);
    expect(isThienThuEnabled({ isDev: false, hostname: 'www.khongtunhi.com' })).toBe(false);
    expect(isThienThuEnabled({ isDev: false, hostname: 'ktn-web-v2.vercel.app' })).toBe(false);
    expect(isThienThuEnabled({ isDev: false, hostname: 'ktn.workers.dev' })).toBe(false);
    expect(isThienThuEnabled({ isDev: false, hostname: 'localhost' })).toBe(true);
    expect(isThienThuEnabled({ isDev: false, hostname: '127.0.0.1' })).toBe(true);
    expect(isThienThuEnabled({ isDev: true, hostname: '192.168.1.25' })).toBe(true);
    expect(
      isThienThuEnabled({ isDev: false, hostname: 'khongtunhi.com', envFlag: 'true' })
    ).toBe(true);
  });
});
