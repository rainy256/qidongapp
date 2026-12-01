import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'qidong_theme_pref';
const THEME_EVENT = 'qidong:theme-change';

function safeGetStorage(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore restricted storage contexts.
  }
  return 'system';
}

function safeSetStorage(pref: ThemePreference) {
  if (typeof window === 'undefined') return;
  try {
    if (pref === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Ignore restricted storage contexts.
  }
}

export function getThemePreference(): ThemePreference {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return safeGetStorage();
}

export function resolveIsDark(pref?: ThemePreference): boolean {
  const effective = pref ?? getThemePreference();
  if (effective === 'dark') return true;
  if (effective === 'light') return false;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemePreference(pref: ThemePreference) {
  safeSetStorage(pref);
  if (typeof document !== 'undefined') {
    if (pref === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = pref;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: pref }));
  }
}

export function initTheme() {
  const pref = safeGetStorage();
  if (typeof document !== 'undefined' && (pref === 'light' || pref === 'dark')) {
    document.documentElement.dataset.theme = pref;
  }
}

export function toggleLightDarkTheme(): 'light' | 'dark' {
  const next: 'light' | 'dark' = resolveIsDark() ? 'light' : 'dark';
  applyThemePreference(next);
  return next;
}

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => resolveIsDark());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setIsDark(resolveIsDark());
    sync();

    const mq = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    mq?.addEventListener?.('change', sync);
    window.addEventListener(THEME_EVENT, sync);

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      observer = new MutationObserver(sync);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    }

    return () => {
      mq?.removeEventListener?.('change', sync);
      window.removeEventListener(THEME_EVENT, sync);
      observer?.disconnect();
    };
  }, []);

  return isDark;
}
