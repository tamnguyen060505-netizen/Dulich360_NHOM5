import assert from "node:assert/strict";
import test from "node:test";
import { visibleTiles } from "../src/engine/TileCache.ts";
import type { CubeSource } from "../src/engine/cube.ts";
import { buildSearchIndex, getCollectionNeighbors } from "../src/tour/search.ts";
import { scenesByCollection, type Scene } from "../src/tour/types.ts";

function makeScene(name: string, collection: string): Scene {
  return {
    name,
    title: name,
    label: name,
    collection,
    parent: null,
    depth: 0,
    thumbnail: null,
    lat: null,
    lng: null,
    alt: null,
    heading: null,
    group: null,
    view: { hlookat: 0, vlookat: 0, fov: 100, fovmin: 70, fovmax: 140 },
    preview: null,
    cube: null,
    hotspots: [],
    videos: [],
    lock: null,
  };
}

test("buildSearchIndex caches results per (scenes, language) in WeakMap", () => {
  const scenes = [
    makeScene("scene_1", "landmarks"),
    makeScene("scene_2", "museums"),
  ];
  const first = buildSearchIndex(scenes, "vn");
  const second = buildSearchIndex(scenes, "vn");
  const english = buildSearchIndex(scenes, "en");

  assert.strictEqual(first, second, "Repeated calls must hit WeakMap cache");
  assert.notStrictEqual(first, english, "Different languages must cache separately");
});

test("getCollectionNeighbors uses precomputed collectionMap cleanly", () => {
  const scenes = [
    makeScene("a", "col1"),
    makeScene("b", "col2"),
    makeScene("c", "col1"),
    makeScene("d", "col1"),
  ];
  const collectionMap = scenesByCollection(scenes);
  const neighbors = getCollectionNeighbors(scenes, scenes[2], collectionMap);
  assert.equal(neighbors.position, 2);
  assert.equal(neighbors.total, 3);
  assert.equal(neighbors.prev?.name, "a");
  assert.equal(neighbors.next?.name, "d");
});

test("visibleTiles returns deduplicated, priority-sorted tiles within limit", () => {
  const cube: CubeSource = {
    url: "https://s3.hcm-1.cloud.cmctelecom.vn/starglobal-3d/demo/%s/l%l/%0v/l%l_%s_%0v_%0h.jpg",
    multires: [512, 768, 1664, 3200, 6400],
  };

  const started = performance.now();
  const tiles = visibleTiles(
    cube,
    3,
    { hlookat: 15, vlookat: -5, fov: 100 },
    16 / 9,
    64,
  );
  const elapsedMs = performance.now() - started;

  assert.ok(tiles.length > 0 && tiles.length <= 64);
  const keys = new Set(tiles.map((t) => `${t.tile.face}/${t.tile.v}/${t.tile.h}`));
  assert.equal(keys.size, tiles.length, "visibleTiles must not contain duplicates");
  for (let i = 1; i < tiles.length; i++) {
    assert.ok(
      tiles[i].priority >= tiles[i - 1].priority,
      "visibleTiles must be sorted by ascending priority",
    );
  }
  assert.ok(elapsedMs < 50, `visibleTiles took too long: ${elapsedMs.toFixed(2)}ms`);
});
