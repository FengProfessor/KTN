import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { StudentTuitionReminderOverlay } from '@/features/tuition/StudentTuitionReminderOverlay';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { ChatMessage } from '@/features/chat/types/chat.types';
import type { KtnStudentSelfTuitionResponse } from '@/types/ktn.types';

const MOCK_ARENA_INVITE_MSG: ChatMessage = {
  id: 'msg-arena-4829',
  room_id: 'CLASS_YCT2-01',
  class_code: 'YCT2-01',
  sender_email: 'gv.linh@khongtunhi.com',
  sender_name: 'Cô Linh',
  sender_role: 'teacher',
  content:
    '🎮 [Đấu trường từ vựng] Cô vừa mở phòng thi đấu lớp YCT2-01 — Mã phòng 4 số: 4829. Các em mở mục Trò chơi -> Đấu 1v1 -> Nhập mã 4829 để vào so tài trực tiếp nhé!',
  created_at: '2026-12-23T01:00:00Z',
  status: 'sent',
};

const MOCK_TUITION_RESPONSE: KtnStudentSelfTuitionResponse = {
  ok: true,
  todayYmd: '2026-12-23',
  shouldShowOverlay: true,
  strictLock: false,
  overlayItems: [
    {
      classCode: 'YCT2-01',
      className: 'YCT 2 Lớp 01',
      cycleLabel: 'Tháng 12/2026',
      markedFullyPaid: false,
      overlayMode: 'blocking_modal',
      strictLock: false,
      bankNote: '',
      rawStatus: 'unpaid',
      effectiveStatus: 'due_soon',
      daysUntilDue: 2,
      dueDate: '2026-12-25',
      amountDue: 1200000,
      amountPaid: 0,
      remainingAmount: 1200000,
      needsReminder: true,
      showOverlay: true,
      urgency: 'medium',
      paymentInfo: {
        bankId: 'VCB',
        bankName: 'Vietcombank',
        accountNo: '0123456789',
        accountName: 'HOC VIEN KHONG TU NHI',
        transferContent: 'HP YCT201 BE AN',
        qrUrl: 'https://img.vietqr.io/image/VCB-0123456789-compact.png',
        hotline: '0900000000',
        hasBankAccount: true,
      },
    },
  ],
  bannerItems: [],
  allItems: [],
  paymentConfig: {
    bankId: 'VCB',
    bankName: 'Vietcombank',
    accountNo: '0123456789',
    accountName: 'HOC VIEN KHONG TU NHI',
    transferContent: 'HP YCT201 BE AN',
    qrUrl: 'https://img.vietqr.io/image/VCB-0123456789-compact.png',
    hotline: '0900000000',
    hasBankAccount: true,
  },
};

describe('Arena invite deep-link & StudentTuitionReminderOverlay 3-field copy buttons', () => {
  const writeTextSpy = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.restoreAllMocks();
    writeTextSpy.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });
    sessionStorage.clear();
    useUiStore.setState({ lang: 'vi', isDemoMode: false, toasts: [] });
    useAuthStore.setState({
      user: {
        email: 'be.an@khongtunhi.com',
        name: 'Bé Minh An',
        role: 'student',
      } as never,
    });
  });

  it('detects 4-digit arena invite message and navigates to /games?tab=pvp&roomCode=4829', () => {
    const onNavigatePath = vi.fn();
    render(
      <MemoryRouter>
        <MessageBubble
          message={MOCK_ARENA_INVITE_MSG}
          currentUserEmail="be.an@khongtunhi.com"
          viewerRole="student"
          roomClassCode="YCT2-01"
          canManagePin={false}
          onReply={vi.fn()}
          onReact={vi.fn()}
          onPinMessage={vi.fn()}
          onNavigatePath={onNavigatePath}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('chat-arena-invite-card')).toBeInTheDocument();
    const joinBtn = screen.getByTestId('chat-arena-join-btn-4829');
    fireEvent.click(joinBtn);
    expect(onNavigatePath).toHaveBeenCalledWith('/games?tab=pvp&roomCode=4829');
  });

  it('provides 3 separate copy buttons (account, amount, content) that copy individual values without merging', async () => {
    vi.spyOn(ktnApi, 'getMyTuition').mockResolvedValue(MOCK_TUITION_RESPONSE);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/student']}>
          <StudentTuitionReminderOverlay />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const accBtn = await screen.findByTestId('tuition-copy-account-btn');
    const amountBtn = screen.getByTestId('tuition-copy-amount-btn');
    const contentBtn = screen.getByTestId('tuition-copy-content-btn');

    fireEvent.click(accBtn);
    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenLastCalledWith('0123456789');
    });

    fireEvent.click(amountBtn);
    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenLastCalledWith('1200000');
    });

    fireEvent.click(contentBtn);
    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenLastCalledWith('HP YCT201 BE AN');
    });
  });
});
