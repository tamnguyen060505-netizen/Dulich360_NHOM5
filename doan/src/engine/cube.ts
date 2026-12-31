/**
 * Panorama geometry and tile-grid math for a krpano-compatible multires cube.
 *
 * Upstream tiles use the layout
 *   <base>/<face>/l<level>/<vv>/l<level>_<face>_<vv>_<hh>.jpg
 * where <vv>/<hh> are zero-padded to two digits and start at 1.
 *
 * krpano's multires list starts with the base level, whose single tile per
 * face is the preview image. The numbered levels therefore begin at list
 * index 1, and URL level L uses multires[L]. Verified against the upstream
 * host with scripts/probe-tiles.mjs:
 *
 *   multires 512,768,1664,3200,6400  ->  levels 1..4, grids 2, 4, 7, 13
 *   multires 512,640,1152,2304,4736  ->  levels 1..4, grids 2, 3, 5, 10
 *
 * The grid of a level is floor(edge / 512) + 1, and the host only serves
 * indices 1..grid on each axis.
 *
 * The tiles of a level partition the face exactly, they do not overlap. The
 * first grid - 1 tiles of an axis are 512 pixels wide and cover
 * 512 / edge of the face; the last tile holds the remainder, so it is
 * narrower. The host serves that cropped image, which is why a face of edge
 * 768 has tiles of 512 and 256 pixels.
 *
 * The face mapping in {@link FACE_MAP} is the single source of truth. The
 * TypeScript helpers and the GLSL fragment shader are generated from that one
 * table, so the tile the CPU selects is always the tile the GPU samples.
 */

/** Faces in the order krpano uses them: front, back, left, right, up, down. */
export const FACES = ["f", "b", "l", "r", "u", "d"] as const;
export type Face = (typeof FACES)[number];

/** Edge length of a full tile in pixels. */
export const TILE_SIZE = 512;

/** Base URL prefix that replaces the upstream origin for tile requests. */
export const TILE_PROXY_PREFIX = "/tile";

export interface CubeSource {
  /** krpano template with %s (face), %l (level) and %0v/%0h (index). */
  url: string;
  /**
   * Cube edge length per level, in pixels.
   *
   * Index 0 is the base level and is not addressable by URL; level L uses
   * multires[L].
   */
  multires: number[];
}

type Axis = "x" | "y" | "z";

interface FaceMapping {
  /** The axis the face looks along, with the sign that points outwards. */
  depth: { axis: Axis; sign: 1 | -1 };
  /** The axis that grows with u, and the sign of that growth. */
  u: { axis: Axis; sign: 1 | -1 };
  /** The axis that grows with v, and the sign of that growth. */
  v: { axis: Axis; sign: 1 | -1 };
}

/**
 * Face mappings.
 *
 * The world axes put north at -Z, so a yaw of 0 looks at the front face.
 * On every face u grows to the right of the face and v grows downwards.
 */
export const FACE_MAP: Record<Face, FaceMapping> = {
  // Looking along -Z; right is +X, down is -Y.
  f: {
    depth: { axis: "z", sign: -1 },
    u: { axis: "x", sign: 1 },
    v: { axis: "y", sign: -1 },
  },
  // Looking along +Z; right is -X, down is -Y.
  b: {
    depth: { axis: "z", sign: 1 },
    u: { axis: "x", sign: -1 },
    v: { axis: "y", sign: -1 },
  },
  // Looking along -X; right is -Z, down is -Y.
  l: {
    depth: { axis: "x", sign: -1 },
    u: { axis: "z", sign: -1 },
    v: { axis: "y", sign: -1 },
  },
  // Looking along +X; right is +Z, down is -Y.
  r: {
    depth: { axis: "x", sign: 1 },
    u: { axis: "z", sign: 1 },
    v: { axis: "y", sign: -1 },
  },
  // Looking along +Y from below; right is +X, down is -Z (front face top edge).
  u: {
    depth: { axis: "y", sign: 1 },
    u: { axis: "x", sign: 1 },
    v: { axis: "z", sign: -1 },
  },
  // Looking along -Y from above; right is +X, down is +Z (back face bottom edge).
  d: {
    depth: { axis: "y", sign: -1 },
    u: { axis: "x", sign: 1 },
    v: { axis: "z", sign: 1 },
  },
};

const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };

/** The highest level that the upstream host serves. */
export function maxLevel(cube: CubeSource): number {
  return Math.max(1, cube.multires.length - 1);
}

/**
 * Rewrites a krpano cube template into a proxied URL for one tile.
 *
 * The upstream template uses %s twice: once for the face directory and
 * once inside the file name, so every placeholder must be replaced.
 *
 * krpano numbers the tiles on each axis from 1, so v and h run from 1 to
 * the grid size. A tile at index 0 does not exist on the upstream host.
 */
