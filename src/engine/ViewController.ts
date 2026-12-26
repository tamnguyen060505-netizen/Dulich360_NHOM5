/**
 * Pointer, multi-touch pinch, wheel, keyboard, and smooth camera animation
 * controller for the panorama view.
 */
import type { ViewState } from "./PanoramaRenderer";

export interface ControllerOptions {
  element: HTMLElement;
  onChange: (view: ViewState) => void;
  onInteract?: () => void;
}

interface Point {
  x: number;
  y: number;
}

export class ViewController {
  private readonly element: HTMLElement;
  private readonly onChange: (view: ViewState) => void;
  private readonly onInteract?: () => void;

  private hlookat = 0;
  private vlookat = 0;
  private fov = 100;
  private fovmin = 60;
  private fovmax = 135;
  private hlookatmin = -180;
  private hlookatmax = 180;
  private vlookatmin = -89;
  private vlookatmax = 89;

  private readonly pointers = new Map<number, Point>();
  private lastX = 0;
  private lastY = 0;
  private lastPinchDist = 0;
  private velocityX = 0;
  private velocityY = 0;
  private lastMoveTime = 0;
  private animFrame = 0;
  private disposed = false;

  constructor(options: ControllerOptions) {
    this.element = options.element;
    this.onChange = options.onChange;
    this.onInteract = options.onInteract;

    this.element.addEventListener("pointerdown", this.onPointerDown);
    this.element.addEventListener("pointermove", this.onPointerMove);
    this.element.addEventListener("pointerup", this.onPointerUp);
    this.element.addEventListener("pointercancel", this.onPointerUp);
    this.element.addEventListener("wheel", this.onWheel, { passive: false });
    this.element.addEventListener("keydown", this.onKeyDown);
    this.element.addEventListener("dblclick", this.onDoubleClick);
  }

  get view(): ViewState {
    return { hlookat: this.hlookat, vlookat: this.vlookat, fov: this.fov };
  }

  /** Sets the view directly without animating. */
  setView(view: Partial<ViewState>): void {
    this.stopAnimation();
    if (view.hlookat !== undefined) this.hlookat = this.clampH(view.hlookat);
    if (view.vlookat !== undefined) this.vlookat = this.clampV(view.vlookat);
    if (view.fov !== undefined) {
      this.fov = Math.min(this.fovmax, Math.max(this.fovmin, view.fov));
    }
    this.emit();
  }

  /** Smoothly animates the camera toward a target view (respecting reduced motion). */
  animateTo(target: Partial<ViewState>, durationMs = 340): void {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || durationMs <= 0) {
      this.setView(target);
      return;
    }

    this.stopAnimation();
    const startH = this.hlookat;
    const startV = this.vlookat;
    const startFov = this.fov;

    const lockedH = this.hlookatmax - this.hlookatmin < 360;
    const endH =
      target.hlookat !== undefined
        ? lockedH
          ? this.clampH(target.hlookat)
          : startH + shortestAngle(target.hlookat - startH)
        : startH;
    const endV =
      target.vlookat !== undefined ? this.clampV(target.vlookat) : startV;
    const endFov =
      target.fov !== undefined
        ? Math.min(this.fovmax, Math.max(this.fovmin, target.fov))
        : startFov;

