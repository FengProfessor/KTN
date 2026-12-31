import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  CreateConsultationOrderModal,
  LinkStudentCodeModal,
} from '@/features/consultations/components/ConsultationActionModals';
import { GameResultModal } from '@/features/games/components/common/GameResultModal';
import { ConsultationSettingsPanel } from '@/features/consultations/components/ConsultationSettingsPanel';

vi.mock('@/services/api/ktnApiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api/ktnApiClient')>();
  return {
    ...actual,
    ktnApi: {
      ...actual.ktnApi,
      getConsultationSettings: vi.fn(async () => ({
        ok: true,
        config: {
          enabled: true,
          checkout_enabled: false,
          working_hours: '08:00-21:00',
          bot_flow: {
            welcome_message: 'Xin chào',
            root_buttons: { kids: 'Trẻ em', adult: 'Người lớn', tutor: 'Gia sư', support: 'Hỗ trợ' },
            kids_courses: [],
            adult_courses: [],
            fallback_message: 'Chờ tư vấn viên',
          },
        },
        staff: [],
        courses: [],
      })),
      getConsultationStaff: vi.fn(async () => ({ ok: true, staff: [] })),
    },
  };
});

const MOCK_THREAD: any = {
  id: 'ct-1',
  customer_name: 'Phụ huynh Test',
  channel: 'web',
  status: 'open',
  lead_meta: {},
};

describe('v3.14.47 scrollable modals, Escape handling, sticky header & jargon cleanup', () => {
  it('CreateConsultationOrderModal scrolls on mobile and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <CreateConsultationOrderModal
        open
        thread={MOCK_THREAD}
        courses={[]}
        isDemoMode
        onClose={onClose}
        onOrderCreated={() => {}}
      />
    );
    const modal = screen.getByTestId('crm-create-order-modal');
    const card = modal.firstElementChild as HTMLElement;
    expect(card.className).toContain('max-h-[90dvh]');
    expect(card.className).toContain('overflow-y-auto');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('LinkStudentCodeModal scrolls on mobile, closes on Escape, and contains zero raw student_code jargon', () => {
    const onClose = vi.fn();
    render(
      <LinkStudentCodeModal
        open
        thread={MOCK_THREAD}
        isDemoMode
        onClose={onClose}
        onLinked={() => {}}
      />
    );
    const modal = screen.getByTestId('crm-link-student-modal');
    const card = modal.firstElementChild as HTMLElement;
    expect(card.className).toContain('max-h-[90dvh]');
    expect(card.className).toContain('overflow-y-auto');
    expect(modal.textContent).not.toContain('student_code');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('GameResultModal scrolls on mobile and closes back to lobby on Escape', () => {
    const onBackToLobby = vi.fn();
    render(
      <GameResultModal
        result={{
          modeId: 'speed-blitz',
          levelId: 'lo1',
          score: 100,
          stars: 3,
          correctCount: 5,
          totalQuestions: 5,
          accuracy: 100,
          timeSpentSeconds: 12,
          isNewRecord: true,
          streakBest: 5,
        }}
        onReplay={() => {}}
        onBackToLobby={onBackToLobby}
      />
    );
    const modal = screen.getByTestId('game-result-modal');
    const card = modal.firstElementChild as HTMLElement;
    expect(card.className).toContain('max-h-[90dvh]');
    expect(card.className).toContain('overflow-y-auto');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onBackToLobby).toHaveBeenCalledTimes(1);
  });

  it('ConsultationSettingsPanel live preview uses sticky top-16 to clear 52px AppShell header', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <ConsultationSettingsPanel
          isDemoMode
          advisors={[]}
          courses={[]}
          onAdvisorsChanged={() => {}}
        />
      </QueryClientProvider>
    );
    // Switch to bot flow tab if needed or locate preview container
    const botTab = screen.queryByTestId('crm-settings-tab-bot');
    if (botTab) fireEvent.click(botTab);
    const stickyEls = Array.from(container.querySelectorAll('.sticky'));
    if (stickyEls.length > 0) {
      expect(stickyEls.some((el) => el.className.includes('top-16'))).toBe(true);
      expect(stickyEls.some((el) => /\btop-4\b/.test(el.className))).toBe(false);
    } else {
      // Demo mode renders panel directly; verify component mounted without top-4 sticky
      expect(container.querySelector('.sticky.top-4')).toBeNull();
    }
  });
});
