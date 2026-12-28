import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MessageComposer } from '../../src/features/chat/components/MessageComposer';
import { MessageBubble } from '../../src/features/chat/components/MessageBubble';
import {
  clearStoredSession,
  ktnApi,
  saveStoredSession,
} from '../../src/services/api/ktnApiClient';
import { setLastClientActionForTest } from '../../src/lib/clientErrorReporter';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
import type { ChatMessage } from '../../src/features/chat/types/chat.types';

const KTN_ORIGIN = 'https://khongtunhi.com';

function makeSizedFile(name: string, type: string, sizeBytes: number): File {
  const f = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], name, { type });
  Object.defineProperty(f, 'size', { value: sizeBytes, configurable: true });
  return f;
}

describe('v3.14.34 /suc-khoe-web upload & retry regressions', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearStoredSession();
    setLastClientActionForTest('');
    useUiStore.setState({ toasts: [], isDemoMode: false });
    useAuthStore.setState({
      user: {
        id: 'GV-026',
        code: 'GV026',
        email: 'gv026@khongtunhi.com',
        name: 'Cô Tào Quỳnh',
        role: 'teacher',
        roles: ['teacher'],
        token: 'jwt-gv026',
        classCode: 'ONTAP-HSK3',
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      authUser: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    delete (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean })
      .__KTN_ENABLE_WATCHDOG_IN_TEST__;
    clearStoredSession();
    vi.restoreAllMocks();
  });

  it('1. MessageComposer rejects 105MB PDF with 100MB limit toast (not 500MB) and stages 5MB PDF', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        roomId="class:ONTAP-HSK3"
        classCode="ONTAP-HSK3"
        replyingTo={null}
        isSending={false}
        onClearReply={vi.fn()}
        onSend={onSend}
      />
    );

    const fileInput = screen.getByTestId('chat-file-input');
    const oversizedPdf = makeSizedFile('giao-trinh-105mb.pdf', 'application/pdf', 105 * 1024 * 1024);
    fireEvent.change(fileInput, { target: { files: [oversizedPdf] } });

    await waitFor(() => {
      const toasts = useUiStore.getState().toasts;
      expect(toasts.length).toBeGreaterThanOrEqual(1);
    });

    const toast = useUiStore.getState().toasts[useUiStore.getState().toasts.length - 1];
    expect(toast.variant).toBe('error');
    expect(toast.title).toContain('100MB');
    expect(toast.description).toContain('100MB');
    expect(toast.description).not.toContain('500MB');
    expect(screen.queryByTestId('composer-staged-attachment')).not.toBeInTheDocument();

    const validPdf = makeSizedFile('bai-tap-5mb.pdf', 'application/pdf', 5 * 1024 * 1024);
    fireEvent.change(fileInput, { target: { files: [validPdf] } });

    await waitFor(() => {
      expect(screen.getByTestId('composer-staged-attachment')).toBeInTheDocument();
    });
    expect(screen.getByTestId('composer-staged-attachment').textContent).toContain('bai-tap-5mb.pdf');
  });

  it('2. MessageBubble clicking Retry with a rejecting onRetry emits zero unhandledrejection events', async () => {
    const rejections: unknown[] = [];
    const onRejection = (ev: PromiseRejectionEvent) => {
      rejections.push(ev.reason);
    };
    window.addEventListener('unhandledrejection', onRejection);

    const failedMsg: ChatMessage = {
      id: 'tmp-fail-1',
      room_id: 'class:ONTAP-HSK3',
      sender_email: 'gv026@khongtunhi.com',
      sender_name: 'Cô Tào Quỳnh',
      sender_role: 'teacher',
      content: 'Tệp tài liệu lớn',
      created_at: new Date().toISOString(),
      status: 'failed',
    };

    const rejectingRetry = vi.fn().mockImplementation(async () => {
      throw new Error('Tệp tài liệu vượt quá giới hạn tối đa 100MB/tệp.');
    });

    try {
      render(
        <MessageBubble
          message={failedMsg}
          currentUserEmail="gv026@khongtunhi.com"
          viewerRole="teacher"
          canManagePin={true}
          onReply={vi.fn()}
          onReact={vi.fn()}
          onPinMessage={vi.fn()}
          onRetry={rejectingRetry}
        />
      );

      fireEvent.click(screen.getByTestId('retry-failed-message-btn'));
      expect(rejectingRetry).toHaveBeenCalledTimes(1);

      // Flush microtasks/timers so any unhandled rejection would have surfaced
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(rejections).toHaveLength(0);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
  });

  it('3. uploadSessionProofImage recovers on outer retry after transient 502 and reports status 0 network error on TypeError', async () => {
    saveStoredSession({
      id: 'GV-016',
      code: 'GV016',
      email: 'gv016@khongtunhi.com',
      name: 'Cô Đào Nhẫn',
      role: 'teacher',
      roles: ['teacher'],
      token: 'jwt-gv016',
      classCode: 'HSK2-01',
      hasLiveClass: true,
      hasOnlineCourses: false,
      onlineCourses: [],
    });
    (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean })
      .__KTN_ENABLE_WATCHDOG_IN_TEST__ = true;

    const proofFile = new File([new Uint8Array([0x52, 0x49, 0x46, 0x46])], 'proof.webp', {
      type: 'image/webp',
    });

    const reportedEvents: Array<Record<string, unknown>> = [];
    let uploadCalls = 0;

    globalThis.fetch = (async (input, init) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/api/ktn/watchdog/ingest')) {
        const body = JSON.parse(String(init?.body || '{}'));
        reportedEvents.push(body);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/api/ktn/upload-url')) {
        return new Response(
          JSON.stringify({
            ok: true,
            signedUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-1`,
            relayUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-1`,
            fileUrl: `${KTN_ORIGIN}/api/ktn/media/teaching-proofs/proof.webp`,
            s3Key: 'teaching-proofs/proof.webp',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/api/ktn/upload-media')) {
        uploadCalls += 1;
        // First outer round fails both PUT and POST fallback with 502; second outer round succeeds
        if (uploadCalls <= 2) {
          return new Response(JSON.stringify({ ok: false, message: 'Bad Gateway' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            fileUrl: `${KTN_ORIGIN}/api/ktn/media/teaching-proofs/proof.webp`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const recovered = await ktnApi.uploadSessionProofImage(proofFile, {
      classCode: 'HSK2-01',
      sessionNum: 5,
    });
    expect(recovered.proofImageUrl).toContain('proof.webp');
    expect(uploadCalls).toBe(3);
    expect(reportedEvents).toHaveLength(0);

    // Persistent network drop must throw status 0 + isNetworkError: true (never fake 502)
    setLastClientActionForTest('');
    globalThis.fetch = (async (input, init) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/api/ktn/watchdog/ingest')) {
        const body = JSON.parse(String(init?.body || '{}'));
        reportedEvents.push(body);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/api/ktn/upload-url')) {
        return new Response(
          JSON.stringify({
            ok: true,
            signedUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-2`,
            relayUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-2`,
            fileUrl: `${KTN_ORIGIN}/api/ktn/media/teaching-proofs/proof2.webp`,
            s3Key: 'teaching-proofs/proof2.webp',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/api/ktn/upload-media')) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    let thrown: unknown = null;
    try {
      await ktnApi.uploadSessionProofImage(proofFile, { classCode: 'HSK2-01', sessionNum: 6 });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeTruthy();
    expect((thrown as { status?: number }).status).toBe(0);
    expect((thrown as { isNetworkError?: boolean }).isNetworkError).toBe(true);
    expect((thrown as { code?: string }).code).toBe('PROOF_UPLOAD_NETWORK_ERROR');

    await waitFor(() => {
      expect(reportedEvents.length).toBeGreaterThanOrEqual(1);
    });
    expect(reportedEvents[0].kind).toBe('network_timeout');
    expect(reportedEvents[0].statusCode).toBe(0);
    expect(reportedEvents[0].errorCode).toBe('PROOF_UPLOAD_NETWORK_ERROR');
  });
});
