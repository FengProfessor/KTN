import React, { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'ktn_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
const PRELOAD_ERROR_WINDOW_MS = 2_000;
const CHUNK_RELOAD_PENDING_MS = 15_000;

let lastVitePreloadErrorAt = 0;
let chunkReloadPendingUntil = 0;

export function markVitePreloadError(): void {
  lastVitePreloadErrorAt = Date.now();
}

export function isChunkReloadPending(): boolean {
  return Date.now() < chunkReloadPendingUntil;
}

export function resetChunkReloadStateForTest(): void {
  lastVitePreloadErrorAt = 0;
  chunkReloadPendingUntil = 0;
}

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error);
  if (
    /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|dynamically imported module|Lazy module resolved without default export/i.test(
      msg
    )
  ) {
    return true;
  }
  const withinPreloadWindow =
    (lastVitePreloadErrorAt > 0 && Date.now() - lastVitePreloadErrorAt <= PRELOAD_ERROR_WINDOW_MS) ||
    isChunkReloadPending();
  if (
    withinPreloadWindow &&
    /undefined is not an object|Cannot read properties of undefined|Cannot destructure property .* of 'undefined'/i.test(
      msg
    )
  ) {
    return true;
  }
  return false;
}

export function tryAutoReloadOnChunkError(
  storageKey: string = CHUNK_RELOAD_STORAGE_KEY,
  reloadFn?: () => void
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const lastTs = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(storageKey, String(now));
  } catch {
    // ignore storage errors in restricted WebViews
  }
  try {
    if (reloadFn) {
      reloadFn();
    } else if (typeof window.location?.reload === 'function') {
      chunkReloadPendingUntil = Date.now() + CHUNK_RELOAD_PENDING_MS;
      window.location.reload();
    }
  } catch {
    // ignore reload failures in non-navigation environments
  }
  return true;
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  opts?: { retryDelayMs?: number; reloadHoldMs?: number }
): LazyExoticComponent<T> {
  const isTestMode = typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';
  const retryDelayMs = opts?.retryDelayMs ?? (isTestMode ? 0 : 250);
  const reloadHoldMs = opts?.reloadHoldMs ?? (isTestMode ? 0 : 5_000);

  const loadVerified = async (): Promise<{ default: T }> => {
    const mod = await importer();
    if (!mod || !mod.default) {
      throw new Error('ChunkLoadError: Lazy module resolved without default export');
    }
    return mod;
  };

  return lazy(async () => {
    try {
      return await loadVerified();
    } catch (firstErr) {
      if (isChunkLoadError(firstErr)) {
        if (isChunkReloadPending()) {
          if (reloadHoldMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, reloadHoldMs));
          }
          throw firstErr;
        }
        if (retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
        try {
          return await loadVerified();
        } catch (retryErr) {
          const reloaded = isChunkLoadError(retryErr) && (tryAutoReloadOnChunkError() || isChunkReloadPending());
          if (reloaded && reloadHoldMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, reloadHoldMs));
          }
          throw retryErr;
        }
      }
      throw firstErr;
    }
  });
}
