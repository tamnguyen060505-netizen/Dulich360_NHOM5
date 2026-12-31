/**
 * Application shell.
 *
 * Keeps camera-motion and tile-stats updates completely outside React state so
 * dragging the 360° panorama never re-renders the UI tree.
 */
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CameraDock } from "./components/CameraDock";
import { ExplorePanel } from "./components/ExplorePanel";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CompassIcon,
  GalleryIcon,
  GlobeIcon,
  GyroIcon,
  MapIcon,
  PlayCircleIcon,
  SearchIcon,
  ShareIcon,
} from "./components/Icons";
import {
  PanoramaViewer,
  type ViewerHandle,
  type ViewerStats,
} from "./components/PanoramaViewer";
import { useGyroscope } from "./hooks/useGyroscope";
import {
  buildDeepLink,
  captureInitialDeepLink,
  parseDeepLink,
  type LookAt,
} from "./tour/deepLink";
import {
  HTML_LANG_MAP,
  LANGUAGE_DISPLAY_LABELS,
  getCollectionLabel,
  getSceneLabel,
  getUiText,
} from "./tour/i18n";
import { useStore } from "./tour/store";
import type { Hotspot, Scene } from "./tour/types";
import { lookupScene, tourActions, tourStore } from "./tour/useTour";

const MapView = lazy(() => import("./components/MapView"));
const Gallery = lazy(() => import("./components/Gallery"));
const ShareDialog = lazy(() => import("./components/ShareDialog"));
const AutoTourPlayer = lazy(() => import("./components/AutoTourPlayer"));

type PanelMode = "none" | "explore" | "search";
type Overlay = "none" | "map" | "gallery" | "share" | "autotour";

