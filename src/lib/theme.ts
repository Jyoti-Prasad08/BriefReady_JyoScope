export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "briefready:theme";

export function resolveInitialTheme(
  stored: string | null | undefined,
  prefersDark: boolean
): ThemeMode {
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return prefersDark ? "dark" : "light";
}

/**
 * Synchronous inline bootstrap script executed in <head> before paint
 * so persisted light/dark choices apply with zero flash while still
 * falling back to prefers-color-scheme when no choice is stored.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k="${THEME_STORAGE_KEY}";var s=localStorage.getItem(k);if(s==="light"||s==="dark"){document.documentElement.setAttribute("data-theme",s);return;}if(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches){document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();`;
