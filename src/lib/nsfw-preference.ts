"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nsfw_preference";
const CHANGE_EVENT = "nsfw_preference_changed";

function subscribe(onStoreChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);

  return () => {
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getSnapshot() {
  return window.localStorage.getItem(STORAGE_KEY) === "show_all";
}

export function useNsfwPreference() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export function setNsfwPreference(showNsfw: boolean) {
  window.localStorage.setItem(STORAGE_KEY, showNsfw ? "show_all" : "blur");
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
