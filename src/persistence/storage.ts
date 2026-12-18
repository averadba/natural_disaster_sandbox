/** Safe localStorage helpers (storage may be unavailable, full, or blocked). */
export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): boolean {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const STORAGE_KEYS = {
  settings: 'terraforce.settings.v1',
  config: 'terraforce.config.v1',
  scenarios: 'terraforce.scenarios.v1',
  runs: 'terraforce.runs.v1',
  views: 'terraforce.views.v1',
} as const;
