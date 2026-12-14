import { useRef, useSyncExternalStore } from "react";
import { store, type StoreState } from "./store.ts";

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const ak = Object.keys(a as object);
  const bk = Object.keys(b as object);
  if (ak.length !== bk.length) return false;
  for (const key of ak) {
    if (!Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) return false;
  }
  return true;
}

export function useStore<T>(selector: (state: StoreState) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  const cache = useRef<{ state: StoreState | null; value: T } | null>(null);
  const getSnapshot = (): T => {
    const state = store.getState();
    if (!cache.current || cache.current.state !== state) {
      const value = selector(state);
      if (cache.current && isEqual(cache.current.value, value)) {
        cache.current = { state, value: cache.current.value };
      } else {
        cache.current = { state, value };
      }
    }
    return cache.current.value;
  };
  const getServerSnapshot = (): T => selector(store.getState());
  return useSyncExternalStore(store.subscribe, getSnapshot, getServerSnapshot);
}

export function useUI<T>(selector: (state: StoreState["ui"]) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  return useStore((state) => selector(state.ui), isEqual);
}

export function useProject() {
  return useStore((state) => state.project);
}
