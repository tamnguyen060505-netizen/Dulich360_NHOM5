/**
 * Interactive 2D OpenStreetMap canvas with zero-rerender drag panning,
 * wheel & pinch zoom, precomputed Mercator markers, hover tooltips, and recenter.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { getSceneLabel, getUiText } from "../tour/i18n";
import type { MapData, MapMarker, Scene } from "../tour/types";
import { CloseIcon, CrosshairIcon, MinusIcon, PlusIcon } from "./Icons";

interface MapViewProps {
  scene: Scene | null;
  scenes?: Scene[];
  map: MapData | null;
  language?: string;
  onClose: () => void;
  onSelect: (sceneName: string) => void;
}

const TILE_SIZE = 256;

/** Normalized Web Mercator coordinates in [0, 1]. */
const projectUnit = (lat: number, lng: number) => {
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const clamped = Math.max(-0.9999, Math.min(0.9999, sinLat));
  return {
    nx: (lng + 180) / 360,
    ny: 0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI),
  };
};

const unproject = (px: number, py: number, zoom: number) => {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (px / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * py) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: Math.max(-85, Math.min(85, lat)), lng };
};

const tileUrl = (x: number, y: number, z: number) => {
  const n = 2 ** z;
  const wx = ((x % n) + n) % n;
  return `https://tile.openstreetmap.org/${z}/${wx}/${y}.png`;
};

const tileImageCache = new Map<string, HTMLImageElement>();
const MAX_CACHED_TILE_IMAGES = 256;
const tileListeners = new Set<(ok: boolean) => void>();

interface IndexedMarker extends MapMarker {
  nx: number;
  ny: number;
  resolvedLabel: string;
}

