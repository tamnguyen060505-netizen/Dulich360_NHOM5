/**
 * Tile cache with priority-aware loading, bounded retry backoff, and
 * tile-ready notification for demand-driven rendering.
 */
import {
  TILE_SIZE,
  type CubeSource,
  type Face,
  directionToFace,
  gridSize,
  mfovTangents,
  tileFullSpan,
  tileIndexAt,
  tileUrl,
} from "./cube";

export interface TileKey {
  face: Face;
  level: number;
  /** Row index, 1-based as on the upstream host. */
  v: number;
  /** Column index, 1-based as on the upstream host. */
  h: number;
}

export const tileKeyOf = (t: TileKey): string =>
  `${t.face}/${t.level}/${t.v}/${t.h}`;

const MAX_RETRIES = 2;
const RETRY_BASE_MS = 1500;

interface Entry {
  key: string;
  image: HTMLImageElement | null;
  state: "loading" | "ready" | "error";
  lastUsed: number;
  url: string;
  retries: number;
  nextRetryAt: number;
}

interface QueueItem {
  key: string;
  tile: TileKey;
  url: string;
  priority: number;
}

export interface TileCacheOptions {
  /** Maximum decoded tiles kept in memory. */
  maxTiles?: number;
  /** Maximum concurrent network requests. */
  maxConcurrent?: number;
  onTileReady?: (key: string) => void;
  onError?: (key: string, retryAfterMs: number | null) => void;
}

export class TileCache {
  private readonly entries = new Map<string, Entry>();
  private readonly queue: QueueItem[] = [];
  private readonly queued = new Set<string>();
  private readonly activeImages = new Set<HTMLImageElement>();
  private active = 0;
  private generation = 0;
  private readonly maxTiles: number;
  private readonly maxConcurrent: number;
  private readonly onTileReady?: (key: string) => void;
  private readonly onError?: (key: string, retryAfterMs: number | null) => void;
  private clock = 0;

  constructor(options: TileCacheOptions = {}) {
    this.maxTiles = options.maxTiles ?? 160;
    this.maxConcurrent = options.maxConcurrent ?? 8;
    this.onTileReady = options.onTileReady;
    this.onError = options.onError;
  }

  get size(): number {
    return this.entries.size;
  }

  get pending(): number {
    return this.queue.length + this.active;
  }

  /** Returns the decoded image for a tile, or `null` while it loads. */
  get(tile: TileKey): HTMLImageElement | null {
    const key = tileKeyOf(tile);
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.state === "ready") {
      entry.lastUsed = ++this.clock;
      // Refresh Map insertion order for O(1) LRU eviction.
      this.entries.delete(key);
      this.entries.set(key, entry);
      return entry.image;
    }
    return null;
  }

  /** True when the tile permanently failed after exhausting retries. */
  hasFailed(tile: TileKey): boolean {
    const entry = this.entries.get(tileKeyOf(tile));
    return entry?.state === "error" && entry.retries >= MAX_RETRIES;
  }

  /**
   * Requests a tile with bounded exponential backoff on failures so a missing
   * tile never triggers a 60fps retry storm.
   */
  request(
    cube: CubeSource,
    tile: TileKey,
    priority: number,
    url?: string,
  ): void {
    const key = tileKeyOf(tile);
    const existing = this.entries.get(key);
    if (existing) {
      existing.lastUsed = ++this.clock;
      this.entries.delete(key);
      this.entries.set(key, existing);
      if (existing.state === "ready" || existing.state === "loading") {
        if (this.queued.has(key)) this.reprioritize(key, priority);
        return;
      }
      if (
        existing.retries >= MAX_RETRIES ||
        performance.now() < existing.nextRetryAt
      ) {
        return;
      }
    }
    if (this.queued.has(key)) {
      this.reprioritize(key, priority);
      return;
    }

    const resolved =
      url ?? tileUrl(cube, tile.face, tile.level, tile.v, tile.h);

    this.entries.delete(key);
    this.entries.set(key, {
      key,
      image: null,
      state: "loading",
      lastUsed: ++this.clock,
      url: resolved,
      retries: existing ? existing.retries : 0,
      nextRetryAt: 0,
    });
    this.queue.push({ key, tile, url: resolved, priority });
    this.queued.add(key);
    this.pump();
  }

  private reprioritize(key: string, priority: number): void {
    const index = this.queue.findIndex((item) => item.key === key);
    if (index < 0) return;
    if (priority >= this.queue[index].priority) return;
    this.queue[index].priority = priority;
    this.pump();
  }

  private pump(): void {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      let bestIndex = 0;
      for (let i = 1; i < this.queue.length; i++) {
        if (this.queue[i].priority < this.queue[bestIndex].priority) {
          bestIndex = i;
        }
      }
      const [next] = this.queue.splice(bestIndex, 1);
      this.queued.delete(next.key);
      this.start(next);
    }
  }

  private start(item: QueueItem): void {
    this.active++;
    const generation = this.generation;
    const key = tileKeyOf(item.tile);
    const image = new Image();
    this.activeImages.add(image);
    image.decoding = "async";
    // The proxy adds the upstream Referer; the browser must not add its own.
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      this.activeImages.delete(image);
      if (generation !== this.generation) return;
      const entry = this.entries.get(key);
      if (entry) {
        entry.state = "ready";
        entry.image = image;
        entry.retries = 0;
      }
      this.active--;
      this.evict();
      this.onTileReady?.(key);
      this.pump();
    };
    image.onerror = () => {
      this.activeImages.delete(image);
      if (generation !== this.generation) return;
      const entry = this.entries.get(key);
      let retryAfterMs: number | null = null;
      if (entry) {
        entry.state = "error";
        entry.retries += 1;
        if (entry.retries < MAX_RETRIES) {
          retryAfterMs = RETRY_BASE_MS * 2 ** (entry.retries - 1);
          entry.nextRetryAt = performance.now() + retryAfterMs;
        } else {
          entry.nextRetryAt = Infinity;
        }
      }
      this.active--;
      this.onError?.(key, retryAfterMs);
      this.pump();
    };
    image.src = item.url;
  }

  /** Drops the least recently used tiles beyond the memory budget in O(1) amortized time. */
  private evict(): void {
    if (this.entries.size <= this.maxTiles) return;
    let excess = this.entries.size - this.maxTiles;
    for (const [key, entry] of this.entries) {
      if (excess <= 0) break;
      if (entry.state === "ready" || entry.state === "error") {
        this.entries.delete(key);
        excess--;
      }
    }
  }

  /** Drops every tile. */
  clear(): void {
    this.generation++;
    for (const image of this.activeImages) {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
    }
    this.activeImages.clear();
    this.active = 0;
    this.entries.clear();
    this.queue.length = 0;
    this.queued.clear();
  }
}

