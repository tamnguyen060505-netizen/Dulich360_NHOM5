/**
 * GLSL sources for the cube-panorama renderer.
 *
 * The active level uses a bounded LRU TEXTURE_2D_ARRAY atlas paired with an
 * R16UI indirection table (`uTileMap`) so high-resolution levels never exceed
 * `MAX_ARRAY_TEXTURE_LAYERS` or allocate gigabytes of VRAM.
 */
import { buildFaceUvGLSL } from "./cube";

export const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec3 aDirection;

uniform mat4 uViewProjection;
uniform mat3 uCameraBasis;

out vec3 vDirection;

void main() {
  vDirection = aDirection;
  vec3 camera = uCameraBasis * aDirection;
  gl_Position = uViewProjection * vec4(camera, 1.0);
}
`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp sampler2DArray;
precision highp usampler2D;

in vec3 vDirection;

uniform sampler2DArray uTiles;
uniform usampler2D uTileMap;
uniform sampler2DArray uBaseTiles;
// x: grid size, y: full-tile span, z: face index, w: last-tile span
uniform vec4 uFaceInfo;
// x: base grid size, y: base full-tile span, z: base edge, w: base last-tile span
uniform vec4 uBaseInfo;
// x: cube edge in pixels, y: full tile size in pixels
uniform vec2 uLevelInfo;
uniform int uHasTiles;
uniform int uHasBaseTiles;

out vec4 outColor;

// Face-local UV from a world direction. Generated from the shared face
// mapping table so the shader and the CPU cannot drift apart.
${buildFaceUvGLSL()}

vec2 computeTileUv(
  vec2 uv,
  float grid,
  float span,
  float lastSpan,
  float edge,
  float tileSize,
  out float indexX,
  out float indexY
) {
  indexX = clamp(floor(uv.x / span), 0.0, grid - 1.0);
  indexY = clamp(floor(uv.y / span), 0.0, grid - 1.0);

  float spanX = indexX >= grid - 1.0 ? lastSpan : span;
  float spanY = indexY >= grid - 1.0 ? lastSpan : span;

  vec2 local = vec2(
    (uv.x - indexX * span) / spanX,
    (uv.y - indexY * span) / spanY
  );

  float rawLast = edge - tileSize * (grid - 1.0);
  float lastPixels = rawLast <= 0.0 ? tileSize : rawLast;
  float pixelsX = indexX >= grid - 1.0 ? lastPixels : tileSize;
  float pixelsY = indexY >= grid - 1.0 ? lastPixels : tileSize;
  vec2 filled = vec2(pixelsX, pixelsY) / tileSize;

  // Inset by half a texel to avoid sampling the uninitialized border of cropped tiles.
  vec2 halfTexel = vec2(0.5) / tileSize;
  return clamp(
    local * filled,
    halfTexel,
    max(halfTexel, filled - halfTexel)
  );
}

void main() {
  if (uHasTiles == 0 && uHasBaseTiles == 0) {
    outColor = vec4(0.03, 0.05, 0.09, 1.0);
    return;
  }

  float grid = uFaceInfo.x;
  float span = uFaceInfo.y;
  float lastSpan = uFaceInfo.w;
  int face = int(uFaceInfo.z);
  float edge = uLevelInfo.x;
  float tileSize = uLevelInfo.y;

  vec3 d = normalize(vDirection);
  vec2 uv = clamp(faceUv(face, d), vec2(0.0), vec2(1.0));

  vec4 color = vec4(0.0);

  if (uHasTiles == 1) {
    float ix;
    float iy;
    vec2 uvInTile = computeTileUv(
      uv,
      grid,
      span,
      lastSpan,
      edge,
      tileSize,
      ix,
      iy
    );
    int gridInt = int(grid);
    uint slotPlusOne = texelFetch(
      uTileMap,
      ivec2(int(ix), face * gridInt + int(iy)),
      0
    ).r;
    if (slotPlusOne > 0u) {
      color = texture(uTiles, vec3(uvInTile, float(slotPlusOne - 1u)));
    }
  }

  if (color.a < 0.5 && uHasBaseTiles == 1) {
    float bix;
    float biy;
    vec2 baseUv = computeTileUv(
      uv,
      uBaseInfo.x,
      uBaseInfo.y,
      uBaseInfo.w,
      uBaseInfo.z,
      tileSize,
      bix,
      biy
    );
    float slice = float(face) * uBaseInfo.x * uBaseInfo.x + biy * uBaseInfo.x + bix;
    color = texture(uBaseTiles, vec3(baseUv, slice));
  }

  if (color.a < 0.5) {
    outColor = vec4(0.03, 0.05, 0.09, 1.0);
    return;
  }

  outColor = vec4(color.rgb, 1.0);
}
`;
