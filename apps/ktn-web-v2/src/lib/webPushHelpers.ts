import { trStatic } from '@/i18n';
import { ktnApi } from '@/services/api/ktnApiClient';

export const DEFAULT_VAPID_PUBLIC_KEY =
  'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM';

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function hasMatchingApplicationServerKey(
  sub: PushSubscription | null | undefined,
  expectedKeyBytes: Uint8Array
): boolean {
  try {
    const rawKey = sub?.options?.applicationServerKey;
    if (!rawKey) return true;
    const actual = new Uint8Array(rawKey);
    if (actual.length !== expectedKeyBytes.length) return false;
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== expectedKeyBytes[i]) return false;
    }
    return true;
  } catch {
    return true;
  }
}

export async function requestNotificationPermissionCompat(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') {
    return 'denied';
  }
  return await new Promise<NotificationPermission>((resolve) => {
    let settled = false;
    const finish = (val: NotificationPermission | undefined) => {
      if (settled) return;
      settled = true;
      resolve(val || Notification.permission || 'default');
    };
    try {
      const maybePromise = Notification.requestPermission((legacyPerm) => finish(legacyPerm));
      if (
        maybePromise &&
        typeof (maybePromise as Promise<NotificationPermission>).then === 'function'
      ) {
        (maybePromise as Promise<NotificationPermission>).then(
          (perm) => finish(perm),
          () => finish(Notification.permission)
        );
      }
    } catch {
      finish(Notification.permission);
    }
  });
}

export async function waitForServiceWorkerReady(
  reg: ServiceWorkerRegistration | undefined,
  timeoutMs = 8000
): Promise<ServiceWorkerRegistration> {
  if (reg?.active && reg.pushManager && typeof reg.pushManager.subscribe === 'function') {
    return reg;
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                trStatic(
                  'Kết nối thông báo phản hồi chậm. Vui lòng tải lại trang rồi thử lại.',
                  'Alerts took too long to connect. Please reload and try again.'
                )
              )
            ),
          timeoutMs
        );
      }),
    ]);
    return ready;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getActiveBrowserPushEndpoint(): Promise<string | undefined> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return undefined;
  }
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration('/')) ||
      (await navigator.serviceWorker.getRegistration());
    const sub = await reg?.pushManager?.getSubscription();
    const json = sub?.toJSON?.();
    const endpoint = String(json?.endpoint || sub?.endpoint || '').trim();
    const p256dh = String(json?.keys?.p256dh || '').trim();
    const auth = String(json?.keys?.auth || '').trim();
    if (
      !endpoint ||
      endpoint.includes('push.khongtunhi.com/v2/') ||
      !p256dh ||
      !auth ||
      p256dh === 'ktn-mobile-web-p256dh'
    ) {
      return undefined;
    }
    return endpoint;
  } catch {
    return undefined;
  }
}

export interface EnableWebPushResult {
  ok: boolean;
  endpoint?: string;
  permission?: NotificationPermission;
  reason?:
    | 'in_app_browser'
    | 'ios_needs_home_screen'
    | 'unsupported'
    | 'denied'
    | 'dismissed'
    | 'failed';
  title: string;
  description: string;
}

