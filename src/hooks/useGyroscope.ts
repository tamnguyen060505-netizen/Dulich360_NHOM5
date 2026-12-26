/**
 * Device orientation control.
 *
 * Uses a quaternion/rotation-matrix transform of `(alpha, beta, gamma)` plus
 * `screen.orientation.angle` so upright portrait viewing avoids Euler gimbal
 * lock near `beta ≈ 90°`. Surfaces permission denial cleanly on iOS.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { directionToSpherical, sphericalToDirection } from "../engine/cube";

export interface GyroHandle {
  /** True when the device reports orientation events. */
  supported: boolean;
  /** True while the gyroscope drives the camera. */
  active: boolean;
  /** True when the visitor denied motion permission. */
  permissionDenied: boolean;
  /** Turns the gyroscope on or off. */
  toggle: () => void;
}

interface GyroOptions {
  /** Called with incremental yaw and pitch deltas in degrees. */
  onRotate: (hlookatDelta: number, vlookatDelta: number) => void;
}

const DEG2RAD = Math.PI / 180;

/**
 * Converts W3C DeviceOrientation Euler angles (Z-X'-Y'' intrinsic) into a
 * world-space look direction adjusted for current screen orientation.
 */
function orientationToSpherical(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg: number,
): { yaw: number; pitch: number } {
  const a = alphaDeg * DEG2RAD;
  const b = betaDeg * DEG2RAD;
  const g = gammaDeg * DEG2RAD;
  const o = screenAngleDeg * DEG2RAD;

  const cA = Math.cos(a);
  const sA = Math.sin(a);
  const cB = Math.cos(b);
  const sB = Math.sin(b);
  const cG = Math.cos(g);
  const sG = Math.sin(g);

  // Device -Z axis (back camera direction) transformed into world ENU frame.
  // Applying Z(alpha) * X(beta) * Y(gamma) to (0, 0, -1):
  const vx = -cA * sG - sA * sB * cG;
  const vy = -sA * sG + cA * sB * cG;
  const vz = -cB * cG;

  // Map ENU (x=East, y=North, z=Up) into our viewer world (x=East, y=Up, -z=North)
  // while compensating for screen rotation around the viewing axis.
  const screenCos = Math.cos(-o);
  const screenSin = Math.sin(-o);
  const rx = vx * screenCos - vy * screenSin;
  const ry = vx * screenSin + vy * screenCos;

  const spherical = directionToSpherical(rx, vz, -ry);
  return { yaw: spherical.hlookat, pitch: spherical.vlookat };
}

export function useGyroscope({ onRotate }: GyroOptions): GyroHandle {
  const [supported] = useState(
    () =>
      typeof window !== "undefined" &&
      "DeviceOrientationEvent" in window &&
      (navigator.maxTouchPoints > 0 || "ontouchstart" in window),
  );
  const [active, setActive] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const rotateRef = useRef(onRotate);
  rotateRef.current = onRotate;

  const lastRef = useRef<{ yaw: number; pitch: number } | null>(null);

  const handleOrientation = useCallback((event: DeviceOrientationEvent) => {
    if (event.alpha === null || event.beta === null || event.gamma === null) {
      return;
    }

    const screenAngle =
      typeof screen !== "undefined" && screen.orientation
        ? screen.orientation.angle
        : 0;

    const current = orientationToSpherical(
      event.alpha,
      event.beta,
      event.gamma,
      screenAngle,
    );

    if (lastRef.current === null) {
      lastRef.current = current;
      return;
    }

    const prev = lastRef.current;
    const yawDelta = shortestAngle(current.yaw - prev.yaw);
    const pitchDelta = current.pitch - prev.pitch;
    lastRef.current = current;

    // Ignore sudden single-frame sensor spikes (> 45 deg/frame).
    if (Math.abs(yawDelta) > 45 || Math.abs(pitchDelta) > 45) return;

    rotateRef.current(yawDelta, pitchDelta);
  }, []);

  useEffect(() => {
    if (!active || !supported) return;

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
    };
  }, [active, supported, handleOrientation]);

  const toggle = useCallback(() => {
    if (!active) {
      const request = (
        window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        }
      )?.requestPermission;

      if (typeof request === "function") {
        request()
          .then((result) => {
            if (result === "granted") {
              lastRef.current = null;
              setPermissionDenied(false);
              setActive(true);
            } else {
              setPermissionDenied(true);
            }
          })
          .catch(() => {
            setPermissionDenied(true);
          });
        return;
      }

      lastRef.current = null;
      setPermissionDenied(false);
      setActive(true);
      return;
    }

    setActive(false);
    lastRef.current = null;
  }, [active]);

  return { supported, active, permissionDenied, toggle };
}

/** The shortest signed angle between two headings, in degrees. */
function shortestAngle(delta: number): number {
  let value = delta % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return value;
}

export { directionToSpherical, sphericalToDirection };
