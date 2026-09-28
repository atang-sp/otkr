"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nsfw_preference";
const CHANGE_EVENT = "nsfw_preference_changed";

function subscribe(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);

  return () => {
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getSnapshot() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "show_all";
  } catch {
    return false;
  }
}

export function useNsfwPreference() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export function setNsfwPreference(showNsfw: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, showNsfw ? "show_all" : "blur");
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Gracefully ignore storage write failures in restricted environments
  }
}
