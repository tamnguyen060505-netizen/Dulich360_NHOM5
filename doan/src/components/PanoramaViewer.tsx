/**
 * Demand-driven WebGL2 panorama viewer with unified single-pass hotspot
 * projection, ResizeObserver, context-loss recovery, and WebGL error fallback.
 */
import { useEffect, useRef, useState } from "react";
import { PanoramaRenderer } from "../engine/PanoramaRenderer";
import { ViewController } from "../engine/ViewController";
import { mfovTangents, sphericalToDirection } from "../engine/cube";
import { getUiText } from "../tour/i18n";
import type { Hotspot, Scene } from "../tour/types";
import { ExternalLinkIcon } from "./Icons";

export interface ScreenHotspot {
  hotspot: Hotspot;
  x: number;
  y: number;
  visible: boolean;
}

export interface ViewerHandle {
  setView: (view: { hlookat?: number; vlookat?: number; fov?: number }) => void;
  animateTo: (
    view: { hlookat?: number; vlookat?: number; fov?: number },
    durationMs?: number,
  ) => void;
  zoomBy: (deltaFov: number) => void;
  getView: () => { hlookat: number; vlookat: number; fov: number };
  getHotspots: () => ScreenHotspot[];
}

export interface ViewerStats {
  level: number;
  tilesLoaded: number;
  tilesPending: number;
  frameMs: number;
}

export interface PanoramaViewerProps {
  scene: Scene | null;
  initialLookAt?: { hlookat: number; vlookat: number; fov: number } | null;
  language?: string;
  showHotspots?: boolean;
  onViewChange?: (view: {
    hlookat: number;
    vlookat: number;
    fov: number;
  }) => void;
  onHotspotClick?: (hotspot: Hotspot) => void;
  onReady?: (handle: ViewerHandle) => void;
  onStats?: (stats: ViewerStats) => void;
}

