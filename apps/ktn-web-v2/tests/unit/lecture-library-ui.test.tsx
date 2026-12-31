import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LectureLibraryPage } from '@/features/lectures/LectureLibraryPage';
import { parseLectureBulkFileDefaults } from '@/features/lectures/LectureBulkUploadModal';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { AppRouter } from '@/app/router/AppRouter';
import { ktnApi, saveStoredSession } from '@/services/api/ktnApiClient';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnLectureDeckItem, KtnLectureListResponse } from '@/types/ktn.types';

const SAMPLE_TRACKS = [
  { id: 'LO_1' as const, labelVi: 'Lộ 1', labelEn: 'Track 1' },
  { id: 'LO_2' as const, labelVi: 'Lộ 2', labelEn: 'Track 2' },
];

const SAMPLE_LECTURE_LO1: KtnLectureDeckItem = {
  id: 'lec_lo1_01',
  trackId: 'LO_1',
  title: 'Bài 1 — Xin chào Pinyin',
  lessonNumber: 1,
  description: 'Giới thiệu phát âm thanh mẫu và vận mẫu.',
  fileName: 'lo1-bai1.html',
  fileSize: 42_000,
  sortOrder: 0,
  active: true,
  uploadedByName: 'Quản lý cấp cao',
  createdAt: '2026-12-20T08:00:00.000Z',
  updatedAt: '2026-12-20T08:00:00.000Z',
};

