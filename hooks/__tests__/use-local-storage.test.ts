import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getLocalStorageSnapshot,
  resetLocalStorageHydrationForTests,
  subscribeLocalStorageKey,
  writeLocalStorageValue,
} from "../use-local-storage";

function createFakeWindow() {
  const storage = new Map<string, string>();
  const listeners = new Set<(event: StorageEvent) => void>();

  const fakeStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: (key: string) => {
      storage.delete(key);
    },
  };

  const fakeWindow = {
    localStorage: fakeStorage,
    addEventListener: (type: string, listener: (event: StorageEvent) => void) => {
      if (type === "storage") {
        listeners.add(listener);
      }
    },
    removeEventListener: (
      type: string,
      listener: (event: StorageEvent) => void,
    ) => {
      if (type === "storage") {
        listeners.delete(listener);
      }
    },
    dispatchEvent: (event: StorageEvent) => {
      for (const listener of listeners) {
        listener(event);
      }
      return true;
    },
  };

  class FakeStorageEvent {
    readonly key: string | null;
    constructor(_type: string, init?: { key?: string | null }) {
      this.key = init?.key ?? null;
    }
  }

  return { storage, fakeStorage, fakeWindow, FakeStorageEvent };
}

describe("useLocalStorage hydration-safe helpers", () => {
  beforeEach(() => {
    resetLocalStorageHydrationForTests();
    const { fakeStorage, fakeWindow, FakeStorageEvent } = createFakeWindow();
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("localStorage", fakeStorage);
    vi.stubGlobal("StorageEvent", FakeStorageEvent);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetLocalStorageHydrationForTests();
  });

  it("returns defaultValue before subscribe runs even when localStorage has a stored token, then hydrates and notifies", () => {
    localStorage.setItem("access-token", JSON.stringify("tok_stored"));

    // Matches SSR snapshot during initial hydration
    expect(getLocalStorageSnapshot("access-token", "")).toBe("");

    const onStoreChange = vi.fn();
    const unsubscribe = subscribeLocalStorageKey(
      "access-token",
      "",
      onStoreChange,
    );

    expect(onStoreChange).toHaveBeenCalledTimes(1);
    expect(getLocalStorageSnapshot("access-token", "")).toBe("tok_stored");

    unsubscribe();
  });

  it("seeds defaultValue when missing without firing an extra notification", () => {
    const onStoreChange = vi.fn();
    const unsubscribe = subscribeLocalStorageKey(
      "access-token",
      "",
      onStoreChange,
    );

    expect(localStorage.getItem("access-token")).toBe(JSON.stringify(""));
    expect(onStoreChange).not.toHaveBeenCalled();
    expect(getLocalStorageSnapshot("access-token", "")).toBe("");

    unsubscribe();
  });

  it("updates immediately on writeLocalStorageValue and notifies active subscribers", () => {
    const onStoreChange = vi.fn();
    const unsubscribe = subscribeLocalStorageKey(
      "access-token",
      "",
      onStoreChange,
    );

    writeLocalStorageValue("access-token", "tok_live");

    expect(getLocalStorageSnapshot("access-token", "")).toBe("tok_live");
    expect(onStoreChange).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("falls back to defaultValue on invalid JSON in localStorage", () => {
    localStorage.setItem("access-token", "{broken-json");
    const onStoreChange = vi.fn();
    const unsubscribe = subscribeLocalStorageKey(
      "access-token",
      "",
      onStoreChange,
    );

    expect(getLocalStorageSnapshot("access-token", "")).toBe("");
    expect(onStoreChange).not.toHaveBeenCalled();

    unsubscribe();
  });
});
