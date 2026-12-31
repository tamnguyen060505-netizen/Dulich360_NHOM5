/**
 * Tour store: the loaded index, cached O(1) scene lookup map, and navigation state.
 */
import { create, type Store } from "./store";
import type { Scene, TourIndex } from "./types";
import { indexScenes, scenesByCollection } from "./types";

export interface TourState {
  index: TourIndex | null;
  sceneMap: Map<string, Scene>;
  collectionMap: Map<string, Scene[]>;
  loading: boolean;
  error: string | null;
  currentScene: string | null;
  /** Scenes the visitor came from, oldest first. */
  history: string[];
  /** Scene names the visitor visited, newest first. */
  visited: string[];
}

const initialState: TourState = {
  index: null,
  sceneMap: new Map(),
  collectionMap: new Map(),
  loading: true,
  error: null,
  currentScene: null,
  history: [],
  visited: [],
};

export const tourStore: Store<TourState> = create<TourState>(() => ({
  ...initialState,
}));

let activeLoad: Promise<void> | null = null;

export const tourActions = {
  async load(url = "/data/tour-index.json", force = false) {
    if (!force && activeLoad) return activeLoad;
    if (!force && tourStore.getState().index) return;

    const task = (async () => {
      tourStore.setState({ loading: true, error: null });
      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const raw = (await response.json()) as unknown;
        if (
          !raw ||
          typeof raw !== "object" ||
          !Array.isArray((raw as TourIndex).scenes)
        ) {
          throw new Error("Invalid tour index payload");
        }
        const index = raw as TourIndex;
        const sceneMap = indexScenes(index.scenes);
        const collectionMap = scenesByCollection(index.scenes);
        tourStore.setState({ index, sceneMap, collectionMap, loading: false });
      } catch (error) {
        tourStore.setState({
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        activeLoad = null;
      }
    })();

    activeLoad = task;
    return task;
  },

  /** Navigates to a scene in O(1) and records it in history + recent list. */
  goTo(sceneName: string, pushHistory = true) {
    const { sceneMap, currentScene, history, visited } = tourStore.getState();
    const scene =
      sceneMap.get(sceneName) ?? sceneMap.get(sceneName.toLowerCase());
    if (!scene) return;
    const canonical = scene.name;
    if (currentScene === canonical) return;

    const nextHistory =
      pushHistory && currentScene
        ? [...history.slice(-49), currentScene]
        : [...history];
    const nextVisited = [
      canonical,
      ...visited.filter((name) => name !== canonical),
    ].slice(0, 24);

    tourStore.setState({
      currentScene: canonical,
      history: nextHistory,
      visited: nextVisited,
    });
  },

  /** Returns to the previous scene, if there is one. */
  back() {
    const { history, visited } = tourStore.getState();
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    const nextVisited = [
      previous,
      ...visited.filter((name) => name !== previous),
    ].slice(0, 24);
    tourStore.setState({
      currentScene: previous,
      history: history.slice(0, -1),
      visited: nextVisited,
    });
  },

  /** Resets the tour store back to its initial state. */
  reset() {
    activeLoad = null;
    tourStore.setState({
      index: null,
      sceneMap: new Map(),
      collectionMap: new Map(),
      loading: true,
      error: null,
      currentScene: null,
      history: [],
      visited: [],
    });
  },
};

/** O(1) lookup of a scene by exact or case-insensitive name. */
export function lookupScene(
  sceneMap: Map<string, Scene>,
  name: string | null | undefined,
): Scene | null {
  if (!name) return null;
  return sceneMap.get(name) ?? sceneMap.get(name.toLowerCase()) ?? null;
}

/** Reads the scene the visitor is currently in. */
export function selectCurrentScene(state: TourState): Scene | null {
  return lookupScene(state.sceneMap, state.currentScene);
}
