import { loadEditorPreferences } from "./workbench-state";

export function isNativeFullscreenSupported(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.fullscreenEnabled && typeof document.documentElement?.requestFullscreen === "function",
  );
}

export function isPrimaryUnmodifiedClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * Requests native browser fullscreen directly inside a user's click handler when the user's
 * `autoFullscreen` preference is enabled (default: true). Silently falls back to the
 * viewport-filling 100dvh coding workspace if fullscreen is unavailable or denied.
 */
export function requestAutoFullscreenFromClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): void {
  if (!isPrimaryUnmodifiedClick(event)) return;
  if (!isNativeFullscreenSupported()) return;
  if (document.fullscreenElement) return;
  const prefs = loadEditorPreferences(typeof window !== "undefined" ? window.localStorage : null);
  if (!prefs.autoFullscreen) return;
  try {
    const result = document.documentElement.requestFullscreen();
    if (result && typeof result.catch === "function") {
      result.catch(() => {
        // Fallback seamlessly to viewport-filling 100dvh workspace.
      });
    }
  } catch {
    // Fallback seamlessly to viewport-filling 100dvh workspace.
  }
}

export function requestBrowserFullscreen(): Promise<boolean> {
  if (!isNativeFullscreenSupported()) return Promise.resolve(false);
  if (document.fullscreenElement) return Promise.resolve(true);
  try {
    return document.documentElement
      .requestFullscreen()
      .then(() => true)
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

export function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === "undefined" || !document.fullscreenElement) {
    return Promise.resolve();
  }
  try {
    return document.exitFullscreen().catch(() => {});
  } catch {
    return Promise.resolve();
  }
}
