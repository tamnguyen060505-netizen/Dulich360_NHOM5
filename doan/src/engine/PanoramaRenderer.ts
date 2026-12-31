/**
 * WebGL2 cube-panorama renderer with bounded LRU tile atlas.
 *
 * Uses a fixed-capacity TEXTURE_2D_ARRAY (<= 128 layers, respecting
 * `MAX_ARRAY_TEXTURE_LAYERS`) paired with an `R16UI` indirection table so
 * high-resolution panoramas stay within ~134 MB VRAM instead of allocating
 * over 1 GB for all 1,014 slices at level 4.
 */
import {
  TILE_SIZE,
  type CubeSource,
  type Face,
  chooseLevel,
  directionFromFaceUv,
  directionToFace,
  gridSize,
  levelEdge,
  mfovTangents,
  tileFullSpan,
  tileLastSpan,
  tileWidth,
} from "./cube";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./shaders";
import { TileCache, tileKeyOf, visibleTiles, type TileKey } from "./TileCache";

/** Faces in krpano order: front, back, left, right, up, down. */
const FACES: readonly Face[] = ["f", "b", "l", "r", "u", "d"];

/** Precomputed unit corner directions for each cube face (used for back-hemisphere culling). */
const FACE_CORNERS: Record<Face, readonly { x: number; y: number; z: number }[]> = {
  f: [
    directionFromFaceUv("f", 0, 0),
    directionFromFaceUv("f", 1, 0),
    directionFromFaceUv("f", 0, 1),
    directionFromFaceUv("f", 1, 1),
  ],
  b: [
    directionFromFaceUv("b", 0, 0),
    directionFromFaceUv("b", 1, 0),
    directionFromFaceUv("b", 0, 1),
    directionFromFaceUv("b", 1, 1),
  ],
  l: [
    directionFromFaceUv("l", 0, 0),
    directionFromFaceUv("l", 1, 0),
    directionFromFaceUv("l", 0, 1),
    directionFromFaceUv("l", 1, 1),
  ],
  r: [
    directionFromFaceUv("r", 0, 0),
    directionFromFaceUv("r", 1, 0),
    directionFromFaceUv("r", 0, 1),
    directionFromFaceUv("r", 1, 1),
  ],
  u: [
    directionFromFaceUv("u", 0, 0),
    directionFromFaceUv("u", 1, 0),
    directionFromFaceUv("u", 0, 1),
    directionFromFaceUv("u", 1, 1),
  ],
  d: [
    directionFromFaceUv("d", 0, 0),
    directionFromFaceUv("d", 1, 0),
    directionFromFaceUv("d", 0, 1),
    directionFromFaceUv("d", 1, 1),
  ],
};

export interface ViewState {
  hlookat: number;
  vlookat: number;
  fov: number;
}

export interface RendererStats {
  level: number;
  tilesLoaded: number;
  tilesPending: number;
  drawCalls: number;
  frameMs: number;
}

interface FaceGeometry {
  directions: Float32Array;
  indices: Uint16Array;
  indexCount: number;
}

