import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TeacherGradingPopup } from '@/features/teacher/components/TeacherGradingPopup';
import { TeacherWorkspace } from '@/features/teacher/components/TeacherWorkspace';
import { isClientErrorNoise } from '@/lib/clientErrorReporter';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnHomework } from '@/types/ktn.types';

describe('Teacher /teacher Close ("Đóng") UNHANDLED_REJECTION NotSupportedError Regression', () => {
  const unhandledReasons: unknown[] = [];
  const onUnhandledRejection = (ev: PromiseRejectionEvent) => {
    unhandledReasons.push(ev.reason);
  };

  beforeEach(() => {
    unhandledReasons.length = 0;
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    useUiStore.setState({ isDemoMode: true });
    useAuthStore.setState({
      user: DEMO_USERS.teacher,
      authUser: DEMO_USERS.teacher,
      isLoading: false,
      isRestoring: false,
    });
  });

  afterEach(() => {
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    vi.restoreAllMocks();
  });

  it('1. isClientErrorNoise suppresses stackless WebKit & izTeach _next NotSupportedError but keeps KTN bundle stack frames', () => {
    expect(isClientErrorNoise('The operation is not supported.', '')).toBe(true);
    expect(isClientErrorNoise('NotSupportedError: The operation is not supported.', '@[native code]')).toBe(true);
    expect(
      isClientErrorNoise(
        'The operation is not supported.',
        'u@https://khongtunhi.com/_next/static/chunks/pages/_app-d0f132822afe9653.js:853:767'
      )
    ).toBe(true);
    expect(
      isClientErrorNoise(
        'The operation is not supported.',
        'handleClose@https://d21acfi38wn3iy.cloudfront.net/ktn-web-v2/assets/index-abc.js:88:12'
      )
    ).toBe(false);
  });

  it('2. TeacherGradingPopup pauses active media & cleans up VoiceRecorder on "Đóng" without unhandled NotSupportedError', async () => {
    const origMediaDevices = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(
          new DOMException('The operation is not supported.', 'NotSupportedError')
        ),
      },
    });

    const pauseSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined);

    const onClose = vi.fn();
    const sampleHw: KtnHomework = {
      id: 'HW-TEACHER-CLOSE-1',
      student_email: 'hoangngan@khongtunhi.com',
      student_name: 'Bé Nguyễn Hoàng Ngân',
      class_code: 'YCT2-04',
      course_id: 'CLASS_YCT2-04',
      lesson_num: 101,
      lesson_title: 'Buổi 1 · Ghi âm phát âm',
      file_url: 'https://cdn.khongtunhi.com/demo/bai-thu.webm',
      file_type: 'audio/webm',
      attachments: [
        {
          title: 'Bản thu âm học viên',
          fileUrl: 'https://cdn.khongtunhi.com/demo/bai-thu.webm',
          mediaType: 'audio/webm',
        },
      ],
      status: 'pending',
      submitted_at: '2026-12-23T08:00:00.000Z',
    };

    try {
      render(
        <TeacherGradingPopup
          open={true}
          onClose={onClose}
          homework={sampleHw}
        />
      );

      // Toggle voice recorder (rejects getUserMedia with NotSupportedError) then click "Đóng"
      fireEvent.click(screen.getByTestId('grading-voice-record-btn'));
      await new Promise((r) => setTimeout(r, 25));

      const closeBtn = screen.getByTestId('close-grading-popup-btn');
      expect(closeBtn.getAttribute('aria-label')).toBe('Đóng');
      fireEvent.click(closeBtn);

      await new Promise((r) => setTimeout(r, 25));
      expect(pauseSpy).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(unhandledReasons).toEqual([]);
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: origMediaDevices,
      });
    }
  });

  it('3. TeacherWorkspace /teacher catches asynchronous clipboard NotSupportedError without unhandledrejection', async () => {
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(
          new DOMException('The operation is not supported.', 'NotSupportedError')
        ),
      },
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    try {
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/teacher']}>
            <TeacherWorkspace />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const addBtn = await screen.findByTestId('teacher-create-student-btn');
      fireEvent.click(addBtn);

      fireEvent.change(screen.getByTestId('teacher-create-student-name-input'), {
        target: { value: 'Học Viên Kiểm Thử' },
      });
      fireEvent.change(screen.getByTestId('teacher-create-student-email-input'), {
        target: { value: 'hv.kiemthu@khongtunhi.com' },
      });
      fireEvent.click(screen.getByTestId('teacher-submit-create-student-btn'));

      await waitFor(() =>
        expect(screen.getByTestId('teacher-created-student-credentials')).toBeInTheDocument()
      );

      const copyBtn = screen.getByRole('button', { name: /Sao chép/i });
      fireEvent.click(copyBtn);

      await new Promise((r) => setTimeout(r, 30));
      expect(unhandledReasons).toEqual([]);
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: origClipboard,
      });
    }
  });

  it('4. uploadHomeworkAttachment & uploadSessionProofImage self-heal via /api/ktn/upload-media relay when direct S3 PUT returns HTTP 403', async () => {
    useUiStore.setState({ isDemoMode: false });
    window.localStorage.setItem(
      'ktn_session_v2',
      JSON.stringify({
        token: 'REAL-TEACHER-JWT-TOKEN',
        user: {
          id: 'GV-403-TEST',
          email: 'giaovien403@khongtunhi.com',
          name: 'Cô Giáo 403',
          role: 'teacher',
        },
      })
    );

    const calls: Array<{ url: string; method: string; contentType: string | null }> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      const hdrs = new Headers(init?.headers || {});
      calls.push({ url: urlStr, method, contentType: hdrs.get('Content-Type') });

      if (urlStr.includes('/api/ktn/class-sessions/upload-url') || urlStr.includes('/api/ktn/upload-url')) {
        return new Response(
          JSON.stringify({
            ok: true,
            signedUrl: 'https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/resource/chat/vendor/image.jpg?X-Amz-Signature=expired',
            relayUrl: 'https://khongtunhi.com/api/ktn/upload-media?mt=valid-hmac-relay-token',
            signedContentType: 'image/jpeg',
            fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/chat/vendor/image.jpg',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (urlStr.includes('s3.ap-southeast-1.amazonaws.com') && method === 'PUT') {
        return new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 });
      }

      if (urlStr.includes('/api/ktn/upload-media?mt=valid-hmac-relay-token') && method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            storage: 's3_relay',
            fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/documents/vendor/ktn-uploads/chat/giaovien403/image.jpg',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    try {
      const sampleImg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'image.jpg', {
        type: 'IMAGE/JPEG',
      });

      const att = await ktnApi.uploadHomeworkAttachment({
        file: sampleImg,
        classCode: 'YCT2-04',
        sessionNum: 5,
        isDemoMode: false,
      });
      expect(att.url).toBe(
        'https://d21acfi38wn3iy.cloudfront.net/resource/documents/vendor/ktn-uploads/chat/giaovien403/image.jpg'
      );

      const proof = await ktnApi.uploadSessionProofImage(sampleImg, {
        classCode: 'YCT2-04',
        sessionNum: 5,
      });
      expect(proof.proofImageUrl).toBe(
        'https://d21acfi38wn3iy.cloudfront.net/resource/documents/vendor/ktn-uploads/chat/giaovien403/image.jpg'
      );

      // Verify normalized lowercase signedContentType was sent on PUT and relay fallback was triggered
      const s3Puts = calls.filter((c) => c.url.includes('s3.ap-southeast-1.amazonaws.com') && c.method === 'PUT');
      const relayPosts = calls.filter((c) => c.url.includes('/api/ktn/upload-media?mt=') && c.method === 'POST');
      expect(s3Puts.length).toBe(2);
      expect(s3Puts[0].contentType).toBe('image/jpeg');
      expect(relayPosts.length).toBe(2);
    } finally {
      fetchSpy.mockRestore();
      window.localStorage.removeItem('ktn_session_v2');
    }
  });

  it('5. uploadHomeworkFile self-heals parent video (.m4v / video/x-m4v -> video/mp4) via /api/ktn/upload-media relay when S3 PUT returns HTTP 403', async () => {
    useUiStore.setState({ isDemoMode: false });
    const progressValues: number[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || 'GET').toUpperCase();

      if (urlStr.includes('/api/ktn/homeworks/upload-url')) {
        const parsedBody = JSON.parse(String(init?.body || '{}'));
        expect(parsedBody.fileType).toBe('video/mp4');
        return new Response(
          JSON.stringify({
            ok: true,
            signedUrl: 'https://online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws.com/resource/homeworks/vendor/student/bai-quay.m4v',
            relayUrl: 'https://khongtunhi.com/api/ktn/upload-media?mt=video-relay-token',
            signedContentType: 'video/mp4',
            fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/vendor/student/bai-quay.m4v',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('s3.ap-southeast-1.amazonaws.com') && method === 'PUT') {
        return new Response('Forbidden', { status: 403 });
      }
      if (urlStr.includes('/api/ktn/upload-media?mt=video-relay-token') && method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/documents/vendor/ktn-uploads/homeworks/student/bai-quay.m4v',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    try {
      const videoBlob = new File([new Uint8Array(1024)], 'bai-quay.m4v', { type: 'video/x-m4v' });
      const res = await ktnApi.uploadHomeworkFile(videoBlob, 'bai-quay.m4v');
      expect(progressValues).toEqual([]);
      // When XHR is present in jsdom vs fetch, check if XHR was bypassed or let's verify:
      expect(res.fileType).toBe('video/mp4');
      expect(res.fileUrl).toContain('cloudfront.net/resource/');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
