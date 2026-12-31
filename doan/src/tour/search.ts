/**
 * Pure search, filtering, and collection-neighbor helpers for the tour UI.
 */
import {
  getCollectionLabel,
  getSceneLabel,
  normalizeSearchText,
} from "./i18n";
import type { Scene } from "./types";

export interface SearchRecord {
  scene: Scene;
  label: string;
  collectionLabel: string;
  haystack: string;
}

export interface SearchResult {
  results: SearchRecord[];
  totalMatches: number;
}

export interface CollectionNeighbors {
  prev: Scene | null;
  next: Scene | null;
  position: number;
  total: number;
}

const searchIndexCache = new WeakMap<Scene[], Map<string, SearchRecord[]>>();

/** Precomputes (and caches per scenes/language) diacritic-folded search haystacks. */
export function buildSearchIndex(
  scenes: Scene[],
  language: string,
): SearchRecord[] {
  let byLang = searchIndexCache.get(scenes);
  if (!byLang) {
    byLang = new Map();
    searchIndexCache.set(scenes, byLang);
  }
  const cached = byLang.get(language);
  if (cached) return cached;

  const built = scenes.map((scene) => {
    const label = getSceneLabel(scene, language);
    const collectionLabel = getCollectionLabel(scene.collection, language);
    const allLabels = [
      label,
      scene.label,
      scene.title,
      scene.name,
      collectionLabel,
      ...(scene.labels ? Object.values(scene.labels) : []),
    ];
    return {
      scene,
      label,
      collectionLabel,
      haystack: normalizeSearchText(allLabels.join(" ")),
    };
  });
  byLang.set(language, built);
  return built;
}

/** Filters a precomputed search index by query terms and optional collection. */
export function filterSearchIndex(
  index: SearchRecord[],
  query: string,
  collectionFilter = "all",
  limit = 60,
): SearchResult {
  const needle = normalizeSearchText(query);
  const terms = needle ? needle.split(" ") : [];
  const matched: SearchRecord[] = [];
  let total = 0;

  for (const record of index) {
    if (
      collectionFilter !== "all" &&
      record.scene.collection !== collectionFilter
    ) {
      continue;
    }
    if (
      terms.length > 0 &&
      !terms.every((term) => record.haystack.includes(term))
    ) {
      continue;
    }
    total++;
    if (matched.length < limit) {
      matched.push(record);
    }
  }
  return { results: matched, totalMatches: total };
}

/** Returns the previous/next sibling scenes within the active scene's collection. */
export function getCollectionNeighbors(
  scenes: Scene[],
  currentScene: Scene | null,
  collectionMap?: Map<string, Scene[]>,
): CollectionNeighbors {
  if (!currentScene) {
    return { prev: null, next: null, position: 0, total: 0 };
  }
  const siblings =
    collectionMap?.get(currentScene.collection) ??
    scenes.filter((s) => s.collection === currentScene.collection);
  const idx = siblings.findIndex((s) => s.name === currentScene.name);
  if (idx < 0 || siblings.length <= 1) {
    return {
      prev: null,
      next: null,
      position: idx >= 0 ? 1 : 0,
      total: siblings.length,
    };
  }
  return {
    prev: siblings[(idx - 1 + siblings.length) % siblings.length],
    next: siblings[(idx + 1) % siblings.length],
    position: idx + 1,
    total: siblings.length,
  };
}