function buildFace(face: Face, segments: number): FaceGeometry {
  const directions: number[] = [];
  const indices: number[] = [];

  for (let row = 0; row <= segments; row++) {
    for (let col = 0; col <= segments; col++) {
      const u = col / segments;
      const v = row / segments;
      const dir = directionFromFaceUv(face, u, v);
      directions.push(dir.x, dir.y, dir.z);
    }
  }

  const stride = segments + 1;
  for (let row = 0; row < segments; row++) {
    for (let col = 0; col < segments; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return {
    directions: new Float32Array(directions),
    indices: new Uint16Array(indices),
    indexCount: indices.length,
  };
}

export interface PanoramaRendererOptions {
  canvas: HTMLCanvasElement;
  onTileReady?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class PanoramaRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private attributes = { direction: -1 };
  private readonly vaos = new Map<Face, WebGLVertexArrayObject>();
  private readonly vertexBuffers = new Map<Face, WebGLBuffer>();
  private readonly indexBuffers = new Map<Face, WebGLBuffer>();
  private readonly indexCounts = new Map<Face, number>();
  private uniforms!: {
    viewProjection: WebGLUniformLocation | null;
    cameraBasis: WebGLUniformLocation | null;
    tiles: WebGLUniformLocation | null;
    tileMap: WebGLUniformLocation | null;
    baseTiles: WebGLUniformLocation | null;
    faceInfo: WebGLUniformLocation | null;
    baseInfo: WebGLUniformLocation | null;
    levelInfo: WebGLUniformLocation | null;
    hasTiles: WebGLUniformLocation | null;
    hasBaseTiles: WebGLUniformLocation | null;
  };
  private readonly cache: TileCache;
  private readonly maxAtlasSlots: number;
  private textureArray!: WebGLTexture;
  private tileMapTexture!: WebGLTexture;
  private baseTextureArray!: WebGLTexture;

  private cube: CubeSource | null = null;
  private level = -1;
  private tileGrid = 1;
  private baseGrid = 1;
  private baseAllocated = false;
  private tileMapAllocatedGrid = 0;
  private retryTimer: number | null = null;
  private readonly onTileReadyCb?: () => void;

  // LRU atlas slot tracking for the active high-res level.
  private slotKeys: (string | null)[] = [];
  private slotCoords: ({ faceIndex: number; v: number; h: number } | null)[] =
    [];
  private slotLastUsed: Uint32Array = new Uint32Array(0);
  private keyToSlot = new Map<string, number>();
  private tileMapData = new Uint16Array(0);
  private tileMapDirty = false;
  private frameCounter = 0;

  private readonly uploadedBaseSlices = new Set<number>();
  private readonly viewProjectionMat = new Float32Array(16);
  private readonly cameraBasisMat = new Float32Array(9);
  private cachedVisibleKey = {
    level: -1,
    hlookat: NaN,
    vlookat: NaN,
    fov: NaN,
    aspect: NaN,
  };
  private cachedVisibleTiles: { tile: TileKey; priority: number }[] = [];
  private contextLost = false;
  private disposed = false;
  private readonly onContextLostCb?: () => void;
  private readonly onContextRestoredCb?: () => void;

  private stats: RendererStats = {
    level: 0,
    tilesLoaded: 0,
    tilesPending: 0,
    drawCalls: 0,
    frameMs: 0,
  };

  constructor(options: PanoramaRendererOptions) {
    this.canvas = options.canvas;
    this.onTileReadyCb = options.onTileReady;
    this.onContextLostCb = options.onContextLost;
    this.onContextRestoredCb = options.onContextRestored;

    const gl = this.canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error("WebGL2 is required");
    this.gl = gl;

    const maxLayers = Number(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) || 256;
    this.maxAtlasSlots = Math.max(24, Math.min(128, maxLayers));

    this.initGpuResources();

    this.cache = new TileCache({
      maxTiles: Math.max(160, this.maxAtlasSlots + 48),
      maxConcurrent: 8,
      onTileReady: options.onTileReady,
      onError: (_key, retryAfterMs) => {
        // Trigger a frame/stats update so tilesPending does not stick above 0,
        // and schedule a wakeup for retryable failures under demand-driven rendering.
        this.onTileReadyCb?.();
        if (retryAfterMs !== null && this.retryTimer === null && !this.disposed) {
          this.retryTimer = window.setTimeout(() => {
            this.retryTimer = null;
            if (!this.disposed) this.onTileReadyCb?.();
          }, retryAfterMs + 40);
        }
      },
    });

    this.canvas.addEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.addEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );
  }

  private initGpuResources(): void {
    const gl = this.gl;
    this.program = this.createProgram(VERTEX_SHADER, FRAGMENT_SHADER);
    this.attributes = {
      direction: gl.getAttribLocation(this.program, "aDirection"),
    };
    this.uniforms = {
      viewProjection: gl.getUniformLocation(this.program, "uViewProjection"),
      cameraBasis: gl.getUniformLocation(this.program, "uCameraBasis"),
      tiles: gl.getUniformLocation(this.program, "uTiles"),
      tileMap: gl.getUniformLocation(this.program, "uTileMap"),
      baseTiles: gl.getUniformLocation(this.program, "uBaseTiles"),
      faceInfo: gl.getUniformLocation(this.program, "uFaceInfo"),
      baseInfo: gl.getUniformLocation(this.program, "uBaseInfo"),
      levelInfo: gl.getUniformLocation(this.program, "uLevelInfo"),
      hasTiles: gl.getUniformLocation(this.program, "uHasTiles"),
      hasBaseTiles: gl.getUniformLocation(this.program, "uHasBaseTiles"),
    };

    this.vaos.clear();
    this.vertexBuffers.clear();
    this.indexBuffers.clear();
    this.indexCounts.clear();

    for (const face of FACES) {
      const geometry = buildFace(face, 32);
      const vao = gl.createVertexArray()!;
      const vertex = gl.createBuffer()!;
      const index = gl.createBuffer()!;

      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.directions, gl.STATIC_DRAW);
      if (this.attributes.direction >= 0) {
        gl.enableVertexAttribArray(this.attributes.direction);
        gl.vertexAttribPointer(
          this.attributes.direction,
          3,
          gl.FLOAT,
          false,
          0,
          0,
        );
      }

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);

      gl.bindVertexArray(null);
      this.vaos.set(face, vao);
      this.vertexBuffers.set(face, vertex);
      this.indexBuffers.set(face, index);
      this.indexCounts.set(face, geometry.indexCount);
    }

    this.textureArray = gl.createTexture()!;
    this.tileMapTexture = gl.createTexture()!;
    this.baseTextureArray = gl.createTexture()!;
    this.allocateAtlas();
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.onContextLostCb?.();
  };

  private handleContextRestored = (): void => {
    this.level = -1;
    this.baseAllocated = false;
    this.tileMapAllocatedGrid = 0;
    this.uploadedBaseSlices.clear();
    try {
      this.initGpuResources();
      this.contextLost = false;
      this.onContextRestoredCb?.();
    } catch (error) {
      console.error("Failed to restore WebGL2 resources", error);
      this.contextLost = true;
    }
  };

  private createProgram(
    vertexSource: string,
    fragmentSource: string,
  ): WebGLProgram {
    const gl = this.gl;
    const compile = (type: number, source: string): WebGLShader => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`Shader compile failed: ${log}`);
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, vertexSource);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link failed: ${log}`);
    }
    return program;
  }

  /** Points the renderer at a new panorama. */
  setCube(cube: CubeSource): void {
    this.cube = cube;
    this.level = -1;
    this.baseAllocated = false;
    this.uploadedBaseSlices.clear();
    this.cachedVisibleKey.level = -1;
    this.cachedVisibleTiles = [];
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.resetAtlasMapping(1);
    this.cache.clear();
  }

  getStats(): RendererStats {
    return {
      ...this.stats,
      tilesLoaded: this.cache.size,
      tilesPending: this.cache.pending,
    };
  }

  /** Renders one frame on demand. */
  render(view: ViewState, aspect: number): void {
    if (this.disposed || this.contextLost) return;
    const started = performance.now();

    const gl = this.gl;
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (
      this.canvas.width !== pixelWidth ||
      this.canvas.height !== pixelHeight
    ) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    gl.viewport(0, 0, pixelWidth, pixelHeight);

    if (!this.cube || this.cube.multires.length < 2) {
      gl.clearColor(0.02, 0.03, 0.06, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.stats = {
        level: 0,
        tilesLoaded: 0,
        tilesPending: 0,
        drawCalls: 0,
        frameMs: performance.now() - started,
      };
      return;
    }

    const maxDim = Math.max(pixelWidth, pixelHeight);
    const facePixels = (90 / Math.max(10, view.fov)) * maxDim;
    const wanted = chooseLevel(this.cube, facePixels);
    const level = Math.min(wanted, this.cube.multires.length - 1);
    if (level < 1) {
      gl.clearColor(0.02, 0.03, 0.06, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    if (!this.baseAllocated) {
      this.baseGrid = gridSize(this.cube, 1);
      this.allocateBaseTextureArray();
      this.baseAllocated = true;
    }

    if (level !== this.level) {
      this.level = level;
      this.tileGrid = gridSize(this.cube, level);
      this.resetAtlasMapping(this.tileGrid);
    }

    let tiles: { tile: TileKey; priority: number }[];
    const prev = this.cachedVisibleKey;
    if (
      prev.level === level &&
      Math.abs(prev.hlookat - view.hlookat) < 0.25 &&
      Math.abs(prev.vlookat - view.vlookat) < 0.25 &&
      Math.abs(prev.fov - view.fov) < 0.25 &&
      Math.abs(prev.aspect - aspect) < 0.005
    ) {
      tiles = this.cachedVisibleTiles;
    } else {
      tiles = visibleTiles(
        this.cube,
        level,
        view,
        aspect,
        this.maxAtlasSlots,
      );
      this.cachedVisibleKey = {
        level,
        hlookat: view.hlookat,
        vlookat: view.vlookat,
        fov: view.fov,
        aspect,
      };
      this.cachedVisibleTiles = tiles;
    }
    for (const item of tiles) {
      this.cache.request(this.cube, item.tile, item.priority);
    }

    const maxBaseSlices = Math.min(
      this.baseGrid * this.baseGrid * FACES.length,
      this.maxAtlasSlots,
    );
    if (this.uploadedBaseSlices.size < maxBaseSlices) {
      for (let faceIndex = 0; faceIndex < FACES.length; faceIndex++) {
        const face = FACES[faceIndex];
        for (let v = 1; v <= this.baseGrid; v++) {
          for (let h = 1; h <= this.baseGrid; h++) {
            const slice =
              faceIndex * this.baseGrid * this.baseGrid +
              (v - 1) * this.baseGrid +
              (h - 1);
            if (slice >= maxBaseSlices || this.uploadedBaseSlices.has(slice)) {
              continue;
            }
            this.cache.request(this.cube, { face, level: 1, v, h }, 2.5);
          }
        }
      }
    }

    this.frameCounter++;
    this.uploadBaseTiles();
    this.uploadVisibleTiles(tiles);

    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textureArray);
    gl.uniform1i(this.uniforms.tiles, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.baseTextureArray);
    gl.uniform1i(this.uniforms.baseTiles, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tileMapTexture);
    gl.uniform1i(this.uniforms.tileMap, 2);

    this.buildMatrices(view, aspect);
    gl.uniformMatrix4fv(
      this.uniforms.viewProjection,
      false,
      this.viewProjectionMat,
    );
    gl.uniformMatrix3fv(this.uniforms.cameraBasis, false, this.cameraBasisMat);

    gl.clearColor(0.02, 0.03, 0.06, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    let drawCalls = 0;
    const span = tileFullSpan(this.cube, level);
    const lastSpan = tileLastSpan(this.cube, level);
    const edge = levelEdge(this.cube, level);

    const baseSpan = tileFullSpan(this.cube, 1);
    const baseLastSpan = tileLastSpan(this.cube, 1);
    const baseEdge = levelEdge(this.cube, 1);

    gl.uniform2f(this.uniforms.levelInfo, edge, TILE_SIZE);
    gl.uniform4f(
      this.uniforms.baseInfo,
      this.baseGrid,
      baseSpan,
      baseEdge,
      baseLastSpan,
    );
    gl.uniform1i(
      this.uniforms.hasBaseTiles,
      this.uploadedBaseSlices.size > 0 ? 1 : 0,
    );
    gl.uniform1i(this.uniforms.hasTiles, this.keyToSlot.size > 0 ? 1 : 0);

    // Camera forward vector from the updated basis matrix (`-basis[2,5,8]`).
    const fwdX = -this.cameraBasisMat[2];
    const fwdY = -this.cameraBasisMat[5];
    const fwdZ = -this.cameraBasisMat[8];

    for (let faceIndex = 0; faceIndex < FACES.length; faceIndex++) {
      const face = FACES[faceIndex];
      const corners = FACE_CORNERS[face];
      let anyInFront = false;
      for (let c = 0; c < 4; c++) {
        const corner = corners[c];
        if (corner.x * fwdX + corner.y * fwdY + corner.z * fwdZ > 0) {
          anyInFront = true;
          break;
        }
      }
      if (!anyInFront) continue;

      gl.uniform4f(
        this.uniforms.faceInfo,
        this.tileGrid,
        span,
        faceIndex,
        lastSpan,
      );
      gl.bindVertexArray(this.vaos.get(face)!);
      gl.drawElements(
        gl.TRIANGLES,
        this.indexCounts.get(face)!,
        gl.UNSIGNED_SHORT,
        0,
      );
      drawCalls++;
    }
    gl.bindVertexArray(null);

    this.stats = {
      level,
      tilesLoaded: this.cache.size,
      tilesPending: this.cache.pending,
      drawCalls,
      frameMs: performance.now() - started,
    };
  }

  /** Allocates the bounded LRU atlas once per WebGL context. */
  private allocateAtlas(): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textureArray);
    gl.texStorage3D(
      gl.TEXTURE_2D_ARRAY,
      1,
      gl.RGBA8,
      TILE_SIZE,
      TILE_SIZE,
      this.maxAtlasSlots,
    );
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.slotKeys = new Array<string | null>(this.maxAtlasSlots).fill(null);
    this.slotCoords = new Array(this.maxAtlasSlots).fill(null);
    this.slotLastUsed = new Uint32Array(this.maxAtlasSlots);
    this.keyToSlot.clear();
  }

  private resetAtlasMapping(grid: number): void {
    this.slotKeys.fill(null);
    this.slotCoords.fill(null);
    this.slotLastUsed.fill(0);
    this.keyToSlot.clear();
    const safeGrid = Math.max(1, grid);
    this.tileMapData = new Uint16Array(safeGrid * safeGrid * FACES.length);
    this.tileMapDirty = true;
    this.uploadTileMap(safeGrid);
  }

  private uploadTileMap(grid: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tileMapTexture);
    // Crucial: odd grid widths (e.g. 7, 13) produce non-4-byte-aligned rows in Uint16Array.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (this.tileMapAllocatedGrid !== grid) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R16UI,
        grid,
        grid * FACES.length,
        0,
        gl.RED_INTEGER,
        gl.UNSIGNED_SHORT,
        this.tileMapData,
      );
      this.tileMapAllocatedGrid = grid;
    } else {
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        grid,
        grid * FACES.length,
        gl.RED_INTEGER,
        gl.UNSIGNED_SHORT,
        this.tileMapData,
      );
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.tileMapDirty = false;
  }

  private allocateBaseTextureArray(): void {
    const gl = this.gl;
    gl.deleteTexture(this.baseTextureArray);
    this.baseTextureArray = gl.createTexture()!;
    const slices = Math.max(
      1,
      Math.min(this.baseGrid * this.baseGrid * FACES.length, this.maxAtlasSlots),
    );
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.baseTextureArray);
    gl.texStorage3D(
      gl.TEXTURE_2D_ARRAY,
      1,
      gl.RGBA8,
      TILE_SIZE,
      TILE_SIZE,
      slices,
    );
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.uploadedBaseSlices.clear();
  }

  private uploadBaseTiles(): void {
    const gl = this.gl;
    const grid = this.baseGrid;
    const cube = this.cube;
    if (!cube) return;
    const maxSlices = Math.min(grid * grid * FACES.length, this.maxAtlasSlots);
    if (this.uploadedBaseSlices.size >= maxSlices) return;

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.baseTextureArray);

    for (let faceIndex = 0; faceIndex < FACES.length; faceIndex++) {
      const face = FACES[faceIndex];
      for (let v = 1; v <= grid; v++) {
        for (let h = 1; h <= grid; h++) {
          const slice = faceIndex * grid * grid + (v - 1) * grid + (h - 1);
          if (slice >= maxSlices || this.uploadedBaseSlices.has(slice)) {
            continue;
          }
          const image = this.cache.get({ face, level: 1, v, h });
          if (!image) continue;

          const width = Math.min(
            tileWidth(cube, 1, h - 1),
            image.naturalWidth || TILE_SIZE,
          );
          const height = Math.min(
            tileWidth(cube, 1, v - 1),
            image.naturalHeight || TILE_SIZE,
          );
          if (width <= 0 || height <= 0) continue;

          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            slice,
            width,
            height,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            image,
          );
          this.uploadedBaseSlices.add(slice);
        }
      }
    }
  }

  /** Uploads decoded visible tiles into LRU atlas slots and updates the indirection map. */
  private uploadVisibleTiles(
    tiles: { tile: TileKey; priority: number }[],
  ): void {
    const gl = this.gl;
    const cube = this.cube;
    if (!cube) return;
    const grid = this.tileGrid;
    const nowFrame = this.frameCounter;

    // First pass: mark already-resident visible tiles as freshly used so we
    // never evict a currently visible tile during this frame's uploads.
    for (const { tile } of tiles) {
      const key = tileKeyOf(tile);
      const existingSlot = this.keyToSlot.get(key);
      if (existingSlot !== undefined) {
        this.slotLastUsed[existingSlot] = nowFrame;
      }
    }

    let boundAtlas = false;

    for (const { tile } of tiles) {
      const key = tileKeyOf(tile);
      if (this.keyToSlot.has(key)) continue;

      const image = this.cache.get(tile);
      if (!image) continue;

      const width = Math.min(
        tileWidth(cube, tile.level, tile.h - 1),
        image.naturalWidth || TILE_SIZE,
      );
      const height = Math.min(
        tileWidth(cube, tile.level, tile.v - 1),
        image.naturalHeight || TILE_SIZE,
      );
      if (width <= 0 || height <= 0) continue;

      const slot = this.findLruSlot();
      const prevKey = this.slotKeys[slot];
      const prevCoords = this.slotCoords[slot];
      if (prevKey && prevCoords) {
        this.keyToSlot.delete(prevKey);
        const prevIdx =
          (prevCoords.faceIndex * grid + (prevCoords.v - 1)) * grid +
          (prevCoords.h - 1);
        if (prevIdx >= 0 && prevIdx < this.tileMapData.length) {
          this.tileMapData[prevIdx] = 0;
          this.tileMapDirty = true;
        }
      }

      if (!boundAtlas) {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textureArray);
        boundAtlas = true;
      }

      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        slot,
        width,
        height,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );

      const faceIndex = FACES.indexOf(tile.face);
      this.slotKeys[slot] = key;
      this.slotCoords[slot] = { faceIndex, v: tile.v, h: tile.h };
      this.slotLastUsed[slot] = nowFrame;
      this.keyToSlot.set(key, slot);

      const idx = (faceIndex * grid + (tile.v - 1)) * grid + (tile.h - 1);
      if (idx >= 0 && idx < this.tileMapData.length) {
        this.tileMapData[idx] = slot + 1;
        this.tileMapDirty = true;
      }
    }

    if (this.tileMapDirty) {
      this.uploadTileMap(grid);
    }
  }

  private findLruSlot(): number {
    let bestSlot = 0;
    let oldest = this.slotLastUsed[0];
    if (this.slotKeys[0] === null) return 0;
    for (let i = 1; i < this.maxAtlasSlots; i++) {
      if (this.slotKeys[i] === null) return i;
      if (this.slotLastUsed[i] < oldest) {
        oldest = this.slotLastUsed[i];
        bestSlot = i;
      }
    }
    return bestSlot;
  }

  /** Updates pre-allocated view-projection and camera-basis matrices in place. */
  private buildMatrices(view: ViewState, aspect: number): void {
    const yaw = (view.hlookat * Math.PI) / 180;
    const pitch = (-view.vlookat * Math.PI) / 180;

    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);

    const fx = sinYaw * cosPitch;
    const fy = sinPitch;
    const fz = -cosYaw * cosPitch;
    const rx = cosYaw;
    const ry = 0;
    const rz = sinYaw;
    const ux = -sinYaw * sinPitch;
    const uy = cosPitch;
    const uz = cosYaw * sinPitch;

    const basis = this.cameraBasisMat;
    basis[0] = rx;
    basis[1] = ux;
    basis[2] = -fx;
    basis[3] = ry;
    basis[4] = uy;
    basis[5] = -fy;
    basis[6] = rz;
    basis[7] = uz;
    basis[8] = -fz;

    const near = 0.1;
    const far = 10;
    const { tanHalfX, tanHalfY } = mfovTangents(view.fov, aspect);
    const p = this.viewProjectionMat;
    p.fill(0);
    p[0] = 1 / tanHalfX;
    p[5] = 1 / tanHalfY;
    p[10] = (far + near) / (near - far);
    p[11] = -1;
    p[14] = (2 * far * near) / (near - far);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );
    this.cache.clear();
    const gl = this.gl;
    for (const vao of this.vaos.values()) gl.deleteVertexArray(vao);
    for (const buffer of this.vertexBuffers.values()) gl.deleteBuffer(buffer);
    for (const buffer of this.indexBuffers.values()) gl.deleteBuffer(buffer);
    gl.deleteTexture(this.textureArray);
    gl.deleteTexture(this.tileMapTexture);
    gl.deleteTexture(this.baseTextureArray);
    gl.deleteProgram(this.program);
  }
}

export { directionToFace, levelEdge };
