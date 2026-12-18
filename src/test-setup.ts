import "@testing-library/jest-dom/vitest";
import { act, cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.mock("@/components/ui/calendar", () => ({
  Calendar: () => null,
}));

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(String(key)) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

function createDefaultMatchMedia() {
  return vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

const MEMORY_STORAGE_KEY = "__testMemoryStorage__";
const sharedGlobal = globalThis as Record<string, unknown>;
const memoryStorage = (sharedGlobal[MEMORY_STORAGE_KEY] as Storage | undefined) ?? createMemoryStorage();
sharedGlobal[MEMORY_STORAGE_KEY] = memoryStorage;

vi.stubGlobal("localStorage", memoryStorage);
Object.defineProperty(window, "localStorage", {
  writable: true,
  configurable: true,
  value: memoryStorage,
});
window.scrollTo = vi.fn();

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: createDefaultMatchMedia(),
});

const [{ useAuthStore }, { useBusinessStore }, { useModalStore }] = await Promise.all([
  import("@/features/auth/store/use-auth-store"),
  import("@/features/business/store/use-business-store"),
  import("@/components/modals/store/use-modal-store"),
]);

afterEach(() => {
  cleanup();
  memoryStorage.clear();
  vi.stubGlobal("localStorage", memoryStorage);
  Object.defineProperty(window, "localStorage", {
    writable: true,
    configurable: true,
    value: memoryStorage,
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: createDefaultMatchMedia(),
  });
  act(() => {
    useAuthStore.getState().clearAuth();
    useBusinessStore.setState(useBusinessStore.getInitialState());
    useModalStore.setState(useModalStore.getInitialState());
  });
});
