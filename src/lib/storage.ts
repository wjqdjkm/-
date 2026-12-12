const CLIENT_ID_KEY = 'maju_client_id';
const NICK_KEY = 'maju_nick';
const THEME_KEY = 'maju_theme';

export type ThemeMode = 'light' | 'dark';

export function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function loadSavedNick(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(NICK_KEY) || '';
  } catch {
    return '';
  }
}

export function saveNick(nick: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NICK_KEY, nick);
  } catch {
    // Ignore
  }
}

export function loadTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}
