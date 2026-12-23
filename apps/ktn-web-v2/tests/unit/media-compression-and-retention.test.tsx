import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import * as mediaComp from '@/lib/mediaCompression';
import { MessageComposer } from '@/features/chat/components/MessageComposer';
import { AttachmentPreview } from '@/features/chat/components/AttachmentPreview';
import { parseAttachmentFromUrl, encodeAttachmentUrl } from '@/features/chat/services/chatApi';
import { HomeworkPanel } from '@/features/learning/components/HomeworkPanel';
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

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('KTN Auto Media Compression, >30m Video Confirmation, 7-Day Chat Cleanup & 45-Day Proof Retention', () => {
  let harness: any;
  let teacherToken: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false });
    harness = createLocalWorkerHarness();
    teacherToken = signTestSessionToken({
      id: 'GV-LINH-VID',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04'],
    });
    useAuthStore.setState({
      user: {
        id: 'GV-LINH-VID',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
        role: 'teacher',
        assignedClasses: ['YCT2-04'],
      } as any,
    });
  });

  it('MessageComposer shows >30 min confirmation dialog recommending Google Drive / VooV Cloud and blocks >500MB direct upload', async () => {
    vi.spyOn(mediaComp, 'probeVideoMetadata').mockResolvedValue({
      durationSec: 45 * 60,
      width: 1280,
      height: 720,
    });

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

    const fileInput = screen.getByTestId('chat-file-input') as HTMLInputElement;

    // 1. 520MB > 500MB cap -> rejected immediately without staging
    const hugeLecture = new File(['huge'], 'record-60p-520mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(hugeLecture, 'size', { value: 520 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugeLecture] } });

    expect(screen.queryByTestId('composer-staged-attachment')).toBeNull();

    // 2. 60MB > 30 min -> direct upload allowed after explicit confirm + shows 60-day badge
    const mediumLecture = new File(['med'], 'record-45p-60mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(mediumLecture, 'size', { value: 60 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [mediumLecture] } });

    await screen.findByTestId('long-video-confirm-dialog');
    const directBtn = screen.getByTestId('long-video-confirm-direct-btn') as HTMLButtonElement;
    expect(directBtn.disabled).toBe(false);
    fireEvent.click(directBtn);

    expect(await screen.findByTestId('composer-staged-attachment')).toBeInTheDocument();
    expect(screen.getByTestId('chat-video-retention-badge')).toHaveTextContent(/7/);
  });

  it('MessageComposer auto-compresses short video (65MB -> 11MB), displays savings badge, and supports Skip Compression', async () => {
    vi.spyOn(mediaComp, 'probeVideoMetadata').mockResolvedValue({
      durationSec: 45,
      width: 1920,
      height: 1080,
    });

    const compressedFile = new File(['small'], 'clip-compressed.webm', { type: 'video/webm' });
    Object.defineProperty(compressedFile, 'size', { value: 11 * 1024 * 1024 });

    vi.spyOn(mediaComp, 'compressShortVideoIfNeeded').mockImplementation(async (_f, opts) => {
      opts?.onProgress?.(60);
      opts?.onProgress?.(100);
      return {
        file: compressedFile,
        compressed: true,
        durationSec: 45,
        originalBytes: 65 * 1024 * 1024,
        finalBytes: 11 * 1024 * 1024,
      };
    });

    const onSendMock = vi.fn().mockResolvedValue(undefined);
    renderWithQuery(
      <MessageComposer
        roomId="class:YCT2-04"
        classCode="YCT2-04"
        replyingTo={null}
        isSending={false}
        onClearReply={vi.fn()}
        onSend={onSendMock}
      />
    );

    const fileInput = screen.getByTestId('chat-file-input') as HTMLInputElement;
    const rawClip = new File(['raw'], 'clip-45s-65mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(rawClip, 'size', { value: 65 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [rawClip] } });

    expect(await screen.findByTestId('chat-video-compressed-badge')).toHaveTextContent(/65.*11/);
    expect(screen.getByTestId('chat-video-retention-badge')).toHaveTextContent(/7/);
    expect(screen.queryByTestId('chat-large-video-hint')).toBeNull();

    fireEvent.click(screen.getByTestId('chat-send-btn'));
    await waitFor(() => expect(onSendMock).toHaveBeenCalledTimes(1));
    const sentInput = onSendMock.mock.calls[0][0];
    expect(sentInput.attachment.sizeBytes).toBe(11 * 1024 * 1024);
    expect(sentInput.attachment.retentionDays).toBe(7);

    // Now verify Skip Compression via AbortSignal on a 40MB short clip
    vi.spyOn(mediaComp, 'compressShortVideoIfNeeded').mockImplementation((origFile, opts) => {
      return new Promise((resolve) => {
        opts?.onProgress?.(20);
        opts?.signal?.addEventListener('abort', () => {
          resolve({
            file: origFile,
            compressed: false,
            skippedReason: 'aborted',
            durationSec: 45,
            originalBytes: origFile.size,
            finalBytes: origFile.size,
          });
        });
      });
    });

    const raw40 = new File(['raw40'], 'clip-40mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(raw40, 'size', { value: 40 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [raw40] } });

    const skipBtn = await screen.findByTestId('chat-video-skip-compress-btn');
    fireEvent.click(skipBtn);

    expect(await screen.findByTestId('composer-staged-attachment')).toBeInTheDocument();
    expect(screen.queryByTestId('chat-video-compressed-badge')).toBeNull();
    expect(screen.getByTestId('chat-large-video-hint')).toBeInTheDocument();
  });

  it('HomeworkPanel compresses 70MB short video under 50MB gate and rejects >30 min video with Drive recommendation', async () => {
    const compressedHwVid = new File(['hwcmp'], 'doc-bai-compressed.mp4', { type: 'video/mp4' });
    Object.defineProperty(compressedHwVid, 'size', { value: 12 * 1024 * 1024 });

    vi.spyOn(mediaComp, 'probeVideoMetadata').mockResolvedValueOnce({
      durationSec: 55,
      width: 1280,
      height: 720,
    });
    vi.spyOn(mediaComp, 'compressShortVideoIfNeeded').mockResolvedValueOnce({
      file: compressedHwVid,
      compressed: true,
      durationSec: 55,
      originalBytes: 70 * 1024 * 1024,
      finalBytes: 12 * 1024 * 1024,
    });

    renderWithQuery(
      <HomeworkPanel
        courseId="CLASS_YCT2-04"
        lessonNum={301}
        lessonTitle="Buổi 3"
        classCode="YCT2-04"
        existingSubmission={null}
        isSubmitting={false}
        onSubmitHomework={vi.fn()}
      />
    );

    const hwInput = screen.getByTestId('homework-file-input') as HTMLInputElement;
    const raw70 = new File(['raw70'], 'bai-tap-70mb.mp4', { type: 'video/mp4' });
    Object.defineProperty(raw70, 'size', { value: 70 * 1024 * 1024 });
    fireEvent.change(hwInput, { target: { files: [raw70] } });

    expect(await screen.findByTestId('homework-selected-file-card')).toHaveTextContent(
      'doc-bai-compressed.mp4'
    );

    // > 30 min rejected with Google Drive recommendation
    vi.spyOn(mediaComp, 'probeVideoMetadata').mockResolvedValueOnce({
      durationSec: 40 * 60,
      width: 1280,
      height: 720,
    });
    const longVid = new File(['long'], 'dai-40p.mp4', { type: 'video/mp4' });
    Object.defineProperty(longVid, 'size', { value: 45 * 1024 * 1024 });
    fireEvent.change(hwInput, { target: { files: [longVid] } });

    expect(await screen.findByTestId('homework-submit-error')).toHaveTextContent(/Google Drive/i);
  });

  it('AttachmentPreview & chatApi handle expired 60-day video metadata cleanly without rendering <video>', () => {
    const encoded = encodeAttachmentUrl({
      kind: 'video',
      name: 'buoi-5.mp4',
      url: 'https://d21acfi38wn3iy.cloudfront.net/resource/chat/buoi-5.mp4',
      sizeBytes: 12_000_000,
      compressedFromBytes: 68_000_000,
      retentionDays: 60,
      expiresAt: '2026-12-30T00:00:00.000Z',
    });
    const parsedActive = parseAttachmentFromUrl(encoded);
    expect(parsedActive?.compressedFromBytes).toBe(68_000_000);
    expect(parsedActive?.retentionDays).toBe(60);
    expect(parsedActive?.expired).toBeUndefined();

    const parsedExpired = parseAttachmentFromUrl(
      '#kind=video&name=buoi-5.mp4&retention=60&expired=1&expiredAt=2026-11-22T00:00:00.000Z'
    );
    expect(parsedExpired?.expired).toBe(true);
    expect(parsedExpired?.url).toBe('');

    renderWithQuery(<AttachmentPreview attachment={parsedExpired} isOwn={false} />);
    expect(screen.getByTestId('chat-video-expired-notice')).toHaveTextContent(/60 ngày/);
    expect(screen.queryByTestId('chat-video-player')).toBeNull();
  });

  it('Worker attaches 60-day retention on POST /api/ktn/messages and daily cron cleans videos >60d while preserving fresh videos & old images', async () => {
    // 1. Send new video message via Worker POST /api/ktn/messages
    const sendRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: 'class:YCT2-04',
          classCode: 'YCT2-04',
          content: 'Video chữa phát âm',
          attachmentUrl:
            'https://d21acfi38wn3iy.cloudfront.net/resource/chat/demo/chua-bai.mp4#kind=video&name=chua-bai.mp4&bytes=10485760',
          clientMessageId: 'cmsg-vid-ret-1',
        }),
      }),
      harness.env,
      { waitUntil: () => {} }
    );
    expect(sendRes.status).toBe(200);
    const sendData = await sendRes.json();
    expect(sendData.message.attachment_url).toContain('retention=7');
    expect(sendData.message.attachment_url).toContain('expiresAt=');

    // 2. Seed >7d video (10d old), 3d fresh video, and >80d old image directly in DB
    const nowMs = Date.now();
    const old65dIso = new Date(nowMs - 10 * 86400 * 1000).toISOString();
    const fresh10dIso = new Date(nowMs - 3 * 86400 * 1000).toISOString();
    const old80dIso = new Date(nowMs - 80 * 86400 * 1000).toISOString();

    harness.state.tables.ktn_messages.push(
      {
        id: 'MSG-VID-OLD-65D',
        room_id: 'YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Linh',
        sender_role: 'teacher',
        content: 'Nhận xét buổi 10 đây nhé cả lớp',
        attachment_url:
          'https://d21acfi38wn3iy.cloudfront.net/resource/chat/demo/old-record.mp4#kind=video&name=old-record.mp4&bytes=52428800',
        created_at: old65dIso,
      },
      {
        id: 'MSG-VID-FRESH-10D',
        room_id: 'YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Linh',
        sender_role: 'teacher',
        content: 'Video mới 10 ngày',
        attachment_url:
          'https://d21acfi38wn3iy.cloudfront.net/resource/chat/demo/fresh.mp4#kind=video&name=fresh.mp4',
        created_at: fresh10dIso,
      },
      {
        id: 'MSG-IMG-OLD-80D',
        room_id: 'YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Linh',
        sender_role: 'teacher',
        content: 'Ảnh vở đẹp',
        attachment_url:
          'https://d21acfi38wn3iy.cloudfront.net/resource/chat/demo/photo.jpg#kind=image&name=photo.jpg',
        created_at: old80dIso,
      }
    );

    const mockR2Delete = vi.fn().mockResolvedValue(undefined);
    harness.env.KTN_MEDIA_BUCKET = { delete: mockR2Delete };

    const waitPromises: Promise<unknown>[] = [];
    await harness.workerModule.scheduled(
      { cron: '0 3 * * *', scheduledTime: nowMs },
      harness.env,
      { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
    );
    await Promise.allSettled(waitPromises);

    const oldVid = harness.state.tables.ktn_messages.find((m: any) => m.id === 'MSG-VID-OLD-65D');
    const freshVid = harness.state.tables.ktn_messages.find((m: any) => m.id === 'MSG-VID-FRESH-10D');
    const oldImg = harness.state.tables.ktn_messages.find((m: any) => m.id === 'MSG-IMG-OLD-80D');

    expect(oldVid.attachment_url).toMatch(/^#.*expired=1/);
    expect(oldVid.attachment_url).not.toContain('cloudfront.net');
    expect(oldVid.content).toContain('Nhận xét buổi 10 đây nhé cả lớp');
    expect(oldVid.content).toContain('7 ngày');
    expect(mockR2Delete).toHaveBeenCalledWith('resource/chat/demo/old-record.mp4');

    // Fresh video & old image preserved untouched
    expect(freshVid.attachment_url).toContain('fresh.mp4');
    expect(freshVid.attachment_url).not.toContain('expired=1');
    expect(oldImg.attachment_url).toContain('photo.jpg');
  });

  it('Exports 7-day chat video retention, 45-day proof image retention, 60s auto-compress cutoff, and 500MB max cap', () => {
    expect(mediaComp.CHAT_VIDEO_RETENTION_DAYS).toBe(7);
    expect(mediaComp.PROOF_IMAGE_RETENTION_DAYS).toBe(45);
    expect(mediaComp.AUTO_COMPRESS_VIDEO_MAX_DURATION_SEC).toBe(60);
    expect(mediaComp.MAX_RAW_VIDEO_BEFORE_COMPRESS_BYTES).toBe(500 * 1024 * 1024);
    expect(mediaComp.PROOF_IMAGE_MAX_DIM).toBe(1280);
    expect(mediaComp.PROOF_IMAGE_COMPRESS_MIN_BYTES).toBe(250 * 1024);
    expect(mediaComp.AUTO_COMPRESS_IMAGE_MIN_BYTES).toBe(500 * 1024);
  });
});
