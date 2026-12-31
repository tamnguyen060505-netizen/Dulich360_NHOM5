/**
 * Centralized configuration and validation for external URLs and tile endpoints.
 *
 * Keeps all third-party origins in one place so the runtime app can be audited
 * or re-pointed via Vite environment variables without hunting across components.
 */

const DEFAULT_TILE_PROXY_PREFIX = "/tile";
const DEFAULT_OSM_TILE_TEMPLATE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const UPSTREAM_S3_ORIGIN = "https://s3.hcm-1.cloud.cmctelecom.vn/";

function readEnv(key: string): string | undefined {
  const meta = import.meta as unknown as {
    env?: Record<string, string | undefined>;
  };
  return meta?.env?.[key];
}

/** Base path prefix used to proxy panorama/gallery tiles. */
export function getTileProxyPrefix(): string {
  const configured = readEnv("VITE_TILE_PROXY_PREFIX")?.trim();
  if (!configured) return DEFAULT_TILE_PROXY_PREFIX;
  return configured.replace(/\/+$/, "") || DEFAULT_TILE_PROXY_PREFIX;
}

/** Builds a wrapped OpenStreetMap tile URL for `(x, y, z)`, or `null` if out of bounds. */
export function buildOsmTileUrl(x: number, y: number, z: number): string | null {
  if (!Number.isInteger(z) || z < 0 || z > 20) return null;
  const maxTile = 2 ** z;
  if (!Number.isInteger(y) || y < 0 || y >= maxTile) return null;
  const wx = ((Math.floor(x) % maxTile) + maxTile) % maxTile;
  const template = readEnv("VITE_OSM_TILE_URL")?.trim() || DEFAULT_OSM_TILE_TEMPLATE;
  return template
    .replace("{z}", String(z))
    .replace("{x}", String(wx))
    .replace("{y}", String(y));
}

/**
 * Validates an external link (hotspot target, video URL) allowing only clean
 * `http:` / `https:` URLs without embedded credentials.
 */
export function sanitizeExternalUrl(
  value: string | null | undefined,
  base?: string,
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = base ? new URL(trimmed, base) : new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Rewrites an upstream CMC Telecom S3 asset URL to the configured tile proxy
 * prefix and rejects unsafe URL schemes (`javascript:`, `data:`, `//...`).
 */
export function rewriteAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(UPSTREAM_S3_ORIGIN)) {
    return `${getTileProxyPrefix()}/${trimmed.slice(UPSTREAM_S3_ORIGIN.length)}`;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

/** Sanitizes a dynamic label/scene name for safe use in `<a download="...">`. */
export function sanitizeDownloadName(
  raw: string | null | undefined,
  fallback = "hcmc3d",
): string {
  const cleaned = (raw ?? "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}
