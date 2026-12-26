import { create } from 'zustand';
import { trStatic } from '@/i18n';
import type { KtnUserSession } from '@/types/ktn.types';
import {
  clearConsultationStaffToken,
  clearStoredSession,
  getStoredSession,
  ktnApi,
  markExplicitLogoutInTab,
  saveStoredSession
} from '@/services/api/ktnApiClient';

interface AuthState {
  user: KtnUserSession | null;
  authUser: KtnUserSession | null;
  demoUser: KtnUserSession;
  isLoading: boolean;
  isRestoring: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<KtnUserSession>;
  logout: () => Promise<void>;
  clearLocalSessionOnly: () => void;
  restoreSession: () => Promise<KtnUserSession | null>;
  refreshPermissions: () => Promise<KtnUserSession | null>;
  setDemoUser: (user: KtnUserSession) => void;
  syncModeUser: (isDemoMode: boolean) => void;
}

export const DEMO_USERS: Record<string, KtnUserSession> = {
  student_both: {
    id: 'a5782fcf-a0a5-469c-89bc-ed79cd2c1f68',
    code: 'KTN-2026-089',
    email: 'hoangngan@khongtunhi.com',
    name: 'Bé Nguyễn Hoàng Ngân',
    role: 'student',
    roles: ['student'],
    classCode: 'YCT2-04',
    hasLiveClass: true,
    hasOnlineCourses: true,
    onlineCourses: [
      { id: '6adadba969897b0002482ca5', code: 'HSK1-30', title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)', shortTitle: 'HSK1 3.0' },
      { id: '6af2d9719a8b000002ad4bc0', code: 'HSK2-30', title: 'Khóa học Tiêu Chuẩn New HSK 2 (3.0)', shortTitle: 'HSK2 3.0' },
      { id: '6b1817bc5c4bbe2a8257d2ef', code: 'HSK3-30', title: 'Khóa học Tiêu Chuẩn New HSK 3 (3.0)', shortTitle: 'HSK3 3.0' },
      { id: '65e7704a9ea90c00080d5195', code: 'CFK-01', title: 'Chinese For Kids (Khóa học cho bé 5 – 6 tuổi)', shortTitle: 'Chinese For Kids' }
    ],
    studentCase: 'both'
  },
  student_online: {
    id: 'bc21991c-ce9b-465d-b85f-dbb1821e51a9',
    code: 'KTN-2026-TAPHON',
    email: 'taphong2002@gmail.com',
    name: 'Tạ Phong Võ',
    role: 'student',
    roles: ['student'],
    classCode: null,
    hasLiveClass: false,
    hasOnlineCourses: true,
    onlineCourses: [
      { id: '6adadba969897b0002482ca5', code: 'HSK1-30', title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)', shortTitle: 'HSK1 3.0' },
      { id: '6af2d9719a8b000002ad4bc0', code: 'HSK2-30', title: 'Khóa học Tiêu Chuẩn New HSK 2 (3.0)', shortTitle: 'HSK2 3.0' },
      { id: '6b1817bc5c4bbe2a8257d2ef', code: 'HSK3-30', title: 'Khóa học Tiêu Chuẩn New HSK 3 (3.0)', shortTitle: 'HSK3 3.0' },
      { id: '65e7704a9ea90c00080d5195', code: 'CFK-01', title: 'Chinese For Kids (Khóa học cho bé 5 – 6 tuổi)', shortTitle: 'Chinese For Kids' }
    ],
    studentCase: 'online_only'
  },
  student_unassigned: {
    id: '424d2085-8685-4a49-a5e8-8fb63b0c85c5',
    code: 'KTN-2026-VIP',
    email: 'taphong2002vip@gmail.com',
    name: 'Tạ Phong (Chưa cấp khóa)',
    role: 'student',
    roles: ['student'],
    classCode: null,
    hasLiveClass: false,
    hasOnlineCourses: false,
    onlineCourses: [],
    studentCase: 'unassigned'
  },
  teacher: {
    id: 'GV-KTN-08',
    code: 'GV-KTN-08',
    email: 'linh.lam@khongtunhi.com',
    name: 'Cô Lâm Mỹ Linh',
    role: 'teacher',
    roles: ['teacher'],
    classCode: 'YCT2-04',
    hasLiveClass: true,
    hasOnlineCourses: true,
    onlineCourses: [],
    studentCase: 'teacher'
  },
  admin: {
    id: '2c01e488-d866-4341-a0db-644fe6ba1202',
    code: 'ADMIN-01',
    email: 'quanly@khongtunhi.com',
    name: 'Ban Quản Lý KTN',
    role: 'admin',
    roles: ['admin'],
    classCode: null,
    hasLiveClass: true,
    hasOnlineCourses: true,
    onlineCourses: [],
    studentCase: 'admin'
  },
  advisor: {
    id: 'ADV-KTN-01',
    code: 'ADV-KTN-01',
    email: 'advisor1@khongtunhi.com',
    name: 'Tư vấn viên Minh Anh',
    role: 'advisor',
    roles: ['advisor'],
    classCode: null,
    hasLiveClass: false,
    hasOnlineCourses: false,
    onlineCourses: [],
    studentCase: 'advisor'
  },
  writer: {
    id: 'WRI-KTN-01',
    code: 'WRI-KTN-01',
    email: 'vietbai@khongtunhi.com',
    name: 'Biên tập viên Lan Anh',
    displayAuthorName: 'ThS. Vũ Thị Ngọc Huyền',
    authorTitle: 'Chuyên gia giáo trình Tiếng Trung trẻ em',
    role: 'writer',
    roles: ['writer'],
    classCode: null,
    hasLiveClass: false,
    hasOnlineCourses: false,
    onlineCourses: [],
    studentCase: 'writer'
  }
};