export default function App() {
  const index = useStore(tourStore, (s) => s.index);
  const sceneMap = useStore(tourStore, (s) => s.sceneMap);
  const loading = useStore(tourStore, (s) => s.loading);
  const error = useStore(tourStore, (s) => s.error);
  const currentSceneName = useStore(tourStore, (s) => s.currentScene);
  const history = useStore(tourStore, (s) => s.history);
  const visited = useStore(tourStore, (s) => s.visited);

  const [viewer, setViewer] = useState<ViewerHandle | null>(null);
  const [panel, setPanel] = useState<PanelMode>("none");
  const [overlay, setOverlay] = useState<Overlay>("none");
  const [language, setLanguage] = useState("vn");
  const [showHotspots, setShowHotspots] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDebugHud, setShowDebugHud] = useState(false);
  const [pendingLookAt, setPendingLookAt] = useState<{
    scene: string;
    lookAt: LookAt;
  } | null>(null);
  const [gyroToastDismissed, setGyroToastDismissed] = useState(false);

  const t = getUiText(language);

  // Refs updated outside React state for 60fps zero-rerender performance.
  const initialLinkRef = useRef(captureInitialDeepLink());
  const urlTimerRef = useRef<number | null>(null);
  const pendingViewRef = useRef<LookAt | null>(null);
  const skipNextPushRef = useRef(true);
  const compassNeedleRef = useRef<SVGSVGElement | null>(null);
  const hudElRef = useRef<HTMLDivElement | null>(null);
  const panelOpenerRef = useRef<HTMLButtonElement | null>(null);
  const exploreBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchBtnRef = useRef<HTMLButtonElement | null>(null);

  // Sync <html lang> with the selected UI language.
  useEffect(() => {
    document.documentElement.lang = HTML_LANG_MAP[language] ?? "en";
  }, [language]);

  // Load the tour index once.
  useEffect(() => {
    void tourActions.load();
  }, []);

  // Track browser fullscreen state.
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Apply the initial deep link once the index loads.
  useEffect(() => {
    if (!index || currentSceneName) return;
    const requested = initialLinkRef.current.scene;
    const matched = lookupScene(sceneMap, requested);
    const target = matched?.name ?? index.scenes[0]?.name;
    if (!target) return;

    if (
      matched &&
      initialLinkRef.current.lookAt &&
      requested &&
      requested.toLowerCase() === matched.name.toLowerCase()
    ) {
      setPendingLookAt({
        scene: matched.name,
        lookAt: initialLinkRef.current.lookAt,
      });
    }
    skipNextPushRef.current = true;
    tourActions.goTo(target, false);
  }, [index, sceneMap, currentSceneName]);

  const navigateToScene = useCallback((sceneName: string, remember = true) => {
    setPendingLookAt(null);
    skipNextPushRef.current = !remember;
    tourActions.goTo(sceneName, remember);
    setOverlay("none");
  }, []);

  const handleAutoTourSelect = useCallback((sceneName: string) => {
    setPendingLookAt(null);
    skipNextPushRef.current = true;
    tourActions.goTo(sceneName, false);
  }, []);

  // Listen to browser Back/Forward navigation.
  useEffect(() => {
    if (!index) return;
    const onPopState = () => {
      const link = parseDeepLink(window.location.search);
      if (!link.scene) return;
      const matched = lookupScene(sceneMap, link.scene);
      if (!matched) return;
      const activeScene = tourStore.getState().currentScene;
      if (activeScene === matched.name) {
        setPendingLookAt(null);
        if (link.lookAt) viewer?.setView(link.lookAt);
        setOverlay("none");
        return;
      }
      setPendingLookAt(
        link.lookAt ? { scene: matched.name, lookAt: link.lookAt } : null,
      );
      skipNextPushRef.current = true;
      tourActions.goTo(matched.name, false);
      setOverlay("none");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [index, sceneMap, viewer]);

  // Global keyboard shortcuts: `/` or `Ctrl+K` for Search, `H` for immersive UI, `Alt+D` for debug HUD, `Escape` to close.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (event.key === "Escape") {
        if (immersive) {
          setImmersive(false);
        } else if (panel !== "none") {
          setPanel("none");
          panelOpenerRef.current?.focus();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setImmersive(false);
        setOverlay("none");
        panelOpenerRef.current = searchBtnRef.current;
        setPanel("search");
        return;
      }

      if (isTyping) return;

      if (event.key === "/") {
        event.preventDefault();
        setImmersive(false);
        setOverlay("none");
        panelOpenerRef.current = searchBtnRef.current;
        setPanel("search");
      } else if (
        event.key.toLowerCase() === "h" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        overlay === "none"
      ) {
        setImmersive((prev) => !prev);
      } else if (event.altKey && event.key.toLowerCase() === "d") {
        setShowDebugHud((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panel, immersive, overlay]);

  const currentScene = useMemo<Scene | null>(
    () => lookupScene(sceneMap, currentSceneName),
    [sceneMap, currentSceneName],
  );

  // Sibling scenes in the current collection for quick Prev / Next stepping.
  const collectionNeighbors = useMemo(() => {
    if (!index || !currentScene) return { prev: null, next: null, position: 0, total: 0 };
    const siblings = index.scenes.filter(
      (s) => s.collection === currentScene.collection,
    );
    const idx = siblings.findIndex((s) => s.name === currentScene.name);
    if (idx < 0 || siblings.length <= 1) {
      return { prev: null, next: null, position: 1, total: siblings.length };
    }
    return {
      prev: siblings[(idx - 1 + siblings.length) % siblings.length],
      next: siblings[(idx + 1) % siblings.length],
      position: idx + 1,
      total: siblings.length,
    };
  }, [index, currentScene]);

  const initialLookAtForScene =
    currentScene && pendingLookAt?.scene === currentScene.name
      ? pendingLookAt.lookAt
      : null;

  // Keep compass needle synced when exiting immersive mode or after viewer init.
  useEffect(() => {
    if (immersive || !viewer || !compassNeedleRef.current) return;
    const view = viewer.getView();
    compassNeedleRef.current.style.transform = `rotate(${(-view.hlookat).toFixed(1)}deg)`;
  }, [immersive, viewer, currentSceneName]);

  // Update URL when scene changes (pushState on explicit navigation, replaceState on initial/popstate).
  useEffect(() => {
    if (!currentSceneName || !viewer) return;
    if (urlTimerRef.current !== null) {
      window.clearTimeout(urlTimerRef.current);
      urlTimerRef.current = null;
    }
    pendingViewRef.current = null;
    const view = viewer.getView();
    const queryStr = buildDeepLink(currentSceneName, view);
    const nextUrl = `?${queryStr}`;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      window.history.replaceState({ scene: currentSceneName }, "", nextUrl);
    } else if (window.location.search !== nextUrl) {
      window.history.pushState({ scene: currentSceneName }, "", nextUrl);
    }
  }, [currentSceneName, viewer]);

  useEffect(
    () => () => {
      if (urlTimerRef.current !== null) window.clearTimeout(urlTimerRef.current);
    },
    [],
  );

  // Gyroscope orientation driving camera on mobile devices.
  const gyro = useGyroscope({
    onRotate: useCallback(
      (hlookatDelta: number, vlookatDelta: number) => {
        const view = viewer?.getView();
        if (!view) return;
        viewer?.setView({
          hlookat: view.hlookat + hlookatDelta,
          vlookat: Math.max(-85, Math.min(85, view.vlookat + vlookatDelta)),
        });
      },
      [viewer],
    ),
  });

  // Update compass rotation + debounced URL without triggering React re-renders.
  const handleViewChange = useCallback((nextView: LookAt) => {
    if (compassNeedleRef.current) {
      compassNeedleRef.current.style.transform = `rotate(${(-nextView.hlookat).toFixed(1)}deg)`;
    }
    pendingViewRef.current = nextView;
    if (urlTimerRef.current !== null) window.clearTimeout(urlTimerRef.current);
    urlTimerRef.current = window.setTimeout(() => {
      urlTimerRef.current = null;
      const activeScene = tourStore.getState().currentScene;
      const latestView = pendingViewRef.current;
      pendingViewRef.current = null;
      if (!activeScene || !latestView) return;
      const queryStr = buildDeepLink(activeScene, latestView);
      window.history.replaceState({ scene: activeScene }, "", `?${queryStr}`);
    }, 220);
  }, []);

  // Update optional debug HUD directly via DOM ref (zero React re-renders & no screen-reader spam).
  const handleStats = useCallback(
    (stats: ViewerStats) => {
      const el = hudElRef.current;
      if (!el) return;
      const pendingPart =
        stats.tilesPending > 0 ? ` · ${stats.tilesPending} ${t.pending}` : "";
      el.textContent = `L${stats.level} · ${stats.tilesLoaded} ${t.tiles}${pendingPart} · ${stats.frameMs.toFixed(1)} ms`;
    },
    [t.tiles, t.pending],
  );

  const handleHotspot = useCallback(
    (hotspot: Hotspot) => {
      if (!hotspot.target) return;
      if (/^https?:\/\//i.test(hotspot.target)) {
        try {
          const parsed = new URL(hotspot.target);
          if (
            (parsed.protocol === "https:" || parsed.protocol === "http:") &&
            !parsed.username &&
            !parsed.password
          ) {
            window.open(parsed.href, "_blank", "noopener,noreferrer");
          }
        } catch {
          // Ignore malformed external URLs.
        }
        return;
      }
      navigateToScene(hotspot.target);
    },
    [navigateToScene],
  );

  const openPanel = (next: PanelMode, trigger: HTMLButtonElement | null) => {
    setOverlay("none");
    setPanel((curr) => {
      if (curr === next) {
        return "none";
      }
      panelOpenerRef.current = trigger;
      return next;
    });
  };

  const closePanel = useCallback(() => {
    setPanel("none");
    panelOpenerRef.current?.focus();
  }, []);

  const openOverlay = (next: Overlay) => {
    setPanel("none");
    setOverlay(next);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in embedded contexts.
    }
  };

  const resetView = () => {
    if (!viewer || !currentScene) return;
    viewer.animateTo({
      hlookat: currentScene.view.hlookat,
      vlookat: currentScene.view.vlookat,
      fov: currentScene.view.fov,
    });
  };

  if (loading) {
    return (
      <div className="state state--loading">
        <div className="spinner" aria-hidden="true" />
        <p className="state__title">{t.loading}</p>
        <p className="state__sub">{t.loadingSub}</p>
      </div>
    );
  }

  if (error || !index) {
    return (
      <div className="state state--error" role="alert">
        <h1>{t.errorTitle}</h1>
        <p>{error ? `${t.loadError} (${error})` : t.fallbackError}</p>
        <button
          type="button"
          onClick={() => void tourActions.load("/data/tour-index.json", true)}
        >
          {t.retry}
        </button>
      </div>
    );
  }

  const shareUrl =
    overlay === "share"
      ? `${window.location.origin}${window.location.pathname}?${buildDeepLink(
          currentSceneName ?? undefined,
          viewer?.getView(),
        )}`
      : "";

  const currentSceneTitle = currentScene
    ? getSceneLabel(currentScene, language)
    : "";
  const currentCollectionTitle = currentScene
    ? getCollectionLabel(currentScene.collection, language)
    : "";

  return (
    <div className={`app ${immersive ? "app--immersive" : ""}`}>
      <PanoramaViewer
        scene={currentScene}
        initialLookAt={initialLookAtForScene}
        language={language}
        showHotspots={showHotspots && !immersive}
        onReady={setViewer}
        onViewChange={handleViewChange}
        onHotspotClick={handleHotspot}
        onStats={handleStats}
      />

      {!immersive && (
        <header className="topbar">
          <div className="topbar__brand">
            <span className="topbar__mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <ellipse cx="12" cy="12" rx="4" ry="9" stroke="currentColor" strokeWidth="1.5" />
                <path d="M3 12h18" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
            <span className="topbar__title">{t.brandTitle}</span>
          </div>

          <nav className="topbar__actions" aria-label={t.mainNavigation}>
            <button
              ref={exploreBtnRef}
              type="button"
              className={`chip ${panel === "explore" ? "chip--on" : ""}`}
              aria-expanded={panel === "explore"}
              aria-label={t.explore}
              title={t.explore}
              onClick={() => openPanel("explore", exploreBtnRef.current)}
            >
              <CompassIcon size={15} />
              <span className="chip__label">{t.explore}</span>
            </button>

            <button
              ref={searchBtnRef}
              type="button"
              className={`chip ${panel === "search" ? "chip--on" : ""}`}
              aria-expanded={panel === "search"}
              aria-label={t.search}
              title={`${t.search} (/)`}
              onClick={() => openPanel("search", searchBtnRef.current)}
            >
              <SearchIcon size={15} />
              <span className="chip__label">{t.search}</span>
            </button>

            <button
              type="button"
              className={`chip ${overlay === "map" ? "chip--on" : ""}`}
              aria-label={t.map}
              title={t.map}
              onClick={() => openOverlay("map")}
            >
              <MapIcon size={15} />
              <span className="chip__label">{t.map}</span>
            </button>

            <button
              type="button"
              className={`chip ${overlay === "gallery" ? "chip--on" : ""}`}
              aria-label={t.gallery}
              title={t.gallery}
              onClick={() => openOverlay("gallery")}
            >
              <GalleryIcon size={15} />
              <span className="chip__label">{t.gallery}</span>
            </button>

            <button
              type="button"
              className={`chip ${overlay === "autotour" ? "chip--on" : ""}`}
              aria-label={t.autotour}
              title={t.autotour}
              onClick={() => openOverlay("autotour")}
            >
              <PlayCircleIcon size={15} />
              <span className="chip__label">{t.autotour}</span>
            </button>

            <button
              type="button"
              className={`chip ${overlay === "share" ? "chip--on" : ""}`}
              aria-label={t.share}
              title={t.share}
              onClick={() => openOverlay("share")}
            >
              <ShareIcon size={15} />
              <span className="chip__label">{t.share}</span>
            </button>

            {gyro.supported && (
              <button
                type="button"
                className={`chip ${gyro.active ? "chip--on" : ""}`}
                onClick={() => {
                  setGyroToastDismissed(false);
                  gyro.toggle();
                }}
                aria-pressed={gyro.active}
                aria-label={gyro.active ? t.gyroActive : t.gyro}
                title={gyro.active ? t.gyroActive : t.gyro}
              >
                <GyroIcon size={15} />
                <span className="chip__label">
                  {gyro.active ? t.gyroActive : t.gyro}
                </span>
              </button>
            )}

            <label className="chip chip--select" title={t.language}>
              <GlobeIcon size={14} className="chip--select__icon" />
              <span className="visually-hidden">{t.language}</span>
              <select
                value={language}
                aria-label={t.language}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {index.languages.map((item) => (
                  <option key={item.id} value={item.id}>
                    {LANGUAGE_DISPLAY_LABELS[item.id] ?? item.label}
                  </option>
                ))}
              </select>
            </label>
          </nav>
        </header>
      )}

      {gyro.permissionDenied && !gyroToastDismissed && !immersive && (
        <div className="toast" role="alert">
          <span>{t.gyroDenied}</span>
          <button
            type="button"
            className="toast__close"
            onClick={() => setGyroToastDismissed(true)}
            aria-label={t.close}
          >
            ×
          </button>
        </div>
      )}

      {!immersive && panel !== "none" && (
        <ExplorePanel
          mode={panel}
          scenes={index.scenes}
          sceneMap={sceneMap}
          visited={visited}
          currentSceneName={currentScene?.name ?? null}
          language={language}
          onSelect={(name) => {
            navigateToScene(name);
            if (window.innerWidth <= 768) closePanel();
          }}
          onClose={closePanel}
        />
      )}

      <CameraDock
        language={language}
        compassNeedleRef={compassNeedleRef}
        showHotspots={showHotspots}
        isFullscreen={isFullscreen}
        immersive={immersive}
        onZoomIn={() => viewer?.zoomBy(-14)}
        onZoomOut={() => viewer?.zoomBy(14)}
        onResetView={resetView}
        onToggleHotspots={() => setShowHotspots((v) => !v)}
        onToggleFullscreen={() => void toggleFullscreen()}
        onToggleImmersive={() => setImmersive((v) => !v)}
      />

      {!immersive && currentScene && (
        <footer className="caption">
          <div className="caption__row">
            {collectionNeighbors.prev && (
              <button
                type="button"
                className="caption__step"
                onClick={() => navigateToScene(collectionNeighbors.prev!.name)}
                aria-label={t.prevScene}
                title={getSceneLabel(collectionNeighbors.prev, language)}
              >
                <ChevronLeftIcon size={17} />
              </button>
            )}

            <div className="caption__body">
              <div className="caption__eyebrow">
                <span className="caption__badge">{currentCollectionTitle}</span>
                {collectionNeighbors.total > 1 && (
                  <span className="caption__index">
                    {collectionNeighbors.position}/{collectionNeighbors.total}
                  </span>
                )}
              </div>
              <h1 className="caption__title">{currentSceneTitle}</h1>
              <p className="caption__meta">
                {currentScene.lat !== null && currentScene.lng !== null && (
                  <span>
                    {currentScene.lat.toFixed(5)}, {currentScene.lng.toFixed(5)}
                    {currentScene.alt !== null ? ` · ${currentScene.alt} m` : ""}
                  </span>
                )}
                {currentScene.hotspots.length > 0 && (
                  <span>{t.hotspotsCount(currentScene.hotspots.length)}</span>
                )}
              </p>
            </div>

            {collectionNeighbors.next && (
              <button
                type="button"
                className="caption__step"
                onClick={() => navigateToScene(collectionNeighbors.next!.name)}
                aria-label={t.nextScene}
                title={getSceneLabel(collectionNeighbors.next, language)}
              >
                <ChevronRightIcon size={17} />
              </button>
            )}
          </div>

          {history.length > 0 && (
            <div className="caption__actions">
              <button
                type="button"
                className="chip chip--compact"
                onClick={() => {
                  setPendingLookAt(null);
                  skipNextPushRef.current = false;
                  tourActions.back();
                  setOverlay("none");
                }}
              >
                <ArrowLeftIcon size={14} />
                <span>{t.back}</span>
              </button>
            </div>
          )}
        </footer>
      )}

      <Suspense fallback={null}>
        {overlay === "map" && (
          <MapView
            scene={currentScene}
            scenes={index.scenes}
            map={index.map}
            language={language}
            onClose={() => setOverlay("none")}
            onSelect={navigateToScene}
          />
        )}

        {overlay === "gallery" && (
          <Gallery
            albums={index.gallery}
            scene={currentScene}
            site={index.site}
            language={language}
            onClose={() => setOverlay("none")}
          />
        )}

        {overlay === "share" && (
          <ShareDialog
            scene={currentScene}
            url={shareUrl}
            language={language}
            onClose={() => setOverlay("none")}
          />
        )}

        {overlay === "autotour" && (
          <AutoTourPlayer
            tours={index.autoTours}
            language={language}
            immersive={immersive}
            onSelect={handleAutoTourSelect}
            onClose={() => setOverlay("none")}
          />
        )}
      </Suspense>

      {showDebugHud && (
        <div ref={hudElRef} className="hud" aria-hidden="true" />
      )}
    </div>
  );
}