    const startedAt = performance.now();
    const step = (now: number) => {
      if (this.disposed) return;
      const t = Math.min(1, (now - startedAt) / durationMs);
      // Cubic ease-out
      const ease = 1 - (1 - t) ** 3;
      this.hlookat = this.clampH(startH + (endH - startH) * ease);
      this.vlookat = this.clampV(startV + (endV - startV) * ease);
      this.fov = startFov + (endFov - startFov) * ease;
      this.emit();
      if (t < 1) {
        this.animFrame = requestAnimationFrame(step);
      } else {
        this.animFrame = 0;
      }
    };
    this.animFrame = requestAnimationFrame(step);
  }

  /** Smoothly adjusts FOV by a delta (negative zooms in, positive zooms out). */
  zoomBy(deltaFov: number): void {
    const targetFov = Math.min(
      this.fovmax,
      Math.max(this.fovmin, this.fov + deltaFov),
    );
    this.animateTo({ fov: targetFov }, 200);
  }

  /** Sets the field-of-view and angle bounds, optionally applying a view atomically. */
  setLimits(
    fovmin: number,
    fovmax: number,
    lock?: {
      hlookatmin?: number;
      hlookatmax?: number;
      vlookatmin?: number;
      vlookatmax?: number;
    } | null,
    initialView?: Partial<ViewState>,
  ): void {
    this.stopAnimation();
    this.fovmin = Math.min(fovmin, fovmax);
    this.fovmax = Math.max(fovmin, fovmax);
    this.hlookatmin = lock?.hlookatmin ?? -180;
    this.hlookatmax = lock?.hlookatmax ?? 180;
    this.vlookatmin = Math.max(-89, lock?.vlookatmin ?? -89);
    this.vlookatmax = Math.min(89, lock?.vlookatmax ?? 89);

    if (initialView) {
      if (initialView.hlookat !== undefined) this.hlookat = initialView.hlookat;
      if (initialView.vlookat !== undefined) this.vlookat = initialView.vlookat;
      if (initialView.fov !== undefined) this.fov = initialView.fov;
    }

    this.fov = Math.min(this.fovmax, Math.max(this.fovmin, this.fov));
    this.hlookat = this.clampH(this.hlookat);
    this.vlookat = this.clampV(this.vlookat);
    this.emit();
  }

  private clampH(h: number): number {
    if (this.hlookatmax - this.hlookatmin < 360) {
      return Math.max(this.hlookatmin, Math.min(this.hlookatmax, h));
    }
    return ((h + 180) % 360 + 360) % 360 - 180;
  }

  private clampV(v: number): number {
    return Math.max(this.vlookatmin, Math.min(this.vlookatmax, v));
  }

  private emit(): void {
    this.onChange(this.view);
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.stopAnimation();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.element.setPointerCapture(event.pointerId);

    if (this.pointers.size === 1) {
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.velocityX = 0;
      this.velocityY = 0;
      this.lastMoveTime = performance.now();
      this.element.style.cursor = "grabbing";
    } else if (this.pointers.size === 2) {
      this.velocityX = 0;
      this.velocityY = 0;
      this.lastPinchDist = this.currentPinchDistance();
    }
    this.onInteract?.();
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size >= 2) {
      const dist = this.currentPinchDistance();
      if (this.lastPinchDist > 0 && dist > 0) {
        const scale = this.lastPinchDist / dist;
        this.fov = Math.min(
          this.fovmax,
          Math.max(this.fovmin, this.fov * scale),
        );
        this.emit();
      }
      this.lastPinchDist = dist;
      return;
    }

    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;

    const width = this.element.clientWidth || 1;
    const height = this.element.clientHeight || 1;
    const maxDim = Math.max(width, height);
    const degPerPixel = this.fov / maxDim;

    const dH = -dx * degPerPixel;
    const dV = -dy * degPerPixel;
    this.hlookat = this.clampH(this.hlookat + dH);
    this.vlookat = this.clampV(this.vlookat + dV);

    const now = performance.now();
    const dt = Math.max(8, now - this.lastMoveTime);
    this.lastMoveTime = now;
    // Normalize velocity to degrees per 16.67ms frame.
    const factor = 16.67 / dt;
    this.velocityX = this.velocityX * 0.35 + dH * factor * 0.65;
    this.velocityY = this.velocityY * 0.35 + dV * factor * 0.65;

    this.emit();
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.delete(event.pointerId);
    if (this.element.hasPointerCapture(event.pointerId)) {
      this.element.releasePointerCapture(event.pointerId);
    }

    if (this.pointers.size === 1) {
      // Transition cleanly from pinch back to 1-finger drag without jumping.
      const remaining = this.pointers.values().next().value;
      if (remaining) {
        this.lastX = remaining.x;
        this.lastY = remaining.y;
      }
      this.lastPinchDist = 0;
      this.velocityX = 0;
      this.velocityY = 0;
      return;
    }

    if (this.pointers.size === 0) {
      this.element.style.cursor = "grab";
      this.lastPinchDist = 0;
      if (performance.now() - this.lastMoveTime < 120) {
        this.startInertia();
      }
    }
  };

  private currentPinchDistance(): number {
    const iter = this.pointers.values();
    const a = iter.next().value;
    const b = iter.next().value;
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.stopAnimation();
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    this.fov = Math.min(
      this.fovmax,
      Math.max(this.fovmin, this.fov + delta * 0.05),
    );
    this.onInteract?.();
    this.emit();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    const step = this.fov / 8;
    switch (event.key) {
      case "ArrowLeft":
        this.hlookat = this.clampH(this.hlookat - step);
        break;
      case "ArrowRight":
        this.hlookat = this.clampH(this.hlookat + step);
        break;
      case "ArrowUp":
        this.vlookat = this.clampV(this.vlookat - step * 0.6);
        break;
      case "ArrowDown":
        this.vlookat = this.clampV(this.vlookat + step * 0.6);
        break;
      case "+":
      case "=":
        this.zoomBy(-12);
        event.preventDefault();
        return;
      case "-":
      case "_":
        this.zoomBy(12);
        event.preventDefault();
        return;
      default:
        return;
    }
    this.stopAnimation();
    event.preventDefault();
    this.emit();
  };

  private onDoubleClick = (): void => {
    const mid = (this.fovmin + this.fovmax) / 2;
    if (this.fov > this.fovmin + 12) {
      this.zoomBy(-20);
    } else {
      this.animateTo({ fov: Math.min(this.fovmax, mid + 10) }, 260);
    }
  };

  /** Frame-rate-independent glide after pointer release. */
  private startInertia(): void {
    if (Math.abs(this.velocityX) < 0.02 && Math.abs(this.velocityY) < 0.02) {
      return;
    }
    let lastTime = performance.now();
    const step = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(48, Math.max(4, now - lastTime));
      lastTime = now;
      const scale = dt / 16.67;

      this.hlookat = this.clampH(this.hlookat + this.velocityX * scale);
      this.vlookat = this.clampV(this.vlookat + this.velocityY * scale);
      const decay = Math.pow(0.92, scale);
      this.velocityX *= decay;
      this.velocityY *= decay;
      this.emit();

      if (Math.abs(this.velocityX) > 0.02 || Math.abs(this.velocityY) > 0.02) {
        this.animFrame = requestAnimationFrame(step);
      } else {
        this.animFrame = 0;
      }
    };
    this.animFrame = requestAnimationFrame(step);
  }

  private stopAnimation(): void {
    if (this.animFrame) {
      cancelAnimationFrame(this.animFrame);
      this.animFrame = 0;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopAnimation();
    this.pointers.clear();
    this.element.removeEventListener("pointerdown", this.onPointerDown);
    this.element.removeEventListener("pointermove", this.onPointerMove);
    this.element.removeEventListener("pointerup", this.onPointerUp);
    this.element.removeEventListener("pointercancel", this.onPointerUp);
    this.element.removeEventListener("wheel", this.onWheel);
    this.element.removeEventListener("keydown", this.onKeyDown);
    this.element.removeEventListener("dblclick", this.onDoubleClick);
  }
}

function shortestAngle(delta: number): number {
  let value = delta % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return value;
}
