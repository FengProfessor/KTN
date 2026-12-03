const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  nativeImage,
  session,
  shell
} = require('electron');
const { KtnNotificationPoller, resolveTargetUrl } = require('./notificationPoller.cjs');

const BASE_ORIGIN = 'https://khongtunhi.com';
const PORTAL_URL = `${BASE_ORIGIN}/custom-page/so-lien-lac-test`;
const PARTITION_NAME = 'persist:ktn';
const APP_USER_MODEL_ID = 'com.khongtunhi.desktop';

function isAllowedBaseOrigin(rawUrl) {
  try {
    return new URL(String(rawUrl || '')).origin === BASE_ORIGIN;
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const protocol = new URL(String(rawUrl || '')).protocol;
    return protocol === 'https:' || protocol === 'mailto:';
  } catch {
    return false;
  }
}

let mainWindow = null;
let tray = null;
let poller = null;
let isQuitting = false;
let hasShownHideTip = false;
let latestRendererSession = { email: '', token: '', name: '', role: '' };
let currentUnreadCount = 0;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function getAssetsIconPath() {
  return path.join(__dirname, '..', 'assets', 'icon.png');
}

function getSettingsFilePath() {
  return path.join(app.getPath('userData'), 'desktop-settings.json');
}

function readDesktopSettings() {
  try {
    const p = getSettingsFilePath();
    if (!fs.existsSync(p)) return {};
    return JSON.parse(fs.readFileSync(p, 'utf8')) || {};
  } catch {
    return {};
  }
}

function writeDesktopSettings(next) {
  try {
    const p = getSettingsFilePath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function isAutoLaunchEnabled() {
  try {
    return Boolean(app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin);
  } catch {
    return false;
  }
}

function setAutoLaunchEnabled(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      args: ['--hidden']
    });
    const settings = readDesktopSettings();
    settings.autoLaunchInitialized = true;
    settings.openAtLogin = Boolean(enabled);
    writeDesktopSettings(settings);
  } catch {
    // ignore
  }
}

function initDefaultAutoLaunchOnce() {
  if (!app.isPackaged) return;
  const settings = readDesktopSettings();
  if (!settings.autoLaunchInitialized) {
    setAutoLaunchEnabled(true);
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false);
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function navigateToNotificationUrl(actionUrl) {
  const fullUrl = resolveTargetUrl(actionUrl, BASE_ORIGIN);
  if (!isAllowedBaseOrigin(fullUrl)) {
    if (isSafeExternalUrl(fullUrl)) {
      shell.openExternal(fullUrl).catch(() => null);
    }
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false, fullUrl);
    return;
  }
  showMainWindow();
  try {
    const parsedTarget = new URL(fullUrl);
    const currentUrl = mainWindow.webContents.getURL();
    if (currentUrl && currentUrl.startsWith(PORTAL_URL) && parsedTarget.hash) {
      mainWindow.webContents
        .executeJavaScript(`window.location.hash = ${JSON.stringify(parsedTarget.hash)};`, true)
        .catch(() => mainWindow.loadURL(fullUrl));
      return;
    }
  } catch {
    // fallback to loadURL
  }
  mainWindow.loadURL(fullUrl);
}

function showNativeWindowsNotification({ title, body, actionUrl }) {
  if (!Notification.isSupported()) return;
  const notif = new Notification({
    title: title || 'Thông báo mới',
    body: body || 'Chạm để xem chi tiết.',
    icon: getAssetsIconPath(),
    silent: false
  });
  notif.on('click', () => {
    if (actionUrl) {
      navigateToNotificationUrl(actionUrl);
    } else {
      showMainWindow();
    }
  });
  notif.show();
}

async function refreshPollerCredentials(triggerPoll = false) {
  if (!poller) return;
  let cookieHeader = '';
  try {
    const ses = session.fromPartition(PARTITION_NAME);
    const cookies = await ses.cookies.get({ url: BASE_ORIGIN });
    if (Array.isArray(cookies) && cookies.length > 0) {
      cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    }
  } catch {
    cookieHeader = '';
  }

  poller.setCredentials({
    email: latestRendererSession.email,
    token: latestRendererSession.token,
    cookieHeader
  });

  if (triggerPoll && poller.hasCredentials()) {
    await poller.pollNow();
  }
}

