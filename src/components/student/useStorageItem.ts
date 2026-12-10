"use client";

import { useSyncExternalStore } from "react";

const CHANGE_EVENT = "eie:storage-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/**
 * The raw value of one browser-storage key, kept in step with writes from
 * this tab (call notifyStorageChange after writing) and from other tabs.
 * `undefined` while rendering on the server and during hydration, so the
 * first client render matches the server; `null` when the key is not set.
 */
export function useStorageItem(area: "local" | "session", key: string): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return (area === "local" ? window.localStorage : window.sessionStorage).getItem(key);
      } catch {
        return null;
      }
    },
    () => undefined,
  );
}

/** Tells useStorageItem readers in this tab that a key changed. */
export function notifyStorageChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
