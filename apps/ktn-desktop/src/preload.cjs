const { contextBridge, ipcRenderer } = require('electron');

const BASE_ORIGIN = 'https://khongtunhi.com';
const SESSION_STORAGE_KEY = 'ktn_sll_persistent_auth_v2';
let lastSignature = null;

function isTrustedOrigin() {
  try {
    return String(window.location?.origin || '') === BASE_ORIGIN;
  } catch {
    return false;
  }
}

if (isTrustedOrigin()) {
  contextBridge.exposeInMainWorld('__KTN_DESKTOP_APP__', true);
}

function readCurrentSession() {
  let raw = null;
  try {
    raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (!raw) {
    try {
      raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  if (!raw) {
    return { email: '', token: '', name: '', role: '' };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      email: String(parsed?.email || '').trim().toLowerCase(),
      token: String(parsed?.token || '').trim(),
      name: String(parsed?.name || '').trim(),
      role: String(parsed?.role || '').trim()
    };
  } catch {
    return { email: '', token: '', name: '', role: '' };
  }
}

function syncSessionToMain(force = false) {
  if (!isTrustedOrigin()) return;
  const info = readCurrentSession();
  const signature = `${info.email}|${info.token ? '1' : '0'}|${info.token.length}`;
  if (!force && signature === lastSignature) return;
  lastSignature = signature;
  ipcRenderer.send('ktn-desktop:session-sync', info);
}

window.addEventListener('DOMContentLoaded', () => {
  syncSessionToMain(true);
});

window.addEventListener('storage', (event) => {
  if (!event.key || event.key === SESSION_STORAGE_KEY) {
    syncSessionToMain(true);
  }
});

setInterval(() => {
  syncSessionToMain(false);
}, 3000);