export function MapView({
  scene,
  scenes = [],
  map,
  language = "vn",
  onClose,
  onSelect,
}: MapViewProps) {
  const dialogRef = useDialogFocus();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const t = getUiText(language);

  const [zoom, setZoom] = useState(14);
  const [failed, setFailed] = useState(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const centerRef = useRef<{ lat: number; lng: number } | null>(null);
  const hoveredMarkerRef = useRef<IndexedMarker | null>(null);
  const paintFrameRef = useRef(0);
  const unmountedRef = useRef(false);

  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    lastPinchDist: 0,
  });

  useEffect(() => {
    unmountedRef.current = false;
    const listener = (ok: boolean) => {
      if (unmountedRef.current) return;
      if (ok) {
        setFailed(false);
        schedulePaintRef.current();
      } else {
        setFailed(true);
      }
    };
    tileListeners.add(listener);
    return () => {
      unmountedRef.current = true;
      tileListeners.delete(listener);
      if (paintFrameRef.current) cancelAnimationFrame(paintFrameRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const sceneByName = useMemo(
    () =>
      new Map(scenes.map((item) => [item.name.toLowerCase(), item] as const)),
    [scenes],
  );

  // Precompute normalized Mercator coordinates once when markers/scenes change.
  const allMarkers = useMemo<IndexedMarker[]>(() => {
    const list: IndexedMarker[] = [];
    const seenScenes = new Set<string>();

    for (const marker of map?.markers ?? []) {
      const key = marker.scene?.toLowerCase();
      if (key) seenScenes.add(key);
      const match = key ? sceneByName.get(key) : undefined;
      const resolvedLabel = match
        ? getSceneLabel(match, language)
        : marker.label;
      const { nx, ny } = projectUnit(marker.lat, marker.lng);
      list.push({ ...marker, nx, ny, resolvedLabel });
    }

    for (const s of scenes) {
      if (s.lat === null || s.lng === null) continue;
      const key = s.name.toLowerCase();
      if (seenScenes.has(key)) continue;
      seenScenes.add(key);
      const { nx, ny } = projectUnit(s.lat, s.lng);
      const resolvedLabel = getSceneLabel(s, language);
      list.push({
        id: `scene-${s.name}`,
        scene: s.name,
        label: resolvedLabel,
        resolvedLabel,
        lat: s.lat,
        lng: s.lng,
        nx,
        ny,
      });
    }
    return list;
  }, [map, scenes, sceneByName, language]);

  const destinations = useMemo(() => {
    const unique = new Map<string, IndexedMarker>();
    for (const marker of allMarkers) {
      if (marker.scene) unique.set(marker.scene.toLowerCase(), marker);
    }
    return [...unique.values()].sort((a, b) =>
      a.resolvedLabel.localeCompare(b.resolvedLabel, language === "vn" ? "vi" : language),
    );
  }, [allMarkers, language]);

  const current = useMemo(() => {
    if (!scene) return null;
    const label = getSceneLabel(scene, language);
    if (scene.lat !== null && scene.lng !== null) {
      return { lat: scene.lat, lng: scene.lng, label };
    }
    const marker = allMarkers.find(
      (m) => m.scene?.toLowerCase() === scene.name.toLowerCase(),
    );
    return marker ? { lat: marker.lat, lng: marker.lng, label } : null;
  }, [scene, allMarkers, language]);

  const schedulePaintRef = useRef<() => void>(() => {});

  const paintNow = useCallback(() => {
    if (unmountedRef.current) return;
    const canvas = canvasRef.current;
    const center = centerRef.current;
    if (!canvas || !center) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0a101b";
    ctx.fillRect(0, 0, width, height);

    const z = zoomRef.current;
    const scale = TILE_SIZE * 2 ** z;
    const originUnit = projectUnit(center.lat, center.lng);
    const originX = originUnit.nx * scale;
    const originY = originUnit.ny * scale;
    const halfX = width / 2;
    const halfY = height / 2;

    const firstX = Math.floor((originX - halfX) / TILE_SIZE);
    const lastX = Math.floor((originX + halfX) / TILE_SIZE);
    const firstY = Math.floor((originY - halfY) / TILE_SIZE);
    const lastY = Math.floor((originY + halfY) / TILE_SIZE);
    const maxTile = 2 ** z;

    for (let ty = firstY; ty <= lastY; ty++) {
      if (ty < 0 || ty >= maxTile) continue;
      for (let tx = firstX; tx <= lastX; tx++) {
        const url = tileUrl(tx, ty, z);
        const cached = tileImageCache.get(url);
        if (cached) {
          tileImageCache.delete(url);
          tileImageCache.set(url, cached);
        }
        const x = tx * TILE_SIZE - originX + halfX;
        const y = ty * TILE_SIZE - originY + halfY;
        if (cached && cached.complete && cached.naturalWidth > 0) {
          ctx.drawImage(cached, x, y, TILE_SIZE, TILE_SIZE);
        } else if (!cached) {
          const image = new Image();
          image.crossOrigin = "anonymous";
          tileImageCache.set(url, image);
          while (tileImageCache.size > MAX_CACHED_TILE_IMAGES) {
            const oldest = tileImageCache.keys().next();
            if (oldest.done) break;
            tileImageCache.delete(oldest.value);
          }
          image.addEventListener(
            "error",
            () => {
              if (tileImageCache.get(url) === image) tileImageCache.delete(url);
              for (const notify of tileListeners) notify(false);
            },
            { once: true },
          );
          image.addEventListener(
            "load",
            () => {
              if (tileImageCache.get(url) === image) {
                for (const notify of tileListeners) notify(true);
              }
            },
            { once: true },
          );
          image.src = url;
        }
      }
    }

    // Draw markers on top of map tiles.
    let currentPoint: { x: number; y: number; label: string } | null = null;
    let hoveredPoint: { x: number; y: number; label: string } | null = null;
    const currentSceneLower = scene?.name.toLowerCase() ?? "";
    const hoveredId = hoveredMarkerRef.current?.id;

    for (const marker of allMarkers) {
      const x = marker.nx * scale - originX + halfX;
      const y = marker.ny * scale - originY + halfY;
      if (x < -24 || x > width + 24 || y < -24 || y > height + 24) continue;

      const isCurrent =
        currentSceneLower !== "" &&
        marker.scene?.toLowerCase() === currentSceneLower;
      if (isCurrent) {
        currentPoint = { x, y, label: current?.label || marker.resolvedLabel };
        continue;
      }

      const isHovered = hoveredId === marker.id;
      if (isHovered) {
        hoveredPoint = { x, y, label: marker.resolvedLabel };
      }

      ctx.beginPath();
      ctx.arc(x, y, isHovered ? 8 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? "#5eead4" : "#2dd4bf";
      ctx.fill();
      ctx.strokeStyle = isHovered ? "#ffffff" : "#07101c";
      ctx.lineWidth = isHovered ? 2.5 : 1.75;
      ctx.stroke();
    }

    if (currentPoint) {
      drawMarkerCallout(ctx, currentPoint.x, currentPoint.y, currentPoint.label, true);
    }
    if (hoveredPoint) {
      drawMarkerCallout(ctx, hoveredPoint.x, hoveredPoint.y, hoveredPoint.label, false);
    }
  }, [allMarkers, scene, current]);

  const schedulePaint = useCallback(() => {
    if (unmountedRef.current || paintFrameRef.current !== 0) return;
    paintFrameRef.current = requestAnimationFrame(() => {
      paintFrameRef.current = 0;
      paintNow();
    });
  }, [paintNow]);

  schedulePaintRef.current = schedulePaint;

  // Initialize center to current scene or map default.
  useEffect(() => {
    if (current) {
      centerRef.current = { lat: current.lat, lng: current.lng };
    } else if (map?.default) {
      centerRef.current = {
        lat: Number(map.default.lat),
        lng: Number(map.default.lng),
      };
    }
    schedulePaint();
  }, [current, map, schedulePaint]);

  useEffect(() => {
    schedulePaint();
  }, [zoom, schedulePaint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => schedulePaint());
    ro.observe(canvas);
    const onNativeWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY < 0) setZoom((z) => Math.min(18, z + 1));
      else if (event.deltaY > 0) setZoom((z) => Math.max(4, z - 1));
    };
    canvas.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => {
      ro.disconnect();
      canvas.removeEventListener("wheel", onNativeWheel);
    };
  }, [schedulePaint]);

  const findMarkerAt = (clientX: number, clientY: number): IndexedMarker | null => {
    const canvas = canvasRef.current;
    const center = centerRef.current;
    if (!canvas || !center) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const scale = TILE_SIZE * 2 ** zoomRef.current;
    const origin = projectUnit(center.lat, center.lng);
    const originX = origin.nx * scale;
    const originY = origin.ny * scale;

    let closest: IndexedMarker | null = null;
    let bestDist = 15;
    for (const marker of allMarkers) {
      if (!marker.scene) continue;
      const mx = marker.nx * scale - originX + rect.width / 2;
      const my = marker.ny * scale - originY + rect.height / 2;
      const dist = Math.hypot(mx - x, my - y);
      if (dist <= bestDist) {
        bestDist = dist;
        closest = marker;
      }
    }
    return closest;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const center = centerRef.current;
    if (!center) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    event.currentTarget.setPointerCapture(event.pointerId);

    const scale = TILE_SIZE * 2 ** zoomRef.current;
    const origin = projectUnit(center.lat, center.lng);

    if (pointersRef.current.size === 1) {
      dragRef.current = {
        active: true,
        moved: false,
        startX: event.clientX,
        startY: event.clientY,
        originX: origin.nx * scale,
        originY: origin.ny * scale,
        lastPinchDist: 0,
      };
    } else if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      dragRef.current.moved = true;
      dragRef.current.lastPinchDist = Math.hypot(
        pts[0].x - pts[1].x,
        pts[0].y - pts[1].y,
      );
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (pointersRef.current.size >= 2) {
        const pts = [...pointersRef.current.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (dragRef.current.lastPinchDist > 0) {
          const ratio = dist / dragRef.current.lastPinchDist;
          if (ratio > 1.25) {
            setZoom((z) => Math.min(18, z + 1));
            dragRef.current.lastPinchDist = dist;
          } else if (ratio < 0.8) {
            setZoom((z) => Math.max(4, z - 1));
            dragRef.current.lastPinchDist = dist;
          }
        }
        return;
      }

      if (!dragRef.current.active) return;
      const dx = event.clientX - dragRef.current.startX;
      const dy = event.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      centerRef.current = unproject(
        dragRef.current.originX - dx,
        dragRef.current.originY - dy,
        zoomRef.current,
      );
      schedulePaint();
      return;
    }

    // Hover marker feedback when not dragging.
    const hit = findMarkerAt(event.clientX, event.clientY);
    if (hit?.id !== hoveredMarkerRef.current?.id) {
      hoveredMarkerRef.current = hit;
      if (canvasRef.current) {
        canvasRef.current.style.cursor = hit ? "pointer" : "grab";
      }
      schedulePaint();
    }
  };

  const handlePointerEnd = (
    event: React.PointerEvent<HTMLCanvasElement>,
    cancelled: boolean,
  ) => {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (pointersRef.current.size === 1) {
      // Re-anchor drag origin at the current zoom scale so lifting one finger
      // after a pinch never teleports the map.
      const remaining = pointersRef.current.values().next().value;
      const center = centerRef.current;
      if (remaining && center) {
        const scale = TILE_SIZE * 2 ** zoomRef.current;
        const origin = projectUnit(center.lat, center.lng);
        dragRef.current = {
          active: true,
          moved: true,
          startX: remaining.x,
          startY: remaining.y,
          originX: origin.nx * scale,
          originY: origin.ny * scale,
          lastPinchDist: 0,
        };
      }
      return;
    }

    if (pointersRef.current.size > 1) return;

    const wasActive = dragRef.current.active;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.lastPinchDist = 0;

    if (cancelled || !wasActive || wasMoved) return;

    const hit = findMarkerAt(event.clientX, event.clientY);
    if (hit?.scene) onSelect(hit.scene);
  };

  const handleMapKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const center = centerRef.current;
    if (!center) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      setZoom((z) => Math.min(18, z + 1));
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      setZoom((z) => Math.max(4, z - 1));
      return;
    }
    const step = event.shiftKey ? 240 : 96;
    const dx =
      event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy =
      event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (dx === 0 && dy === 0) return;
    event.preventDefault();
    const scale = TILE_SIZE * 2 ** zoomRef.current;
    const origin = projectUnit(center.lat, center.lng);
    centerRef.current = unproject(
      origin.nx * scale + dx,
      origin.ny * scale + dy,
      zoomRef.current,
    );
    schedulePaint();
  };

  const recenter = () => {
    if (!current) return;
    centerRef.current = { lat: current.lat, lng: current.lng };
    setZoom(14);
    schedulePaint();
  };

  return (
    <div
      ref={dialogRef}
      className="modal modal--map"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__panel">
        <header className="modal__head">
          <h2 id="map-modal-title">{t.mapTitle}</h2>
          <button
            type="button"
            className="modal__close"
            onClick={onClose}
            aria-label={t.mapClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="mapview">
          <canvas
            ref={canvasRef}
            className="mapview__canvas"
            role="region"
            tabIndex={0}
            aria-label={t.mapAria}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => handlePointerEnd(e, false)}
            onPointerCancel={(e) => handlePointerEnd(e, true)}
            onKeyDown={handleMapKeyDown}
          />
          <div className="mapview__destination-picker">
            <label className="visually-hidden" htmlFor="map-destination">
              {t.mapChooseDestination}
            </label>
            <select
              id="map-destination"
              value=""
              onChange={(event) => {
                if (event.target.value) onSelect(event.target.value);
              }}
            >
              <option value="">{t.mapChooseDestination}</option>
              {destinations.map((marker) => {
                const name = marker.scene ?? "";
                return (
                  <option key={name || marker.id} value={name}>
                    {marker.resolvedLabel}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="mapview__controls">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(18, z + 1))}
              aria-label={t.zoomIn}
              title={t.zoomIn}
            >
              <PlusIcon size={16} />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(4, z - 1))}
              aria-label={t.zoomOut}
              title={t.zoomOut}
            >
              <MinusIcon size={16} />
            </button>
            {current && (
              <button
                type="button"
                onClick={recenter}
                aria-label={t.mapRecenter}
                title={t.mapRecenter}
              >
                <CrosshairIcon size={16} />
              </button>
            )}
          </div>
          {failed && <p className="mapview__note">{t.mapTilesFailed}</p>}
          {current && !failed && (
            <p className="mapview__note mapview__note--current">
              {current.label} · {current.lat.toFixed(5)},{" "}
              {current.lng.toFixed(5)}
            </p>
          )}
          <a
            className="mapview__attribution"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            © OpenStreetMap
          </a>
        </div>
      </div>
    </div>
  );
}

function drawMarkerCallout(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  isCurrent: boolean,
) {
  if (isCurrent) {
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(245, 158, 11, 0.28)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.font = '600 12px "Be Vietnam Pro", system-ui, sans-serif';
  const textWidth = ctx.measureText(label).width;
  const boxW = textWidth + 18;
  const boxH = 26;
  const boxX = x - boxW / 2;
  const boxY = y - 40;
  ctx.fillStyle = "rgba(9, 14, 24, 0.92)";
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 13);
  ctx.fill();
  ctx.strokeStyle = isCurrent
    ? "rgba(245, 158, 11, 0.7)"
    : "rgba(45, 212, 191, 0.65)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = "#f5f7fb";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, boxY + boxH / 2);
}

export default MapView;
