export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "color-scheme";
const THEME_EVENT = "aether-theme-change";

export function getSystemColorScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === "light" || value === "dark") return value;
  } catch {
    // Storage access blocked
  }
  return "system";
}

export function getResolvedColorScheme(pref?: ThemePreference): "light" | "dark" {
  const active = pref ?? getStoredThemePreference();
  if (active === "light" || active === "dark") return active;
  return getSystemColorScheme();
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === "undefined") return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const contentValue = pref === "system" ? "light dark" : pref;

  if (meta) {
    meta.content = contentValue;
  }

  try {
    if (pref === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Ignore restricted storage
  }

  window.dispatchEvent(new Event(THEME_EVENT));
}

export function subscribeColorScheme(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      applyThemePreference(getStoredThemePreference());
      onStoreChange();
    }
  };
  mq.addEventListener("change", onStoreChange);
  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_EVENT, onStoreChange);

  return () => {
    mq.removeEventListener("change", onStoreChange);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_EVENT, onStoreChange);
  };
}

/**
 * Two-state quick comfort toggle (Modern Web Guidance `dark-mode-toggle`):
 * Switches to the opposite of the currently rendered scheme, reverting to `system`
 * (removing the stored override) whenever the target matches the OS scheme.
 */
export function toggleComfortColorScheme(): ThemePreference {
  const rendered = getResolvedColorScheme();
  const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";
  const systemScheme = getSystemColorScheme();
  const nextPref: ThemePreference = target === systemScheme ? "system" : target;
  applyThemePreference(nextPref);
  return nextPref;
}
