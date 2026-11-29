import { lazy, type ComponentType } from 'react';

const RELOAD_GUARD_KEY = 'fireguard_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Loading chunk')
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wraps React.lazy() with short automatic retries for transient dev/network
 * module fetch failures (e.g. Vite dep re-optimization or post-deploy stale chunks).
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 2
) {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (!isChunkLoadError(err) || attempt === retries) {
          break;
        }
        await wait(250 * (attempt + 1));
      }
    }

    // If a new deployment invalidated old chunk URLs, reload once cleanly
    if (typeof window !== 'undefined' && isChunkLoadError(lastError)) {
      try {
        const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
        if (Date.now() - lastReload > RELOAD_COOLDOWN_MS) {
          window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
          window.location.reload();
          return new Promise<never>(() => {});
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }

    throw lastError;
  });
}
