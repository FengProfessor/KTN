import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { StudentTuitionReminderOverlay } from '@/features/tuition/StudentTuitionReminderOverlay';
import { BlogPreviewModal } from '@/features/blog/components/BlogPreviewModal';
import { ScopedHtmlEditorPane } from '@/features/blog/components/ScopedHtmlEditorPane';
import { sanitizeClientHtml } from '@/features/blog/htmlImportUtils';
import type { KtnStudentSelfTuitionResponse } from '@/types/ktn.types';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

describe('KTN P0 UI Security Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false, toasts: [] });
    vi.restoreAllMocks();
  });

  it('1. Prevents ?tuition=open URL param from bypassing strictLock on /learning', async () => {
    useAuthStore.setState({ user: { ...DEMO_USERS.student_both, hasOnlineCourses: false, onlineCourses: [] }, isRestoring: false });
    const lockedPayload: KtnStudentSelfTuitionResponse = {
      ok: true,
      todayYmd: '2026-12-03',
      shouldShowOverlay: true,
      strictLock: true,
      paymentConfig: {
        bankId: 'MB',
        bankName: 'MBBank',
        accountNo: '0988974685',
        accountName: 'HOC VIEN KHONG TU NHI',
        transferContent: 'KTN HOC PHI YCT2-04',
        qrUrl: 'https://img.vietqr.io/image/MB-0988974685-compact2.png',
        hotline: '0988974685',
        hasBankAccount: true,
      },
      overlayItems: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT2 Nhóm 04',
          cycleLabel: 'Học phí Tháng 12',
          markedFullyPaid: false,
          overlayMode: 'blocking_modal',
          strictLock: true,
          bankNote: '',
          rawStatus: 'unpaid',
          dueDate: '2026-11-20',
          effectiveStatus: 'overdue',
          daysUntilDue: -13,
          amountDue: 1080000,
          amountPaid: 0,
          remainingAmount: 1080000,
          showOverlay: true,
          needsReminder: true,
          urgency: 'high',
          paymentInfo: {
            bankId: 'MB',
            bankName: 'MBBank',
            accountNo: '0988974685',
            accountName: 'HOC VIEN KHONG TU NHI',
            transferContent: 'KTN HOC PHI YCT2-04',
            qrUrl: 'https://img.vietqr.io/image/MB-0988974685-compact2.png',
            hotline: '0988974685',
            hasBankAccount: true,
          },
        },
      ],
      bannerItems: [],
      allItems: [],
    };
    vi.spyOn(ktnApi, 'getMyTuition').mockResolvedValue(lockedPayload);

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/learning?tuition=open']}>
          <StudentTuitionReminderOverlay />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findByTestId('student-tuition-overlay');
    expect(screen.queryByTestId('student-tuition-snooze-btn')).toBeNull();
  });

  it('2. BlogPreviewModal & ScopedHtmlEditorPane render empty before async DOMPurify resolves (zero first-render XSS)', async () => {
    const xssPayload = `<div class="ktn-callout ktn-callout-tip" data-ktn-callout="tip">Mẹo hay</div><img src="x" onerror="window.__xss=1"><style>body{display:none}</style><iframe src="https://evil.example.com/phish"></iframe><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>`;

    const { container: c1 } = render(
      <BlogPreviewModal
        open={true}
        title="Bài thử"
        category="goc-phu-huynh"
        coverImageUrl=""
        coverImageAlt=""
        authorDisplayName="Cô Lan"
        authorTitle="Giáo viên"
        contentHtml={xssPayload}
        renderMode="scoped_html"
        faqs={[]}
        ctaPreset="kids_chinese"
        readingTimeMinutes={3}
        onClose={() => {}}
      />
    );
    expect(c1.innerHTML).not.toContain('onerror');
    expect(c1.innerHTML).not.toContain('evil.example.com');

    const { container: c2 } = render(
      <ScopedHtmlEditorPane
        contentHtml={xssPayload}
        customCss=""
        layoutWidth="standard"
        onChangeHtml={() => {}}
        onChangeCss={() => {}}
        onChangeLayoutWidth={() => {}}
        onOpenFileImport={() => {}}
        onOpenMediaLibrary={() => {}}
        onInsertTrackingLink={() => {}}
        onSwitchToEditorial={() => {}}
      />
    );
    const scopedPreview = c2.querySelector('.ktn-scoped-article')!;
    expect(scopedPreview).toBeTruthy();
    expect(scopedPreview.innerHTML).toBe('');

    await waitFor(() => {
      expect(scopedPreview.innerHTML).toContain('Mẹo hay');
    });
    expect(scopedPreview.innerHTML).not.toContain('onerror');
    expect(scopedPreview.innerHTML).not.toContain('evil.example.com');
    expect(scopedPreview.innerHTML).not.toContain('display:none');
    expect(scopedPreview.innerHTML).toContain('sandbox="allow-scripts allow-same-origin allow-presentation"');

    const cleanEditorial = await sanitizeClientHtml(xssPayload, 'editorial');
    expect(cleanEditorial).toContain('data-ktn-callout="tip"');
    expect(cleanEditorial).toContain('class="ktn-callout ktn-callout-tip"');
    expect(cleanEditorial).not.toContain('evil.example.com');
  });
});