export async function enableBrowserWebPushSubscription(): Promise<EnableWebPushResult> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isInAppBrowser = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(ua);
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isStandalone =
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);

  if (isInAppBrowser) {
    return {
      ok: false,
      reason: 'in_app_browser',
      title: trStatic(
        'Trình duyệt trong Zalo/Facebook không bật được thông báo',
        'In-app Zalo/Facebook browser blocks notification prompts'
      ),
      description: trStatic(
        'Bấm dấu ⋮ (hoặc Chia sẻ) ở góc màn hình → chọn "Mở bằng Chrome" (Android) hoặc "Mở bằng Safari" (iPhone) rồi bật lại.',
        'Tap ⋮ (or Share) → choose "Open in Chrome" (Android) or "Open in Safari" (iPhone), then try again.'
      ),
    };
  }

  if (isIOS && !isStandalone) {
    return {
      ok: false,
      reason: 'ios_needs_home_screen',
      title: trStatic(
        'iPhone/iPad cần Thêm vào Màn hình chính trước',
        'iPhone/iPad requires Add to Home Screen first'
      ),
      description: trStatic(
        'Trên Safari bấm nút Chia sẻ (↑) → chọn "Thêm vào Màn hình chính", sau đó mở biểu tượng app vừa thêm để bật thông báo về máy.',
        'In Safari, tap Share (↑) → "Add to Home Screen", then open the added app icon to enable device alerts.'
      ),
    };
  }

  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return {
      ok: false,
      reason: 'unsupported',
      title: trStatic('Trình duyệt chưa hỗ trợ thông báo', 'Browser does not support alerts'),
      description: trStatic(
        'Hãy mở bằng Chrome / Edge trên máy tính hoặc Android, hoặc Safari (đã thêm ra Màn hình chính) trên iPhone.',
        'Use Chrome / Edge on Desktop or Android, or Safari Home Screen app on iPhone.'
      ),
    };
  }

  const initialPerm = Notification.permission;
  if (initialPerm === 'denied') {
    return {
      ok: false,
      permission: 'denied',
      reason: 'denied',
      title: trStatic('Quyền Thông báo đang bị chặn', 'Notification permission is blocked'),
      description: isIOS
        ? trStatic(
            'Mở Cài đặt iPhone → Thông báo → Khổng Tử Nhí → bật Cho phép thông báo, sau đó tải lại trang.',
            'Open iPhone Settings → Notifications → Khổng Tử Nhí → Allow Notifications, then reload.'
          )
        : trStatic(
            'Bấm biểu tượng Ổ khóa/Cài đặt bên trái thanh địa chỉ → Quyền → Thông báo → Cho phép rồi tải lại trang.',
            'Click the Lock/Settings icon left of the address bar → Permissions → Notifications → Allow, then reload.'
          ),
    };
  }

  let perm: NotificationPermission = initialPerm;
  if (perm === 'default') {
    perm = await requestNotificationPermissionCompat();
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      permission: perm,
      reason: perm === 'denied' ? 'denied' : 'dismissed',
      title: trStatic(
        perm === 'denied' ? 'Bạn vừa chặn quyền Thông báo' : 'Chưa cấp quyền Thông báo',
        perm === 'denied' ? 'Notification permission denied' : 'Notification permission dismissed'
      ),
      description: trStatic(
        'Bấm bật thông báo lại và chọn Cho phép khi trình duyệt hỏi.',
        'Tap enable alerts again and choose Allow when prompted.'
      ),
    };
  }

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const readyReg = await waitForServiceWorkerReady(reg, 8000);
    if (!readyReg?.pushManager) {
      throw new Error(
        trStatic('Trình duyệt chưa sẵn sàng nhận thông báo.', 'Browser is not ready for alerts.')
      );
    }

    let vapidPublicKey = DEFAULT_VAPID_PUBLIC_KEY;
    try {
      const keyRes = await ktnApi.getVapidPublicKey();
      if (keyRes.publicKey && keyRes.publicKey.length >= 40) {
        vapidPublicKey = keyRes.publicKey;
      }
    } catch {
      // use fallback public key
    }

    const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
    const existingSub = await readyReg.pushManager.getSubscription();
    let previousEndpoint = '';
    if (existingSub) {
      const existingJson = existingSub.toJSON();
      const isFakeOrCorrupt =
        !existingJson.endpoint ||
        existingJson.endpoint.includes('push.khongtunhi.com/v2/') ||
        !existingJson.keys?.p256dh ||
        !existingJson.keys?.auth ||
        existingJson.keys.p256dh === 'ktn-mobile-web-p256dh';
      const isVapidKeyMismatch = !hasMatchingApplicationServerKey(existingSub, appServerKey);
      if (isFakeOrCorrupt || isVapidKeyMismatch) {
        if (isVapidKeyMismatch && existingJson.endpoint) {
          previousEndpoint = String(existingJson.endpoint).trim();
        }
        try {
          await existingSub.unsubscribe();
        } catch {
          // ignore
        }
      }
    }

    let sub: PushSubscription;
    try {
      sub = await readyReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as unknown as BufferSource,
      });
    } catch {
      if (existingSub) {
        if (existingSub.endpoint && !previousEndpoint) previousEndpoint = existingSub.endpoint;
        try {
          await existingSub.unsubscribe();
        } catch {
          // ignore
        }
      }
      sub = await readyReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as unknown as BufferSource,
      });
    }

    const subJson = sub.toJSON();
    const endpoint = String(subJson.endpoint || '').trim();
    const p256dh = String(subJson.keys?.p256dh || '').trim();
    const auth = String(subJson.keys?.auth || '').trim();
    if (!endpoint || !p256dh || !auth) {
      throw new Error(
        trStatic(
          'Trình duyệt chưa cấp kết nối thông báo hợp lệ. Vui lòng thử lại.',
          'Could not create a valid alert connection. Please try again.'
        )
      );
    }

    const saveRes = await ktnApi.subscribePush(
      {
        endpoint,
        expirationTime: subJson.expirationTime ?? null,
        keys: { p256dh, auth },
        userAgent: ua || 'ktn-web-v2',
      },
      previousEndpoint || undefined
    );

    if (!saveRes.ok) {
      throw new Error(
        trStatic('Chưa lưu được cài đặt thông báo. Vui lòng thử lại.', 'Could not save alert settings. Please try again.')
      );
    }

    try {
      localStorage.setItem('ktn_push_enabled_v2', '1');
      window.dispatchEvent(
        new CustomEvent('ktn:push-subscription-synced', {
          detail: { enabled: true, endpoint },
        })
      );
    } catch {
      // ignore
    }

    return {
      ok: true,
      permission: 'granted',
      endpoint,
      title: trStatic('Đã bật thông báo về máy', 'Device alerts enabled'),
      description: trStatic(
        'Máy của bạn sẽ rung báo ngay mỗi khi có lượt tư vấn mới. Bấm "Gửi thử" để kiểm tra.',
        'Your device will notify on every new consultation turn. Tap "Test" to verify.'
      ),
    };
  } catch (err) {
    return {
      ok: false,
      permission: perm,
      reason: 'failed',
      title: trStatic('Chưa thể bật thông báo về máy', 'Could not enable device alerts'),
      description:
        err instanceof Error
          ? err.message
          : trStatic('Không bật được thông báo lúc này. Vui lòng thử lại.', 'Could not enable alerts right now.'),
    };
  }
}
