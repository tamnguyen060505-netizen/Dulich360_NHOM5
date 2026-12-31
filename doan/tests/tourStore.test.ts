import assert from "node:assert/strict";
import test from "node:test";
import type { Scene, TourIndex } from "../src/tour/types.ts";
import {
  lookupScene,
  selectCurrentScene,
  tourActions,
  tourStore,
} from "../src/tour/useTour.ts";

function makeScene(name: string, collection = "home"): Scene {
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

function makeIndex(scenes: Scene[]): TourIndex {
  return {
    generatedAt: "2026-01-01T00:00:00.000Z",
    site: "https://map3d.visithcmc.vn",
    api: "",
    idPath: "",
    languages: [{ id: "vn", label: "Tiếng Việt", flag: "" }],
    collections: [{ id: "home", file: "" }],
    groups: [],
    gallery: [],
    autoTours: [],
    map: { googleMapKey: null, default: null, markers: [], minimapMarkers: [] },
    scenes,
  };
}

test("tourActions.load loads valid index and handles HTTP/malformed errors", async () => {
  const originalFetch = globalThis.fetch;
  try {
    tourActions.reset();
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ notScenes: true }), {
        status: 200,
      })) as typeof fetch;
    await tourActions.load("/fake.json", true);
    assert.equal(tourStore.getState().loading, false);
    assert.match(tourStore.getState().error ?? "", /Invalid tour index/i);

    tourActions.reset();
    globalThis.fetch = (async () =>
      new Response("nope", { status: 500 })) as typeof fetch;
    await tourActions.load("/fake.json", true);
    assert.equal(tourStore.getState().error, "HTTP 500");

    const sample = makeIndex([makeScene("Scene_A"), makeScene("Scene_B")]);
    tourActions.reset();
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(sample), { status: 200 })) as typeof fetch;
    await tourActions.load("/fake.json", true);

    const state = tourStore.getState();
    assert.equal(state.loading, false);
    assert.equal(state.error, null);
    assert.equal(lookupScene(state.sceneMap, "scene_a")?.name, "Scene_A");
  } finally {
    globalThis.fetch = originalFetch;
    tourActions.reset();
  }
});

test("tourActions.goTo and back maintain history, visited list, and case-insensitive lookup", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const sample = makeIndex([
      makeScene("Scene_A"),
      makeScene("Scene_B"),
      makeScene("Scene_C"),
    ]);
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(sample), { status: 200 })) as typeof fetch;
    await tourActions.load("/fake.json", true);

    tourActions.goTo("scene_a", false);
    assert.equal(selectCurrentScene(tourStore.getState())?.name, "Scene_A");
    assert.deepEqual(tourStore.getState().history, []);
    assert.deepEqual(tourStore.getState().visited, ["Scene_A"]);

    tourActions.goTo("Scene_B");
    tourActions.goTo("Scene_C");
    assert.equal(tourStore.getState().currentScene, "Scene_C");
    assert.deepEqual(tourStore.getState().history, ["Scene_A", "Scene_B"]);
    assert.deepEqual(tourStore.getState().visited, [
      "Scene_C",
      "Scene_B",
      "Scene_A",
    ]);

    tourActions.back();
    assert.equal(tourStore.getState().currentScene, "Scene_B");
    assert.deepEqual(tourStore.getState().history, ["Scene_A"]);
    assert.equal(tourStore.getState().visited[0], "Scene_B");
  } finally {
    globalThis.fetch = originalFetch;
    tourActions.reset();
  }
});
