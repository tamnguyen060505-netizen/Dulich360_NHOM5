/**
 * Right-edge floating spatial camera controls:
 * - Live compass dial (rotated imperatively via ref for zero React re-renders)
 * - Zoom in / Zoom out buttons
 * - Hotspots visibility toggle
 * - Fullscreen toggle
 * - Hide/Show UI immersive toggle
 */
import type { RefObject } from "react";
import { getUiText } from "../tour/i18n";
import {
  ExitFullscreenIcon,
  EyeIcon,
  EyeOffIcon,
  FullscreenIcon,
  MinusIcon,
  PinIcon,
  PlusIcon,
} from "./Icons";

export interface CameraDockProps {
  language: string;
  compassNeedleRef: RefObject<SVGSVGElement | null>;
  showHotspots: boolean;
  isFullscreen: boolean;
  immersive: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onToggleHotspots: () => void;
  onToggleFullscreen: () => void;
  onToggleImmersive: () => void;
}

export function CameraDock({
  language,
  compassNeedleRef,
  showHotspots,
  isFullscreen,
  immersive,
  onZoomIn,
  onZoomOut,
  onResetView,
  onToggleHotspots,
  onToggleFullscreen,
  onToggleImmersive,
}: CameraDockProps) {
  const t = getUiText(language);

  if (immersive) {
    return (
      <div className="dock dock--immersive">
        <button
          type="button"
          className="dock__btn dock__btn--accent"
          onClick={onToggleImmersive}
          aria-label={t.showUi}
          title={t.showUi}
        >
          <EyeIcon size={18} />
        </button>
      </div>
    );
  }

  return (
    <div className="dock" role="toolbar" aria-label={t.resetView}>
      <button
        type="button"
        className="dock__btn dock__compass"
        onClick={onResetView}
        aria-label={t.compassLabel}
        title={t.resetView}
      >
        <span className="dock__north" aria-hidden="true">
          {t.north}
        </span>
        <svg
          ref={compassNeedleRef}
          className="dock__needle"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <polygon points="12 3 15 12 12 10.5 9 12" fill="var(--accent-warm)" />
          <polygon points="12 21 9 12 12 13.5 15 12" fill="rgba(255,255,255,0.45)" />
        </svg>
      </button>

      <div className="dock__group">
        <button
          type="button"
          className="dock__btn"
          onClick={onZoomIn}
          aria-label={t.zoomIn}
          title={t.zoomIn}
        >
          <PlusIcon size={17} />
        </button>
        <button
          type="button"
          className="dock__btn"
          onClick={onZoomOut}
          aria-label={t.zoomOut}
          title={t.zoomOut}
        >
          <MinusIcon size={17} />
        </button>
      </div>

      <div className="dock__group">
        <button
          type="button"
          className={`dock__btn ${showHotspots ? "is-on" : ""}`}
          aria-pressed={showHotspots}
          onClick={onToggleHotspots}
          aria-label={t.toggleHotspots}
          title={t.toggleHotspots}
        >
          <PinIcon size={16} />
        </button>
        <button
          type="button"
          className={`dock__btn ${isFullscreen ? "is-on" : ""}`}
          aria-pressed={isFullscreen}
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? t.exitFullscreen : t.fullscreen}
          title={isFullscreen ? t.exitFullscreen : t.fullscreen}
        >
          {isFullscreen ? (
            <ExitFullscreenIcon size={16} />
          ) : (
            <FullscreenIcon size={16} />
          )}
        </button>
        <button
          type="button"
          className="dock__btn"
          onClick={onToggleImmersive}
          aria-label={t.hideUi}
          title={t.hideUi}
        >
          <EyeOffIcon size={16} />
        </button>
      </div>
    </div>
  );
}