import { isDemoAllowedInEnv, useUiStore } from './useUiStore';

const storedTokenExists = Boolean(getStoredSession()?.token);
const initialIsDemo =
  isDemoAllowedInEnv() &&
  typeof window !== 'undefined' &&
  window.location.search.includes('demo=1');

let authEpoch = 0;
let restoreInFlight: Promise<KtnUserSession | null> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialIsDemo ? DEMO_USERS.student_both : null,
  authUser: null,
  demoUser: DEMO_USERS.student_both,
  isLoading: false,
  isRestoring: storedTokenExists && !initialIsDemo,
  error: null,

  async login(email: string, password: string) {
    const loginEpoch = ++authEpoch;
    restoreInFlight = null;
    set({ isLoading: true, isRestoring: false, error: null });
    try {
      const { session } = await ktnApi.login(email, password);
      clearConsultationStaffToken();
      if (loginEpoch !== authEpoch) {
        return session;
      }
      set({
        user: session,
        authUser: session,
        isLoading: false,
        isRestoring: false,
        error: null
      });
      return session;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : trStatic('Đăng nhập không thành công.', 'Sign in failed.');
      if (loginEpoch === authEpoch) {
        set({ isLoading: false, isRestoring: false, error: msg });
      }
      throw err;
    }
  },

  async logout() {
    const logoutEpoch = ++authEpoch;
    restoreInFlight = null;
    markExplicitLogoutInTab();
    const tokenToRevoke =
      getStoredSession()?.token || get().authUser?.token || get().user?.token || '';
    clearStoredSession();
    clearConsultationStaffToken();
    useUiStore.getState().resetSessionUiState();
    try {
      sessionStorage.removeItem('ktn_post_login_redirect');
    } catch {
      // ignore
    }
    set({
      user: null,
      authUser: null,
      isLoading: true,
      isRestoring: false,
      error: null
    });
    try {
      await ktnApi.logout(tokenToRevoke || undefined);
    } finally {
      if (logoutEpoch === authEpoch) {
        clearStoredSession();
        clearConsultationStaffToken();
        useUiStore.getState().resetSessionUiState();
        try {
          sessionStorage.removeItem('ktn_post_login_redirect');
        } catch {
          // ignore
        }
        set({
          user: null,
          authUser: null,
          isLoading: false,
          isRestoring: false,
          error: null
        });
      }
    }
  },

  clearLocalSessionOnly() {
    ++authEpoch;
    restoreInFlight = null;
    markExplicitLogoutInTab();
    clearStoredSession();
    clearConsultationStaffToken();
    useUiStore.getState().resetSessionUiState();
    try {
      sessionStorage.removeItem('ktn_post_login_redirect');
    } catch {
      // ignore
    }
    set({
      user: null,
      authUser: null,
      isLoading: false,
      isRestoring: false,
      error: null
    });
  },

  async restoreSession() {
    if (get().isLoading) {
      return get().user;
    }
    if (restoreInFlight) {
      return restoreInFlight;
    }
    const existing = getStoredSession();
    const epochAtStart = authEpoch;
    set({ isRestoring: Boolean(existing) || true });
    let currentPromise: Promise<KtnUserSession | null> | null = null;
    currentPromise = (async () => {
      try {
        const verified = await ktnApi.verifySession();
        if (epochAtStart !== authEpoch || get().isLoading) {
          if (epochAtStart === authEpoch) {
            set({ isRestoring: false });
          }
          return get().user;
        }
        set({
          user: verified,
          authUser: verified,
          isRestoring: false
        });
        return verified;
      } catch {
        if (epochAtStart === authEpoch) {
          set({ isRestoring: false });
        }
        return null;
      } finally {
        if (epochAtStart === authEpoch && get().isRestoring) {
          set({ isRestoring: false });
        }
        if (restoreInFlight === currentPromise) {
          restoreInFlight = null;
        }
      }
    })();
    restoreInFlight = currentPromise;
    return currentPromise;
  },

  async refreshPermissions() {
    if (get().isLoading) {
      return get().user;
    }
    if (restoreInFlight) {
      return restoreInFlight;
    }
    const existing = getStoredSession();
    if (!existing) {
      return null;
    }
    const epochAtStart = authEpoch;
    let currentPromise: Promise<KtnUserSession | null> | null = null;
    currentPromise = (async () => {
      try {
        const verified = await ktnApi.verifySession();
        if (epochAtStart !== authEpoch || get().isLoading) {
          return get().user;
        }
        set({
          user: verified,
          authUser: verified,
          isRestoring: false
        });
        return verified;
      } finally {
        if (restoreInFlight === currentPromise) {
          restoreInFlight = null;
        }
      }
    })();
    restoreInFlight = currentPromise;
    return currentPromise;
  },

  setDemoUser(demoPersona: KtnUserSession) {
    ++authEpoch;
    restoreInFlight = null;
    const cleanDemo: KtnUserSession = {
      ...demoPersona,
      token: 'DEMO-MODE-ONLY'
    };
    set({
      demoUser: cleanDemo,
      user: cleanDemo,
      isRestoring: false,
      error: null
    });
  },

  syncModeUser(isDemoMode: boolean) {
    const { demoUser, authUser } = get();
    set({
      user: isDemoMode ? demoUser : authUser,
      error: null
    });
  }
}));

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  let lastSessionExpiredToastAt = 0;
  window.addEventListener('ktn:session-expired', () => {
    if (useUiStore.getState().isDemoMode) return;
    const hadSession = Boolean(useAuthStore.getState().user || useAuthStore.getState().authUser || getStoredSession());
    ++authEpoch;
    restoreInFlight = null;
    clearStoredSession();
    clearConsultationStaffToken();
    useUiStore.getState().resetSessionUiState();
    useAuthStore.setState({
      user: null,
      authUser: null,
      isLoading: false,
      isRestoring: false,
      error: null
    });
    window.dispatchEvent(new CustomEvent('ktn:auth-cleared'));
    const now = Date.now();
    if (hadSession && now - lastSessionExpiredToastAt > 5000) {
      lastSessionExpiredToastAt = now;
      useUiStore.getState().addToast({
        title: trStatic('Phiên đăng nhập đã hết hạn', 'Session expired'),
        description: trStatic('Vui lòng đăng nhập lại để tiếp tục.', 'Please sign in again to continue.'),
        variant: 'error'
      });
    }
  });

  window.addEventListener('storage', (event: StorageEvent) => {
    const isAuthStorageKey =
      event.key === 'ktn_sll_persistent_auth_v2' || event.key === 'ktn_v2_auth_session';
    if ((isAuthStorageKey && !event.newValue) || event.key === null) {
      ++authEpoch;
      restoreInFlight = null;
      clearStoredSession();
      clearConsultationStaffToken();
      useUiStore.getState().resetSessionUiState();
      useAuthStore.setState({
        user: null,
        authUser: null,
        isLoading: false,
        isRestoring: false,
        error: null
      });
      window.dispatchEvent(new CustomEvent('ktn:auth-cleared'));
      return;
    }
    if (event.key === 'ktn_sll_persistent_auth_v2' && event.newValue) {
      try {
        const parsed = JSON.parse(event.newValue) as { email?: string; token?: string } | null;
        const nextEmail = String(parsed?.email || '').trim().toLowerCase();
        const currentEmail = String(useAuthStore.getState().authUser?.email || '')
          .trim()
          .toLowerCase();
        if (!nextEmail || parsed?.token === 'DEMO-MODE-ONLY') {
          ++authEpoch;
          restoreInFlight = null;
          clearStoredSession();
          clearConsultationStaffToken();
          useUiStore.getState().resetSessionUiState();
          useAuthStore.setState({
            user: null,
            authUser: null,
            isLoading: false,
            isRestoring: false,
            error: null
          });
          window.dispatchEvent(new CustomEvent('ktn:auth-cleared'));
        } else if (currentEmail !== nextEmail) {
          ++authEpoch;
          restoreInFlight = null;
          clearConsultationStaffToken();
          useUiStore.getState().resetSessionUiState();
          window.dispatchEvent(new CustomEvent('ktn:auth-cleared'));
          void useAuthStore.getState().restoreSession();
        }
      } catch {
        // Ignore malformed cross-tab auth storage payload
      }
    }
  });
}

