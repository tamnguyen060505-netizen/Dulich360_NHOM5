import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { sanitizeExternalUrl } from "../src/tour/external.ts";
import type { TourIndex } from "../src/tour/types.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = resolve(HERE, "..", "public", "data", "tour-index.json");

test("public/data/tour-index.json has no leaked API keys or unsafe URLs", () => {
  const data = JSON.parse(readFileSync(INDEX_PATH, "utf8")) as TourIndex;

  assert.ok(Array.isArray(data.scenes) && data.scenes.length > 0);
  assert.equal(data.map.googleMapKey, null, "Google Maps API key must not be committed");
  assert.equal(data.api, "", "Upstream PHP API endpoint must not be exposed in runtime index");

  for (const scene of data.scenes) {
    assert.ok(Number.isFinite(scene.view.hlookat), `Invalid hlookat on ${scene.name}`);
    assert.ok(Number.isFinite(scene.view.vlookat), `Invalid vlookat on ${scene.name}`);
    assert.ok(
      Number.isFinite(scene.view.fov) && scene.view.fov > 0,
      `Invalid fov on ${scene.name}`,
    );

    for (const hotspot of scene.hotspots) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(hotspot.target)) {
        assert.ok(
          sanitizeExternalUrl(hotspot.target) !== null,
          `Unsafe hotspot target in ${scene.name}: ${hotspot.target}`,
        );
      }
    }
  }
});
