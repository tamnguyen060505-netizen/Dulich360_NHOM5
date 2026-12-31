/**
 * Auto-tour player with CSS-driven progress bar (zero 10Hz React re-renders)
 * and accurate single-dwell timing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { proxyAssetUrl } from "../engine/cube";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { getUiText } from "../tour/i18n";
import type { AutoTour } from "../tour/types";
import {
  CloseIcon,
  PauseIcon,
  PlayIcon,
  SkipNextIcon,
  SkipPrevIcon,
} from "./Icons";

interface AutoTourProps {
  tours: AutoTour[];
  language?: string;
  immersive?: boolean;
  onSelect: (sceneName: string) => void;
  onClose: () => void;
}

/** Time each scene stays on screen during an auto tour, in milliseconds. */
const DWELL_MS = 9000;

export function AutoTourPlayer({
  tours,
  language = "vn",
  immersive = false,
  onSelect,
  onClose,
}: AutoTourProps) {
  const t = getUiText(language);
  const [tourId, setTourId] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cycleKey, setCycleKey] = useState(0);

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const immersiveRef = useRef(immersive);
  immersiveRef.current = immersive;

  const tour = tours.find((item) => item.id === tourId) ?? null;
  const dialogRef = useDialogFocus(!tour);
  const barRef = useRef<HTMLDivElement | null>(null);

  const remainingMsRef = useRef(DWELL_MS);
  const resumedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (tour) barRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [tour]);

  const scenes = useMemo(() => {
    const raw = tour?.scenes ?? [];
    return raw.filter((s, idx) => idx === 0 || s !== raw[idx - 1]);
  }, [tour]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Let Escape exit immersive UI first before stopping an active auto tour.
      if (immersiveRef.current) return;
      if (tour) {
        setTourId(null);
        setPlaying(false);
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tour, onClose]);

  const goTo = useCallback(
    (index: number) => {
      if (scenes.length === 0) return;
      const wrapped = ((index % scenes.length) + scenes.length) % scenes.length;
      remainingMsRef.current = DWELL_MS;
      resumedAtRef.current = Date.now();
      setPosition(wrapped);
      setCycleKey((k) => k + 1);
      onSelectRef.current(scenes[wrapped]);
    },
    [scenes],
  );

  // Single timeout for the active dwell period instead of a 10Hz interval.
  useEffect(() => {
    if (!playing || !tour || scenes.length === 0) return;
    resumedAtRef.current = Date.now();
    const delay = Math.max(50, remainingMsRef.current);
    const id = window.setTimeout(() => {
      goTo(position + 1);
    }, delay);
    return () => window.clearTimeout(id);
  }, [playing, tour, position, cycleKey, scenes.length, goTo]);

  const start = (id: string) => {
    const picked = tours.find((item) => item.id === id);
    if (!picked || picked.scenes.length === 0) return;
    remainingMsRef.current = DWELL_MS;
    resumedAtRef.current = Date.now();
    setTourId(id);
    setPosition(0);
    setPlaying(true);
    setCycleKey((k) => k + 1);
    onSelectRef.current(picked.scenes[0]);
  };

  const togglePlaying = () => {
    if (playing) {
      const elapsed = Date.now() - resumedAtRef.current;
      remainingMsRef.current = Math.max(200, remainingMsRef.current - elapsed);
      setPlaying(false);
    } else {
      resumedAtRef.current = Date.now();
      setPlaying(true);
    }
  };

  if (!tour) {
    return (
      <div
        ref={dialogRef}
        className="modal modal--autotour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="autotour-modal-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className="modal__panel">
          <header className="modal__head">
            <h2 id="autotour-modal-title">{t.autotourTitle}</h2>
            <button
              type="button"
              className="modal__close"
              onClick={onClose}
              aria-label={t.autotourClose}
            >
              <CloseIcon size={16} />
            </button>
          </header>
          <div className="autotour__list">
            {tours.length === 0 && (
              <p className="gallery__empty">{t.autotourEmpty}</p>
            )}
            {tours.map((item) => {
              const thumb = proxyAssetUrl(item.thumbnail);
              const uniqueCount = item.scenes.filter(
                (s, idx) => idx === 0 || s !== item.scenes[idx - 1],
              ).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="autotour__card"
                  onClick={() => start(item.id)}
                >
                  {thumb && (
                    <img
                      src={thumb}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  <span>{item.label}</span>
                  <small>{t.autotourScenesCount(uniqueCount)}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      className="autotour__bar"
      role="region"
      aria-label={t.autotourControls}
    >
      <div className="autotour__info">
        <strong>{tour.label}</strong>
        <span>
          {position + 1} / {scenes.length}
        </span>
      </div>
      <div className="autotour__track">
        <div
          key={`${tour.id}-${position}-${cycleKey}`}
          className="autotour__progress autotour__progress--anim"
          style={{
            animationDuration: `${DWELL_MS}ms`,
            animationPlayState: playing ? "running" : "paused",
          }}
        />
      </div>
      <div className="autotour__controls">
        <button
          type="button"
          onClick={() => goTo(position - 1)}
          aria-label={t.autotourPrev}
          title={t.autotourPrev}
        >
          <SkipPrevIcon size={15} />
        </button>
        <button
          type="button"
          className="autotour__play"
          onClick={togglePlaying}
          aria-label={playing ? t.autotourPause : t.autotourResume}
          title={playing ? t.autotourPause : t.autotourResume}
        >
          {playing ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
        </button>
        <button
          type="button"
          onClick={() => goTo(position + 1)}
          aria-label={t.autotourNext}
          title={t.autotourNext}
        >
          <SkipNextIcon size={15} />
        </button>
        <button
          type="button"
          onClick={() => {
            setTourId(null);
            setPlaying(false);
            onClose();
          }}
          aria-label={t.autotourStop}
          title={t.autotourStop}
        >
          <CloseIcon size={15} />
        </button>
      </div>
    </div>
  );
}

export default AutoTourPlayer;