/**
 * Computes the tiles visible for a view and returns them ordered by priority.
 */
export function visibleTiles(
  cube: CubeSource,
  level: number,
  view: { hlookat: number; vlookat: number; fov: number },
  aspect: number,
  limit = 160,
): { tile: TileKey; priority: number }[] {
  const grid = gridSize(cube, level);
  if (grid <= 0) return [];

  const span = tileFullSpan(cube, level);

  const out: { tile: TileKey; priority: number }[] = [];
  const { tanHalfX, tanHalfY } = mfovTangents(view.fov, aspect);

  const yaw = (view.hlookat * Math.PI) / 180;
  const pitch = (-view.vlookat * Math.PI) / 180;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);

  const fx = sinYaw * cosPitch;
  const fy = sinPitch;
  const fz = -cosYaw * cosPitch;
  const rx = cosYaw;
  const rz = sinYaw;
  const ux = -sinYaw * sinPitch;
  const uy = cosPitch;
  const uz = cosYaw * sinPitch;

  const faceIndexOf: Record<Face, number> = { f: 0, b: 1, l: 2, r: 3, u: 4, d: 5 };
  const marked = new Set<number>();
  // Scale sampling density with grid resolution to cut redundant raycasts.
  const samples = grid <= 4 ? 10 : 14;
  const samplesX = samples * 2;

  for (let sy = 0; sy <= samples; sy++) {
    const b = (sy / samples) * 2 - 1;
    const offY = b * tanHalfY;
    const byX = fx + ux * offY;
    const byY = fy + uy * offY;
    const byZ = fz + uz * offY;

    for (let sx = 0; sx <= samplesX; sx++) {
      const a = (sx / samplesX) * 2 - 1;
      const offX = a * tanHalfX;
      const dx = byX + rx * offX;
      const dy = byY;
      const dz = byZ + rz * offX;
      const len = Math.hypot(dx, dy, dz) || 1;
      const { face, u, v } = directionToFace(dx / len, dy / len, dz / len);

      const ix = tileIndexAt(u, span, grid);
      const iy = tileIndexAt(v, span, grid);
      const packed = (faceIndexOf[face] << 16) | ((iy + 1) << 8) | (ix + 1);
      if (marked.has(packed)) continue;
      marked.add(packed);
      // Prioritize tiles near the screen center (`a, b ≈ 0`).
      out.push({
        tile: { face, level, v: iy + 1, h: ix + 1 },
        priority: Math.hypot(a, b),
      });
    }
  }

  const baseCount = out.length;
  for (let i = 0; i < baseCount; i++) {
    const item = out[i];
    const fIdx = faceIndexOf[item.tile.face];
    for (let dv = -1; dv <= 1; dv++) {
      for (let dh = -1; dh <= 1; dh++) {
        if (dv === 0 && dh === 0) continue;
        const v = item.tile.v + dv;
        const h = item.tile.h + dh;
        if (v < 1 || h < 1 || v > grid || h > grid) continue;
        const packed = (fIdx << 16) | (v << 8) | h;
        if (marked.has(packed)) continue;
        marked.add(packed);
        out.push({
          tile: { face: item.tile.face, level, v, h },
          priority: item.priority + 0.75,
        });
      }
    }
  }

  out.sort((a, b) => a.priority - b.priority);
  return out.slice(0, limit);
}

export { TILE_SIZE };
