/**
 * Deep-link handling.
 *
 * The upstream viewer accepts `?startscene=<name>&startactions=lookat(h,v,fov,...)`.
 * This module parses that form, and builds it back when the view changes, so
 * a shared link reproduces the exact camera position.
 */

/** Parsed `lookat(hlookat, vlookat, fov)` action. */
export interface LookAt {
  hlookat: number;
  vlookat: number;
  fov: number;
}

export interface DeepLink {
  scene?: string;
  lookAt?: LookAt;
}

/**
 * Matches a `lookat(...)` action.
 *
 * The upstream viewer writes the camera as `lookat(h, v, fov, tween, dist)`,
 * so the trailing arguments have to be tolerated even though only the first
 * three are used.
 */
const LOOKAT_PATTERN =
  /lookat\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*,\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(?:,[^)]*)?\)/i;

/** Reads the deep link from a query string. */
export function parseDeepLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const rawScene = params.get("startscene");
  const scene =
    rawScene && rawScene.length <= 256 ? rawScene : undefined;
  const actions = params.get("startactions");
  if (!actions || actions.length > 256) return { scene };

  const match = LOOKAT_PATTERN.exec(actions);
  if (!match) return { scene };
  const [hlookat, vlookat, fov] = match.slice(1).map(Number);
  if (
    ![hlookat, vlookat, fov].every(Number.isFinite) ||
    fov <= 0 ||
    fov >= 180
  ) {
    return { scene };
  }
  return {
    scene,
    lookAt: {
      hlookat,
      vlookat: Math.max(-90, Math.min(90, vlookat)),
      fov,
    },
  };
}

/**
 * Reads the deep link of the current page once.
 *
 * The application rewrites the query string to follow the camera, so the
 * original link has to be captured before the first rewrite. Otherwise the
 * initial `lookat` would be replaced by the scene's own view before it is
 * ever applied.
 */
export function captureInitialDeepLink(): DeepLink {
  if (typeof window === "undefined") return {};
  return parseDeepLink(window.location.search);
}

/** Builds a query string for a scene and camera position. */
export function buildDeepLink(
  scene: string | undefined,
  lookAt: LookAt | undefined,
): string {
  const params = new URLSearchParams();
  if (scene) params.set("startscene", scene);
  if (lookAt) {
    params.set(
      "startactions",
      `lookat(${round(lookAt.hlookat)},${round(lookAt.vlookat)},${round(lookAt.fov)},0,0);`,
    );
  }
  return params.toString();
}

const round = (value: number) => Math.round(value * 100) / 100;
