/**
 * Slide-over Explore & Search drawer.
 *
 * Features:
 * - Controlled collection accordion (never snaps shut on viewer updates)
 * - Recently visited scenes tab
 * - Diacritic-insensitive Vietnamese & multilingual search via `useDeferredValue`
 * - Collection filter chips and lazy scene thumbnails
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { proxyAssetUrl } from "../engine/cube";
import {
  getCollectionLabel,
  getSceneLabel,
  getUiText,
  normalizeSearchText,
} from "../tour/i18n";
import type { Scene } from "../tour/types";
import {
  ClockIcon,
  CloseIcon,
  LayersIcon,
  SearchIcon,
} from "./Icons";

export interface ExplorePanelProps {
  mode: "explore" | "search";
  scenes: Scene[];
  sceneMap: Map<string, Scene>;
  visited: string[];
  currentSceneName: string | null;
  language: string;
  onSelect: (sceneName: string) => void;
  onClose: () => void;
}

interface SearchRecord {
  scene: Scene;
  label: string;
  collectionLabel: string;
  haystack: string;
}

export function ExplorePanel({
  mode,
  scenes,
  sceneMap,
  visited,
  currentSceneName,
  language,
  onSelect,
  onClose,
}: ExplorePanelProps) {
  const t = getUiText(language);
  const [tab, setTab] = useState<"collections" | "recent">("collections");
  const [query, setQuery] = useState("");
  const [collectionFilter, setCollectionFilter] = useState<string>("all");
  const deferredQuery = useDeferredValue(query);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  // Move keyboard focus cleanly into the drawer when opened or switched.
  useEffect(() => {
    if (mode === "search") {
      searchInputRef.current?.focus();
    } else {
      closeBtnRef.current?.focus();
    }
  }, [mode]);

  const groups = useMemo(() => {
    const map = new Map<string, Scene[]>();
    for (const scene of scenes) {
      const list = map.get(scene.collection);
      if (list) list.push(scene);
      else map.set(scene.collection, [scene]);
    }
    return [...map.entries()];
  }, [scenes]);

  // Keep accordion state local so parent/viewer activity never resets it.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => {
    const current = currentSceneName
      ? sceneMap.get(currentSceneName) ??
        sceneMap.get(currentSceneName.toLowerCase())
      : null;
    const first = current?.collection ?? groups[0]?.[0];
    return first ? new Set([first]) : new Set();
  });

  // Automatically expand the collection holding the active scene when navigating.
  useEffect(() => {
    if (!currentSceneName) return;
    const current =
      sceneMap.get(currentSceneName) ??
      sceneMap.get(currentSceneName.toLowerCase());
    if (!current) return;
    setOpenGroups((prev) => {
      if (prev.has(current.collection)) return prev;
      const next = new Set(prev);
      next.add(current.collection);
      return next;
    });
  }, [currentSceneName, sceneMap]);

  const toggleGroup = (collection: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(collection)) next.delete(collection);
      else next.add(collection);
      return next;
    });
  };

  // Precompute normalized diacritic-folded haystacks once per language.
  const searchIndex = useMemo<SearchRecord[]>(() => {
    return scenes.map((scene) => {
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
  }, [scenes, language]);

  const { results: searchResults, totalMatches } = useMemo(() => {
    const needle = normalizeSearchText(deferredQuery);
    const terms = needle ? needle.split(" ") : [];
    const matched: SearchRecord[] = [];
    let total = 0;

    for (const record of searchIndex) {
      if (
        collectionFilter !== "all" &&
        record.scene.collection !== collectionFilter
      ) {
        continue;
      }
      if (terms.length > 0 && !terms.every((term) => record.haystack.includes(term))) {
        continue;
      }
      total++;
      if (matched.length < 60) {
        matched.push(record);
      }
    }
    return { results: matched, totalMatches: total };
  }, [searchIndex, deferredQuery, collectionFilter]);

  const recentScenes = useMemo(() => {
    const out: Scene[] = [];
    for (const name of visited) {
      const found = sceneMap.get(name) ?? sceneMap.get(name.toLowerCase());
      if (found) out.push(found);
    }
    return out;
  }, [visited, sceneMap]);

  return (
    <aside
      className="panel panel--left"
      aria-label={mode === "search" ? t.search : t.categories}
    >
      <div className="panel__head">
        <h2 className="panel__title">
          {mode === "search" ? t.search : t.categories}
        </h2>
        <button
          ref={closeBtnRef}
          type="button"
          className="modal__close"
          onClick={onClose}
          aria-label={t.close}
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {mode === "explore" && (
        <>
          <div className="panel__tabs" role="tablist" aria-label={t.categories}>
            <button
              id="explore-tab-collections"
              type="button"
              role="tab"
              aria-selected={tab === "collections"}
              aria-controls="explore-tabpanel-collections"
              className={`panel__tab ${tab === "collections" ? "is-active" : ""}`}
              onClick={() => setTab("collections")}
            >
              <LayersIcon size={14} />
              <span>{t.categories}</span>
            </button>
            <button
              id="explore-tab-recent"
              type="button"
              role="tab"
              aria-selected={tab === "recent"}
              aria-controls="explore-tabpanel-recent"
              className={`panel__tab ${tab === "recent" ? "is-active" : ""}`}
              onClick={() => setTab("recent")}
            >
              <ClockIcon size={14} />
              <span>
                {t.recent}
                {recentScenes.length > 0 ? ` (${recentScenes.length})` : ""}
              </span>
            </button>
          </div>

          <div
            className="panel__body"
            role="tabpanel"
            id={
              tab === "collections"
                ? "explore-tabpanel-collections"
                : "explore-tabpanel-recent"
            }
            aria-labelledby={
              tab === "collections"
                ? "explore-tab-collections"
                : "explore-tab-recent"
            }
          >
            {tab === "collections" && (
              <div className="tree">
                {groups.map(([collection, list]) => {
                  const isOpen = openGroups.has(collection);
                  return (
                    <div
                      key={collection}
                      className={`tree__group ${isOpen ? "is-open" : ""}`}
                    >
                      <button
                        type="button"
                        className="tree__summary"
                        aria-expanded={isOpen}
                        onClick={() => toggleGroup(collection)}
                      >
                        <span className="tree__label">
                          {getCollectionLabel(collection, language)}
                        </span>
                        <span className="tree__count">{list.length}</span>
                      </button>
                      {isOpen && (
                        <ul>
                          {list.map((scene) => {
                            const isActive = scene.name === currentSceneName;
                            const thumb = proxyAssetUrl(scene.thumbnail);
                            return (
                              <li key={scene.name}>
                                <button
                                  type="button"
                                  className={`scene-row ${isActive ? "is-active" : ""}`}
                                  aria-current={isActive ? "page" : undefined}
                                  onClick={() => onSelect(scene.name)}
                                >
                                  {thumb && (
                                    <img
                                      className="scene-row__thumb"
                                      src={thumb}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                    />
                                  )}
                                  <span className="scene-row__text">
                                    {getSceneLabel(scene, language)}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "recent" && (
              <div className="panel__recent">
                {recentScenes.length === 0 ? (
                  <p className="gallery__empty">{t.recentEmpty}</p>
                ) : (
                  <ul className="panel__results">
                    {recentScenes.map((scene) => {
                      const isActive = scene.name === currentSceneName;
                      const thumb = proxyAssetUrl(scene.thumbnail);
                      return (
                        <li key={scene.name}>
                          <button
                            type="button"
                            className={`scene-row ${isActive ? "is-active" : ""}`}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => onSelect(scene.name)}
                          >
                            {thumb && (
                              <img
                                className="scene-row__thumb"
                                src={thumb}
                                alt=""
                                loading="lazy"
                                decoding="async"
                              />
                            )}
                            <span className="scene-row__meta">
                              <span>{getSceneLabel(scene, language)}</span>
                              <small>
                                {getCollectionLabel(scene.collection, language)}
                              </small>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {mode === "search" && (
        <>
          <div className="search-field">
            <SearchIcon size={16} className="search-field__icon" />
            <input
              ref={searchInputRef}
              className="panel__search"
              type="search"
              value={query}
              placeholder={t.searchPlaceholder}
              aria-label={t.search}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="filter-pills" role="group" aria-label={t.categories}>
            <button
              type="button"
              className={`filter-pill ${collectionFilter === "all" ? "is-active" : ""}`}
              onClick={() => setCollectionFilter("all")}
            >
              {t.allCollections}
            </button>
            {groups.map(([collection]) => (
              <button
                key={collection}
                type="button"
                className={`filter-pill ${collectionFilter === collection ? "is-active" : ""}`}
                onClick={() => setCollectionFilter(collection)}
              >
                {getCollectionLabel(collection, language)}
              </button>
            ))}
          </div>

          <p className="panel__count">{t.resultsCount(totalMatches)}</p>

          <div className="panel__body">
            {searchResults.length === 0 ? (
              <p className="gallery__empty">{t.noResults}</p>
            ) : (
              <ul className="panel__results">
                {searchResults.map(({ scene, label, collectionLabel }) => {
                  const isActive = scene.name === currentSceneName;
                  const thumb = proxyAssetUrl(scene.thumbnail);
                  return (
                    <li key={scene.name}>
                      <button
                        type="button"
                        className={`scene-row ${isActive ? "is-active" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => {
                          onSelect(scene.name);
                          onClose();
                        }}
                      >
                        {thumb && (
                          <img
                            className="scene-row__thumb"
                            src={thumb}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        <span className="scene-row__meta">
                          <span>{label}</span>
                          <small>{collectionLabel}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