export function PanoramaViewer({
  scene,
  initialLookAt,
  language = "vn",
  showHotspots = true,
  onViewChange,
  onHotspotClick,
  onReady,
  onStats,
}: PanoramaViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hotspotContainerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<PanoramaRenderer | null>(null);
  const controllerRef = useRef<ViewController | null>(null);
  const viewRef = useRef({ hlookat: 0, vlookat: 0, fov: 100 });
  const hotspotsRef = useRef<ScreenHotspot[]>([]);
  const sceneRef = useRef<Scene | null>(null);
  const scheduleRenderRef = useRef<() => void>(() => {});
  const onViewChangeRef = useRef(onViewChange);
  const onHotspotClickRef = useRef(onHotspotClick);
  const onStatsRef = useRef(onStats);
  const onReadyRef = useRef(onReady);
  const initialLookAtRef = useRef(initialLookAt);

  const [initFailed, setInitFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  onViewChangeRef.current = onViewChange;
  onHotspotClickRef.current = onHotspotClick;
  onStatsRef.current = onStats;
  onReadyRef.current = onReady;
  initialLookAtRef.current = initialLookAt;

  // Create the renderer and controller once with demand-driven rendering.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let frame = 0;
    let lastStatsEmit = 0;

    const scheduleRender = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(renderFrame);
    };
    scheduleRenderRef.current = scheduleRender;

    let renderer: PanoramaRenderer;
    try {
      renderer = new PanoramaRenderer({
        canvas,
        onTileReady: scheduleRender,
        onContextLost: () => setContextLost(true),
        onContextRestored: () => {
          setContextLost(false);
          scheduleRender();
        },
      });
    } catch (error) {
      console.error("Failed to create the panorama renderer", error);
      setInitFailed(true);
      return;
    }

    rendererRef.current = renderer;
    if (import.meta.env.DEV) {
      (window as unknown as { __renderer?: unknown }).__renderer = renderer;
    }

    const controller = new ViewController({
      element: canvas,
      onChange: (view) => {
        viewRef.current = view;
        scheduleRender();
        onViewChangeRef.current?.(view);
      },
    });
    controllerRef.current = controller;

    const handle: ViewerHandle = {
      setView: (view) => controller.setView(view),
      animateTo: (view, durationMs) => controller.animateTo(view, durationMs),
      zoomBy: (deltaFov) => controller.zoomBy(deltaFov),
      getView: () => controller.view,
      getHotspots: () => hotspotsRef.current,
    };
    onReadyRef.current?.(handle);

    const renderFrame = () => {
      frame = 0;
      const width = canvas.clientWidth || 1;
      const height = canvas.clientHeight || 1;
      const view = viewRef.current;
      renderer.render(view, width / height);

      const projected = projectHotspots(sceneRef.current, view, width, height);
      hotspotsRef.current = projected;
      syncHotspotDom(hotspotContainerRef.current, projected, canvas);

      const now = performance.now();
      const stats = renderer.getStats();
      if (now - lastStatsEmit > 400 || stats.tilesPending === 0) {
        lastStatsEmit = now;
        onStatsRef.current?.({
          level: stats.level,
          tilesLoaded: stats.tilesLoaded,
          tilesPending: stats.tilesPending,
          frameMs: stats.frameMs,
        });
      }
    };

    const resizeObserver = new ResizeObserver(() => scheduleRender());
    resizeObserver.observe(canvas);
    scheduleRender();

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controller.dispose();
      renderer.dispose();
      if (import.meta.env.DEV) {
        delete (window as unknown as { __renderer?: unknown }).__renderer;
      }
      rendererRef.current = null;
      controllerRef.current = null;
      scheduleRenderRef.current = () => {};
    };
  }, []);

  // Atomically apply scene cube, camera limits, and target view together so
  // tiles are never requested for the previous scene's orientation.
  useEffect(() => {
    sceneRef.current = scene;
    const renderer = rendererRef.current;
    const controller = controllerRef.current;
    if (!renderer || !controller) return;

    if (!scene) {
      renderer.setCube({ url: "", multires: [] });
      scheduleRenderRef.current();
      return;
    }

    const targetView = initialLookAtRef.current ?? {
      hlookat: scene.view.hlookat,
      vlookat: scene.view.vlookat,
      fov: scene.view.fov,
    };

    controller.setLimits(
      scene.view.fovmin,
      scene.view.fovmax,
      scene.lock,
      targetView,
    );

    if (scene.cube && scene.cube.multires.length > 0) {
      renderer.setCube({
        url: scene.cube.url,
        multires: scene.cube.multires,
      });
    } else {
      renderer.setCube({ url: "", multires: [] });
    }

    scheduleRenderRef.current();
  }, [scene]);

  // Re-sync hotspot DOM immediately when toggling hotspot visibility or switching scenes.
  useEffect(() => {
    scheduleRenderRef.current();
  }, [showHotspots, scene?.name]);

  const t = getUiText(language);

  if (initFailed) {
    return (
      <div className="viewer viewer--error" role="alert">
        <div className="state state--error">
          <h1>{t.webglErrorTitle}</h1>
          <p>{t.webglErrorBody}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {t.retry}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="viewer">
      <canvas
        ref={canvasRef}
        className="viewer__canvas"
        tabIndex={0}
        aria-label={t.viewerAria}
      />
      {contextLost && (
        <div className="viewer__overlay viewer--error" role="alert">
          <div className="state state--error">
            <h1>{t.webglErrorTitle}</h1>
            <p>{t.webglErrorBody}</p>
            <button type="button" onClick={() => window.location.reload()}>
              {t.retry}
            </button>
          </div>
        </div>
      )}
      {showHotspots && (
        <div className="hotspots" ref={hotspotContainerRef}>
          {(scene?.hotspots ?? []).map((hotspot) => {
            const label =
              hotspot.titles?.[language] ||
              hotspot.titles?.vn ||
              hotspot.title ||
              hotspot.target;
            const isCallout = hotspot.style?.includes("callout") ?? false;
            const isExternal = /^https?:\/\//i.test(hotspot.target);
            return (
              <button
                key={hotspot.id}
                type="button"
                className={`hotspot ${isCallout ? "hotspot--callout" : ""}`}
                style={{ display: "none" }}
                onClick={() => onHotspotClickRef.current?.(hotspot)}
                aria-label={label}
                title={label}
              >
                {label && (
                  <span className="hotspot__label">
                    <span className="hotspot__text">{label}</span>
                    {isExternal && (
                      <ExternalLinkIcon
                        size={12}
                        className="hotspot__ext-icon"
                      />
                    )}
                  </span>
                )}
                {isCallout && (
                  <span className="hotspot__stem" aria-hidden="true" />
                )}
                <span className="hotspot__dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Updates hotspot DOM transforms in lockstep with the WebGL render frame. */
function syncHotspotDom(
  container: HTMLDivElement | null,
  items: ScreenHotspot[],
  canvas: HTMLCanvasElement,
): void {
  if (!container) return;
  const children = container.children;
  const count = Math.min(items.length, children.length);
  for (let i = 0; i < count; i++) {
    const child = children[i] as HTMLElement | undefined;
    if (!child) continue;
    const item = items[i];
    if (!item || !item.visible) {
      if (child.style.display !== "none") {
        // Avoid dropping focus to document.body when a focused hotspot pans off-screen.
        if (document.activeElement === child) {
          canvas.focus({ preventScroll: true });
        }
        child.style.display = "none";
      }
      continue;
    }
    if (child.style.display === "none") {
      child.style.display = "";
    }
    const transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, calc(-100% + 10px))`;
    if (child.dataset.tf !== transform) {
      child.dataset.tf = transform;
      child.style.transform = transform;
    }
  }
}

/** Projects the scene hotspots into screen coordinates. */
function projectHotspots(
  scene: Scene | null,
  view: { hlookat: number; vlookat: number; fov: number },
  width: number,
  height: number,
): ScreenHotspot[] {
  if (!scene || scene.hotspots.length === 0) return [];
  const out: ScreenHotspot[] = [];

  const yaw = (view.hlookat * Math.PI) / 180;
  const pitch = (-view.vlookat * Math.PI) / 180;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);

  const forwardX = sinYaw * cosPitch;
  const forwardY = sinPitch;
  const forwardZ = -cosYaw * cosPitch;
  const rightX = cosYaw;
  const rightZ = sinYaw;
  const upX = -sinYaw * sinPitch;
  const upY = cosPitch;
  const upZ = cosYaw * sinPitch;

  const { tanHalfX, tanHalfY } = mfovTangents(view.fov, width / height);
  const safeTanX = Math.max(1e-4, tanHalfX);
  const safeTanY = Math.max(1e-4, tanHalfY);

  for (const hotspot of scene.hotspots) {
    const dir = sphericalToDirection(hotspot.ath, hotspot.atv);
    const depth = dir.x * forwardX + dir.y * forwardY + dir.z * forwardZ;
    if (depth <= 0.05) {
      out.push({ hotspot, x: -9999, y: -9999, visible: false });
      continue;
    }

    const rx = dir.x * rightX + dir.z * rightZ;
    const uy = dir.x * upX + dir.y * upY + dir.z * upZ;

    const ndcX = rx / depth / safeTanX;
    const ndcY = uy / depth / safeTanY;

    const x = (ndcX * 0.5 + 0.5) * width;
    const y = (0.5 - ndcY * 0.5) * height;

    out.push({
      hotspot,
      x,
      y,
      visible:
        x >= -120 && x <= width + 120 && y >= -120 && y <= height + 120,
    });
  }

  return out;
}