function renderPage(ui: React.ReactElement, initialRoute = '/lectures') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Kho bài giảng HTML theo Lộ — UI & RBAC', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.getState().setDemoMode(false);
    useUiStore.getState().setLang('vi');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hiển thị đầy đủ nút đăng tải/sửa/xóa cho cả Senior và Ops Admin, tuyệt đối không có nút tải xuống', async () => {
    for (const tier of ['senior', 'ops'] as const) {
      const adminUser = {
        ...DEMO_USERS.admin,
        email: tier === 'ops' ? 'ops@khongtunhi.com' : 'quanly@khongtunhi.com',
        adminTier: tier,
      };
      useAuthStore.setState({
        user: adminUser,
        authUser: adminUser,
        isLoading: false,
        isRestoring: false,
        error: null,
      });
      const resp: KtnLectureListResponse = {
        ok: true,
        canManage: true,
        tracks: SAMPLE_TRACKS,
        allowedTracks: ['LO_1', 'LO_2'],
        teacherClasses: [],
        countsByTrack: { LO_1: 1, LO_2: 0 },
        items: [SAMPLE_LECTURE_LO1],
      };
      vi.spyOn(ktnApi, 'getLectures').mockResolvedValue(resp);
      const uploadSpy = vi.spyOn(ktnApi, 'uploadLecture').mockResolvedValue({
        ok: true,
        lecture: { ...SAMPLE_LECTURE_LO1, id: 'lec_new_01', title: 'Bài mới test' },
      });

      const { unmount } = renderPage(<LectureLibraryPage />, '/admin/lectures');

      expect(await screen.findByTestId('lecture-upload-open-btn')).toBeInTheDocument();
      expect(screen.getByTestId('lecture-edit-btn-lec_lo1_01')).toBeInTheDocument();
      expect(screen.getByTestId('lecture-delete-btn-lec_lo1_01')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /tải xuống|download/i })).not.toBeInTheDocument();

      // Test uploading a .html file (also checks z-[130] below ToastViewport z-[200] and auto-detect when track untouched)
      fireEvent.click(screen.getByTestId('lecture-upload-open-btn'));
      const modal = await screen.findByTestId('lecture-upload-modal');
      expect(modal).toBeInTheDocument();
      expect(modal.className).toContain('z-[130]');
      expect(modal.className).not.toContain('z-[9999]');

      fireEvent.change(screen.getByTestId('lecture-form-title'), {
        target: { value: 'Bài mới test' },
      });
      const htmlFile = new File(['<!DOCTYPE html><html><body><h1>Hi</h1></body></html>'], 'Lo2_Bai03.html', {
        type: 'text/html',
      });
      fireEvent.change(screen.getByTestId('lecture-form-file'), {
        target: { files: [htmlFile] },
      });
      expect(screen.getByTestId('lecture-form-track')).toHaveValue('LO_2');
      expect(screen.getByTestId('lecture-form-lesson')).toHaveValue(3);
      fireEvent.click(screen.getByTestId('lecture-form-submit'));

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledTimes(1);
      });
      unmount();
    }
  });

  it('giáo viên chỉ thấy lộ được phân công và mở trình chiếu sandbox không có allow-downloads / allow-same-origin', async () => {
    const teacherUser = { ...DEMO_USERS.teacher };
    useAuthStore.setState({
      user: teacherUser,
      authUser: teacherUser,
      isLoading: false,
      isRestoring: false,
      error: null,
    });
    vi.spyOn(ktnApi, 'getLectures').mockResolvedValue({
      ok: true,
      canManage: false,
      tracks: [SAMPLE_TRACKS[0]],
      allowedTracks: ['LO_1'],
      teacherClasses: [{ id: 'LO1-N01', name: 'Lộ 1 · Nhóm 1', trackId: 'LO_1', tracks: ['LO_1'] }],
      countsByTrack: { LO_1: 1 },
      items: [SAMPLE_LECTURE_LO1],
    });
    vi.spyOn(ktnApi, 'launchLecture').mockResolvedValue({
      ok: true,
      launchUrl: '/api/ktn/lectures/lec_lo1_01/view?mt=signed.token',
      expiresInSec: 180,
      lecture: SAMPLE_LECTURE_LO1,
    });

    renderPage(<LectureLibraryPage />, '/lectures');

    expect(await screen.findByTestId('teacher-allowed-track-LO_1')).toBeInTheDocument();
    expect(screen.queryByTestId('lecture-track-pills')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lecture-upload-open-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lecture-edit-btn-lec_lo1_01')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lecture-delete-btn-lec_lo1_01')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('lecture-open-btn-lec_lo1_01'));
    const viewerModal = await screen.findByTestId('lecture-viewer-modal');
    // Portaled directly under document.body with !m-0 so space-y-4 never shifts it down
    expect(viewerModal.parentElement).toBe(document.body);
    expect(viewerModal.className).toContain('!m-0');

    const iframe = await screen.findByTestId('lecture-viewer-iframe');
    expect(iframe).toHaveAttribute('src', '/api/ktn/lectures/lec_lo1_01/view?mt=signed.token');
    const sandboxAttr = iframe.getAttribute('sandbox') || '';
    expect(sandboxAttr).toContain('allow-scripts');
    expect(sandboxAttr).toContain('allow-same-origin');
    expect(sandboxAttr).toContain('allow-popups');
    expect(sandboxAttr).toContain('allow-popups-to-escape-sandbox');
    expect(sandboxAttr).not.toContain('allow-downloads');
    expect(sandboxAttr).not.toContain('allow-top-navigation');
    const allowAttr = iframe.getAttribute('allow') || '';
    expect(allowAttr).toContain('microphone');
    expect(allowAttr).toContain('fullscreen');
    expect(allowAttr).toContain('autoplay');

    // Collapsible slim top bar
    expect(screen.getByTestId('lecture-viewer-header')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lecture-viewer-hide-bar-btn'));
    expect(screen.queryByTestId('lecture-viewer-header')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lecture-viewer-show-bar-btn'));
    expect(screen.getByTestId('lecture-viewer-header')).toBeInTheDocument();

    expect(screen.getByTestId('lecture-viewer-watermark')).toBeInTheDocument();
    expect(screen.getByTestId('lecture-viewer-fullscreen-btn')).toBeInTheDocument();
    expect(screen.getByTestId('lecture-viewer-reload-btn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tải xuống|download/i })).not.toBeInTheDocument();
  });

  it('tự nhận diện Lộ/số buổi khi đăng hàng loạt và chỉ thử lại đúng tệp lỗi', async () => {
    expect(parseLectureBulkFileDefaults('Lo1_Bai01.html', 'OTHER')).toEqual({
      trackId: 'LO_1',
      lessonNumber: 1,
      title: 'Lo1 Bai01',
    });
    expect(parseLectureBulkFileDefaults('Lo2_Buoi05.html', 'OTHER')).toEqual({
      trackId: 'LO_2',
      lessonNumber: 5,
      title: 'Lo2 Buoi05',
    });
    expect(parseLectureBulkFileDefaults('HSK1_Bai02.html', 'OTHER')).toEqual({
      trackId: 'HSK',
      lessonNumber: 2,
      title: 'HSK1 Bai02',
    });

    const adminUser = {
      ...DEMO_USERS.admin,
      email: 'quanly@khongtunhi.com',
      adminTier: 'senior' as const,
    };
    useAuthStore.setState({
      user: adminUser,
      authUser: adminUser,
      isLoading: false,
      isRestoring: false,
      error: null,
    });
    vi.spyOn(ktnApi, 'getLectures').mockResolvedValue({
      ok: true,
      canManage: true,
      tracks: [
        ...SAMPLE_TRACKS,
        { id: 'HSK', labelVi: 'HSK', labelEn: 'HSK' },
      ],
      allowedTracks: ['LO_1', 'LO_2', 'HSK'],
      teacherClasses: [],
      countsByTrack: { LO_1: 1, LO_2: 0, HSK: 0 },
      items: [SAMPLE_LECTURE_LO1],
    });

    let failLo2Once = true;
    const uploadedNames: string[] = [];
    const uploadSpy = vi.spyOn(ktnApi, 'uploadLecture').mockImplementation(async (payload) => {
      uploadedNames.push(payload.file.name);
      if (payload.file.name === 'Lo2_Buoi05.html' && failLo2Once) {
        failLo2Once = false;
        throw new Error('Mạng chập chờn tạm thời');
      }
      return {
        ok: true,
        lecture: {
          ...SAMPLE_LECTURE_LO1,
          id: `lec_${payload.file.name}`,
          title: payload.title,
        },
      };
    });

    renderPage(<LectureLibraryPage />, '/admin/lectures');

    fireEvent.click(await screen.findByTestId('lecture-bulk-upload-open-btn'));
    const bulkModal = await screen.findByTestId('bulk-lecture-modal');
    expect(bulkModal.parentElement).toBe(document.body);
    expect(bulkModal.className).toContain('z-[130]');
    expect(bulkModal.className).not.toContain('z-[9999]');

    const file1 = new File(['<html><body><h1>1</h1></body></html>'], 'Lo1_Bai01.html', {
      type: 'text/html',
    });
    const file2 = new File(['<html><body><h1>2</h1></body></html>'], 'Lo2_Buoi05.html', {
      type: 'text/html',
    });
    fireEvent.change(screen.getByTestId('bulk-lecture-file-input'), {
      target: { files: [file1, file2] },
    });

    expect(await screen.findByTestId('bulk-lecture-row-Lo1_Bai01.html')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-lecture-row-Lo2_Buoi05.html')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('bulk-lecture-submit-btn'));

    const retryBtn = await screen.findByTestId('bulk-lecture-retry-btn');
    expect(retryBtn).toHaveTextContent('(1)');
    expect(screen.queryByTestId('bulk-lecture-submit-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('bulk-lecture-summary')).toBeInTheDocument();
    expect(uploadSpy).toHaveBeenCalledTimes(2);

    // Retry must upload ONLY the failed file (Lo2_Buoi05.html), NOT Lo1_Bai01.html
    uploadedNames.length = 0;
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('bulk-lecture-retry-btn')).not.toBeInTheDocument();
    });
    expect(uploadedNames).toEqual(['Lo2_Buoi05.html']);
    expect(uploadSpy).toHaveBeenCalledTimes(3);
  });

  it('giữ nguyên /admin/consultations ở index 0 và chặn student/advisor/writer vào /lectures', async () => {
    for (const lang of ['vi', 'en'] as const) {
      for (const tier of ['senior', 'ops'] as const) {
        const nav = getRoleNavigation('admin', lang, tier);
        expect(nav.desktop[0].to).toBe('/admin/consultations');
        expect(nav.mobile[0].to).toBe('/admin/consultations');
        expect(nav.desktop.some((i) => i.to === '/admin/lectures')).toBe(true);
        if (tier === 'senior') {
          const moreTab = nav.mobile.find((i) => i.to === '/admin/more');
          expect(moreTab?.matchPrefix).toContain('/admin/lectures');
        }
      }
      const teacherNav = getRoleNavigation('teacher', lang);
      expect(teacherNav.desktop.some((i) => i.to === '/lectures')).toBe(true);
      expect(teacherNav.mobile.some((i) => i.to === '/lectures')).toBe(true);
      expect(teacherNav.desktop[teacherNav.desktop.length - 1].to).toBe('/teacher?tab=forum');
    }

    for (const roleKey of ['student_both', 'advisor', 'writer'] as const) {
      const restrictedUser = DEMO_USERS[roleKey];
      saveStoredSession(restrictedUser, `${roleKey}-token`);
      vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(restrictedUser);
      useAuthStore.setState({
        user: restrictedUser,
        authUser: restrictedUser,
        isLoading: false,
        isRestoring: false,
        error: null,
      });

      const { unmount } = renderPage(<AppRouter />, '/lectures');
      expect(await screen.findByTestId('role-forbidden-guard')).toBeInTheDocument();
      unmount();
    }
  });
});
