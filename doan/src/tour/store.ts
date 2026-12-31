/**
 * A minimal store built on `useSyncExternalStore`.
 *
 * The tour state is read and written from outside React (the render loop, the
 * URL synchroniser), so a plain external store is a better fit than context.
 */
import { useSyncExternalStore } from "react";

export interface Store<T> {
  getState: () => T;
  setState: (updater: Partial<T> | ((state: T) => Partial<T>)) => void;
  subscribe: (listener: () => void) => () => void;
}

export function create<T extends object>(initializer: (
  set: Store<T>["setState"],
  get: Store<T>["getState"],
) => T): Store<T> {
  let state: T;
  const listeners = new Set<() => void>();

  const getState = () => state;

  const setState: Store<T>["setState"] = (updater) => {
    const patch =
      typeof updater === "function"
        ? (updater as (state: T) => Partial<T>)(state)
        : updater;
    if (!patch) return;
    let changed = false;
    for (const key of Object.keys(patch) as (keyof T)[]) {
      if (!Object.is(state[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  state = initializer(setState, getState);

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return { getState, setState, subscribe };
}

/** Subscribes a component to a slice of a store. */
export function useStore<T extends object, S>(
  store: Store<T>,
  selector: (state: T) => S,
): S {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}
