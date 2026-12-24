/** Decides whether the opening film plays: once per browser session, never twice in the Android app. */
export const SPLASH_KEY = "ha_splash";

/** Runs inline before first paint, so it must stay self-contained (it is stringified). */
export function splashGate(key: string) {
  try {
    const fromApp = document.referrer.startsWith("android-app://") || /;\s*wv\)/.test(navigator.userAgent) || /[?&](app=|next=[^&]*app%3D)android/.test(location.search);
    if (fromApp) sessionStorage.setItem(key, "app"); // the Android app already played it natively
    if (sessionStorage.getItem(key) || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    document.documentElement.dataset.splash = "on";
    return true;
  } catch { return false; }
}

export const splashGateScript = `(${splashGate.toString()})(${JSON.stringify(SPLASH_KEY)})`;
