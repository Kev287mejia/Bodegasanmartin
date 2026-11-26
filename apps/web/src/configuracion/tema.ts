import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'sm-theme';

export function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === 'dark' ? 'dark' : 'light';
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignorar si storage está bloqueado
  }
}

export function initTheme(): ThemeMode {
  const mode = getInitialTheme();
  applyTheme(mode);
  return mode;
}

/**
 * Alterna entre modo claro y modo oscuro animando la transición de arriba hacia abajo
 * mediante View Transitions API y clip-path.
 */
export function toggleThemeWithTransition(nextMode: ThemeMode): void {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (
    typeof doc.startViewTransition !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    applyTheme(nextMode);
    return;
  }

  const transition = doc.startViewTransition(() => {
    applyTheme(nextMode);
  });

  void transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: ['inset(0 0 100% 0)', 'inset(0)'] },
      {
        pseudoElement: '::view-transition-new(root)',
        duration: 600,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }
    );
  });
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggle = useCallback(() => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    toggleThemeWithTransition(next);
  }, [theme]);

  return { theme, isDark: theme === 'dark', toggle };
}
