export type ThemeMode = 'light' | 'dark' | 'system';

export const THEME_MODE_STORAGE_KEY = 'theme-mode';
export const THEME_PREVIEW_MODE_KEY = 'theme-preview-mode';
export const LEGACY_THEME_MODE_KEY = 'theme';
export const THEME_MODE_EVENT = 'adastro:theme-mode-changed';

const isMode = (value: unknown): value is ThemeMode =>
  value === 'light' || value === 'dark' || value === 'system';

export const resolveThemeMode = (mode: ThemeMode): 'light' | 'dark' => {
  if (mode !== 'system') return mode;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
};

export const getStoredThemeMode = (fallback: ThemeMode = 'system'): ThemeMode => {
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(THEME_MODE_STORAGE_KEY) || localStorage.getItem(LEGACY_THEME_MODE_KEY);
    return isMode(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
};

// The inline script already resolved preview, reader and site preferences before paint.
export const getDocumentThemeMode = (): ThemeMode => {
  const mode = typeof document !== 'undefined' ? document.documentElement.dataset.themeMode : undefined;
  return isMode(mode) ? mode : getStoredThemeMode();
};

export const applyThemeMode = (mode: ThemeMode, { persist = true } = {}) => {
  if (typeof window === 'undefined') return;
  const resolvedMode = resolveThemeMode(mode);
  const root = document.documentElement;
  root.classList.toggle('dark', resolvedMode === 'dark');
  root.dataset.themeMode = mode;
  root.style.colorScheme = resolvedMode;
  if (persist) {
    const key = root.dataset.themePreview === 'true' ? THEME_PREVIEW_MODE_KEY : THEME_MODE_STORAGE_KEY;
    try {
      localStorage.setItem(key, mode);
    } catch {
      // The in-page switch still works when storage is blocked.
    }
  }
  window.dispatchEvent(new CustomEvent(THEME_MODE_EVENT, {
    detail: {
      mode,
      resolvedMode
    }
  }));
};