function updateTrayTooltip() {
  if (!tray) return;
  const suffix =
    currentUnreadCount > 0 ? ` (${currentUnreadCount} thông báo chưa đọc)` : ' (Đang chạy ngầm)';
  tray.setToolTip(`Khổng Tử Nhí${suffix}`);
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Mở Sổ Liên Lạc Khổng Tử Nhí',
      click: () => showMainWindow()
    },
    {
      label: 'Kiểm tra thông báo ngay',
      click: async () => {
        await refreshPollerCredentials(true);
      }
    },
    {
      label: 'Gửi thử thông báo Windows',
      click: () => {
        showNativeWindowsNotification({
          title: 'Thông báo đã sẵn sàng',
          body: 'Sẽ báo ngay khi có tin lớp và bài tập mới.',
          actionUrl: '#/notifications'
        });
      }
    },
    { type: 'separator' },
    {
      label: 'Tự khởi động cùng Windows',
      type: 'checkbox',
      checked: isAutoLaunchEnabled(),
      click: (menuItem) => {
        setAutoLaunchEnabled(menuItem.checked);
      }
    },
    {
      label: 'Tải lại trang',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reload();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Thoát hẳn Khổng Tử Nhí',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
}

function createTray() {
  const iconImg = nativeImage.createFromPath(getAssetsIconPath()).resize({ width: 32, height: 32 });
  tray = new Tray(iconImg);
  updateTrayTooltip();
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
}

function createMainWindow(startHidden = false, initialUrl = PORTAL_URL) {
  const ses = session.fromPartition(PARTITION_NAME);
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const reqUrl = String(details?.requestingUrl || _webContents?.getURL() || '');
    const isAllowedOrigin = isAllowedBaseOrigin(reqUrl);
    const isAllowedPerm =
      permission === 'notifications' || permission === 'media' || permission === 'clipboard-read';
    callback(Boolean(isAllowedOrigin && isAllowedPerm));
  });

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 390,
    minHeight: 620,
    show: !startHidden,
    title: 'Sổ Liên Lạc Điện Tử — Học Viện Khổng Tử Nhí',
    icon: getAssetsIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      partition: PARTITION_NAME,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const target = String(url || '');
    if (isAllowedBaseOrigin(target)) {
      mainWindow.loadURL(target);
      return { action: 'deny' };
    }
    if (isSafeExternalUrl(target)) {
      shell.openExternal(target).catch(() => null);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const target = String(targetUrl || '');
    if (!isAllowedBaseOrigin(target)) {
      event.preventDefault();
      if (isSafeExternalUrl(target)) {
        shell.openExternal(target).catch(() => null);
      }
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (!hasShownHideTip) {
        hasShownHideTip = true;
        showNativeWindowsNotification({
          title: 'Đang chạy ngầm',
          body: 'Vẫn nhận thông báo ở khay hệ thống Windows.'
        });
      }
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    refreshPollerCredentials(true).catch(() => null);
  });

  mainWindow.loadURL(initialUrl);
}

app.on('second-instance', () => {
  showMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (poller) poller.stop();
});

app.on('window-all-closed', () => {
  // Keep background tray process alive on Windows until user clicks "Thoát hẳn"
});

ipcMain.on('ktn-desktop:session-sync', (event, payload) => {
  const senderUrl = String(event?.senderFrame?.url || event?.sender?.getURL?.() || '');
  if (!isAllowedBaseOrigin(senderUrl)) {
    return;
  }
  latestRendererSession = {
    email: String(payload?.email || '').trim().toLowerCase(),
    token: String(payload?.token || '').trim(),
    name: String(payload?.name || '').trim(),
    role: String(payload?.role || '').trim()
  };
  refreshPollerCredentials(true).catch(() => null);
});

app.whenReady().then(() => {
  app.setAppUserModelId(APP_USER_MODEL_ID);
  initDefaultAutoLaunchOnce();

  poller = new KtnNotificationPoller({
    apiBase: BASE_ORIGIN,
    stateFilePath: path.join(app.getPath('userData'), 'seen-notifications.json'),
    pollIntervalMs: 10000,
    onNotify: (item) => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
        return;
      }
      showNativeWindowsNotification(item);
    },
    onUnreadCountChange: (count) => {
      currentUnreadCount = Number(count) || 0;
      updateTrayTooltip();
    }
  });

  createTray();
  const startHidden = process.argv.includes('--hidden');
  createMainWindow(startHidden);
  poller.start();
});
