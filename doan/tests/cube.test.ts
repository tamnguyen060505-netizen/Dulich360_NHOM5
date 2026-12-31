import assert from "node:assert/strict";
import test from "node:test";
import {
  FACES,
  chooseLevel,
  directionFromFaceUv,
  directionToFace,
  directionToSpherical,
  faceUv,
  gridSize,
  mfovTangents,
  sphericalToDirection,
  tileFullSpan,
  tileIndexAt,
  tileLastSpan,
  tileUrl,
  tileWidth,
  type CubeSource,
} from "../src/engine/cube.ts";

const SAMPLE_CUBE: CubeSource = {
  url: "https://s3.hcm-1.cloud.cmctelecom.vn/starglobal-3d/demo/%s/l%l/%0v/l%l_%s_%0v_%0h.jpg",
  multires: [512, 768, 1664, 3200, 6400],
};

test("tileUrl expands all krpano placeholders and proxies through /tile", () => {
  assert.equal(
    tileUrl(SAMPLE_CUBE, "f", 2, 3, 4),
    "/tile/starglobal-3d/demo/f/l2/03/l2_f_03_04.jpg",
  );
});

test("gridSize, tileWidth, and tile spans partition cube faces accurately", () => {
  assert.equal(gridSize(SAMPLE_CUBE, 1), 2);
  assert.equal(gridSize(SAMPLE_CUBE, 4), 13);
  assert.equal(tileWidth(SAMPLE_CUBE, 1, 0), 512);
  assert.equal(tileWidth(SAMPLE_CUBE, 1, 1), 256);

  const full = tileFullSpan(SAMPLE_CUBE, 1);
  const last = tileLastSpan(SAMPLE_CUBE, 1);
  assert.ok(Math.abs(full + last - 1) < 1e-6);
  assert.equal(tileIndexAt(0.1, full, 2), 0);
  assert.equal(tileIndexAt(0.95, full, 2), 1);
});

test("chooseLevel selects resolution closest to facePixels", () => {
  assert.equal(chooseLevel(SAMPLE_CUBE, 700), 1);
  assert.equal(chooseLevel(SAMPLE_CUBE, 1600), 2);
  assert.equal(chooseLevel(SAMPLE_CUBE, 6000), 4);
});

test("sphericalToDirection and directionToSpherical round-trip accurately", () => {
  for (const [h, v] of [
    [0, 0],
    [90, 20],
    [-135, -35],
    [179, 45],
  ]) {
    const dir = sphericalToDirection(h, v);
    const back = directionToSpherical(dir.x, dir.y, dir.z);
    assert.ok(Math.abs(back.hlookat - h) < 1e-6);
    assert.ok(Math.abs(back.vlookat - v) < 1e-6);
  }
});

test("directionFromFaceUv and faceUv/directionToFace agree for all 6 faces", () => {
  for (const face of FACES) {
    const dir = directionFromFaceUv(face, 0.35, 0.65);
    const mapped = directionToFace(dir.x, dir.y, dir.z);
    assert.equal(mapped.face, face);
    const uv = faceUv(face, dir.x, dir.y, dir.z);
    assert.ok(Math.abs(uv.u - 0.35) < 1e-6);
    assert.ok(Math.abs(uv.v - 0.65) < 1e-6);
  }
});

test("mfovTangents handles landscape and portrait viewports", () => {
  const landscape = mfovTangents(90, 2);
  assert.ok(Math.abs(landscape.tanHalfX - 1) < 1e-6);
  assert.ok(Math.abs(landscape.tanHalfY - 0.5) < 1e-6);

  const portrait = mfovTangents(90, 0.5);
  assert.ok(Math.abs(portrait.tanHalfX - 0.5) < 1e-6);
  assert.ok(Math.abs(portrait.tanHalfY - 1) < 1e-6);
});