export function tileUrl(
  cube: CubeSource,
  face: Face,
  level: number,
  v: number,
  h: number,
): string {
  const path = cube.url
    .replaceAll("%s", face)
    .replaceAll(/%0v/g, pad2(v))
    .replaceAll(/%0h/g, pad2(h))
    .replaceAll(/%l/g, String(level))
    .replaceAll(/%v/g, pad2(v))
    .replaceAll(/%h/g, pad2(h));

  const withoutOrigin = path.replace(/^https?:\/\/[^/]+/, "");
  return `${TILE_PROXY_PREFIX}${withoutOrigin}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Number of tiles along one axis at a level. */
export function gridSize(cube: CubeSource, level: number): number {
  const edge = cube.multires[level];
  if (!edge) return 0;
  return Math.floor(edge / TILE_SIZE) + 1;
}

/** The cube edge length at a level. */
export function levelEdge(cube: CubeSource, level: number): number {
  return cube.multires[level] ?? 0;
}

/**
 * The size in pixels of the last tile along each axis.
 *
 * The first grid - 1 tiles are full 512 pixel tiles; the last one holds the
 * remainder of the edge.
 */
export function tileRemainder(cube: CubeSource, level: number): {
  width: number;
  height: number;
} {
  const edge = levelEdge(cube, level);
  const grid = gridSize(cube, level);
  if (edge <= 0 || grid <= 0) return { width: TILE_SIZE, height: TILE_SIZE };
  const rest = edge - TILE_SIZE * (grid - 1);
  const size = rest > 0 ? rest : TILE_SIZE;
  return { width: size, height: size };
}

/**
 * The width in pixels of the tile at a zero-based index along one axis.
 *
 * The tiles partition the edge, so every tile is a full 512 pixels except
 * the last one, which holds the remainder.
 */
export function tileWidth(cube: CubeSource, level: number, index: number): number {
  const edge = levelEdge(cube, level);
  if (edge <= 0) return TILE_SIZE;
  const rest = edge - index * TILE_SIZE;
  if (rest <= 0) return 0;
  return Math.min(TILE_SIZE, rest);
}

/**
 * The fraction of a face that a full tile covers.
 */
export function tileFullSpan(cube: CubeSource, level: number): number {
  const edge = levelEdge(cube, level);
  if (edge <= 0) return 1;
  return Math.min(1, TILE_SIZE / edge);
}

/**
 * The fraction of a face that the last tile of an axis covers.
 *
 * When the edge divides evenly into full tiles the last tile is a full tile
 * as well.
 */
export function tileLastSpan(cube: CubeSource, level: number): number {
  const edge = levelEdge(cube, level);
  const grid = gridSize(cube, level);
  if (edge <= 0 || grid <= 0) return 1;
  const rest = edge - TILE_SIZE * (grid - 1);
  if (rest <= 0) return tileFullSpan(cube, level);
  return rest / edge;
}

/**
 * The zero-based tile index that owns a face coordinate.
 *
 * The tiles partition the face, so the index is simply the number of full
 * tiles that fit before the coordinate.
 *
 * This is the CPU twin of the same computation in the fragment shader; both
 * must agree or the GPU samples a different tile than the CPU requested.
 */
export function tileIndexAt(
  uv: number,
  fullSpan: number,
  grid: number,
): number {
  if (grid <= 1) return 0;
  const span = fullSpan > 0 ? fullSpan : 1;
  const index = Math.floor(uv / span);
  if (index < 0) return 0;
  if (index > grid - 1) return grid - 1;
  return index;
}

/**
 * Picks the level whose tiles best match the current viewport.
 *
 * A level is good when its cube edge is close to the on-screen size of one
 * face. The face covers 90 degrees, so the on-screen face size is
 * viewportHeight * fov / 90.
 */
export function chooseLevel(cube: CubeSource, facePixels: number): number {
  let best = 1;
  let bestDelta = Infinity;
  const top = maxLevel(cube);
  for (let level = 1; level <= top; level++) {
    const edge = cube.multires[level];
    const delta = Math.abs(Math.log(edge / Math.max(1, facePixels)));
    if (delta < bestDelta) {
      bestDelta = delta;
      best = level;
    }
  }
  return best;
}

/**
 * The face-local UV of a direction.
 *
 * u grows to the right of the face and v grows downwards, both in [0, 1].
 */
export function faceUv(
  face: Face,
  x: number,
  y: number,
  z: number,
): { u: number; v: number } {
  const map = FACE_MAP[face];
  const components = [x, y, z];
  const p =
    Math.abs(map.depth.sign * components[AXIS_INDEX[map.depth.axis]]) || 1e-6;

  const u =
    0.5 + (0.5 * map.u.sign * components[AXIS_INDEX[map.u.axis]]) / p;
  const v =
    0.5 + (0.5 * map.v.sign * components[AXIS_INDEX[map.v.axis]]) / p;

  return { u: clamp01(u), v: clamp01(v) };
}

/**
 * Maps a direction vector to a cube face and its UV coordinates.
 *
 * The world axes place north at -Z, matching a yaw of 0 looking at the front
 * face.
 */
export function directionToFace(
  x: number,
  y: number,
  z: number,
): { face: Face; u: number; v: number } {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);

  let face: Face;
  if (ax >= ay && ax >= az) face = x > 0 ? "r" : "l";
  else if (ay >= az) face = y > 0 ? "u" : "d";
  else face = z < 0 ? "f" : "b";

  const uv = faceUv(face, x, y, z);
  return { face, u: uv.u, v: uv.v };
}

/**
 * The direction of a face-local UV.
 *
 * This is the inverse of {@link faceUv} and builds the geometry of the face
 * quads, so the CPU and the GPU agree on the mapping.
 */
export function directionFromFaceUv(
  face: Face,
  u: number,
  v: number,
): { x: number; y: number; z: number } {
  const map = FACE_MAP[face];
  const components = [0, 0, 0];
  components[AXIS_INDEX[map.depth.axis]] = map.depth.sign;
  components[AXIS_INDEX[map.u.axis]] = (2 * u - 1) * map.u.sign;
  components[AXIS_INDEX[map.v.axis]] = (2 * v - 1) * map.v.sign;

  const len = Math.hypot(components[0], components[1], components[2]) || 1;
  return {
    x: components[0] / len,
    y: components[1] / len,
    z: components[2] / len,
  };
}

/**
 * The GLSL body of the face mapping.
 *
 * It is generated from {@link FACE_MAP} so the shader and the CPU cannot
 * drift apart.
 */
export function buildFaceUvGLSL(): string {
  const branches = FACES.map((face, index) => {
    const map = FACE_MAP[face];
    const depthAxis = map.depth.axis;
    const depthExpr =
      map.depth.sign === 1 ? `d.${depthAxis}` : `-d.${depthAxis}`;

    const term = (which: "u" | "v") => {
      const axis = map[which].axis;
      return map[which].sign === 1 ? `d.${axis}` : `-d.${axis}`;
    };

    return `  if (face == ${index}) {
    float p = abs(${depthExpr});
    return vec2(
      0.5 + 0.5 * (${term("u")}) / p,
      0.5 + 0.5 * (${term("v")}) / p
    );
  }`;
  }).join("\n");

  return `vec2 faceUv(int face, vec3 d) {
${branches}
  return vec2(0.0);
}`;
}

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * Projects a krpano spherical coordinate (degrees) onto the cube.
 *
 * krpano uses hlookat for yaw (0 = north, increasing clockwise) and vlookat
 * for vertical angle (+90 = nadir/down, -90 = zenith/up). The world axes
 * below place -Z as north and +Y as up.
 */
export function sphericalToDirection(
  hlookatDeg: number,
  vlookatDeg: number,
): { x: number; y: number; z: number } {
  const yaw = (hlookatDeg * Math.PI) / 180;
  const pitch = (-vlookatDeg * Math.PI) / 180;
  const cosPitch = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

/** Inverse of {@link sphericalToDirection}. */
export function directionToSpherical(
  x: number,
  y: number,
  z: number,
): { hlookat: number; vlookat: number } {
  const len = Math.hypot(x, y, z) || 1;
  const ny = y / len;
  const hlookat = (Math.atan2(x / len, -z / len) * 180) / Math.PI;
  const vlookat = (-Math.asin(Math.max(-1, Math.min(1, ny))) * 180) / Math.PI;
  return { hlookat, vlookat };
}

/**
 * Computes the horizontal and vertical half-FOV tangents for krpano's default
 * MFOV (max-dimension field of view) projection.
 */
export function mfovTangents(
  fovDeg: number,
  aspect: number,
): { tanHalfX: number; tanHalfY: number } {
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  if (aspect >= 1) {
    return { tanHalfX: tanHalf, tanHalfY: tanHalf / aspect };
  }
  return { tanHalfX: tanHalf * aspect, tanHalfY: tanHalf };
}

/**
 * Rewrites an upstream CMC Telecom S3 asset URL to use the local `/tile` proxy,
 * and rejects unsafe URL schemes (e.g. `javascript:`, `data:`).
 */
export function proxyAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://s3.hcm-1.cloud.cmctelecom.vn/")) {
    return `${TILE_PROXY_PREFIX}/${trimmed.slice("https://s3.hcm-1.cloud.cmctelecom.vn/".length)}`;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}
