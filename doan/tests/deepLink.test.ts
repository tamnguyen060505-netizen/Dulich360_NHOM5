import assert from "node:assert/strict";
import test from "node:test";
import { buildDeepLink, parseDeepLink } from "../src/tour/deepLink.ts";

test("parseDeepLink parses scene and lookat parameters", () => {
  const parsed = parseDeepLink(
    "?startscene=scene_benthanh&startactions=lookat(-12.5, 4.25, 95, 0, 0);",
  );
  assert.equal(parsed.scene, "scene_benthanh");
  assert.deepEqual(parsed.lookAt, { hlookat: -12.5, vlookat: 4.25, fov: 95 });
});

test("buildDeepLink and parseDeepLink round-trip cleanly", () => {
  const query = buildDeepLink("scene_bitexco", {
    hlookat: 45.126,
    vlookat: -10.004,
    fov: 100.555,
  });
  const parsed = parseDeepLink(`?${query}`);
  assert.equal(parsed.scene, "scene_bitexco");
  assert.deepEqual(parsed.lookAt, { hlookat: 45.13, vlookat: -10, fov: 100.56 });
});

test("parseDeepLink clamps vlookat and rejects invalid fov or oversized input", () => {
  const clamped = parseDeepLink(
    "?startscene=home&startactions=lookat(10, 150, 90)",
  );
  assert.deepEqual(clamped.lookAt, { hlookat: 10, vlookat: 90, fov: 90 });

  const invalidFov = parseDeepLink(
    "?startscene=home&startactions=lookat(10, 0, 0)",
  );
  assert.equal(invalidFov.scene, "home");
  assert.equal(invalidFov.lookAt, undefined);

  const huge = "a".repeat(300);
  const oversized = parseDeepLink(
    `?startscene=${huge}&startactions=lookat(1,2,90,${huge})`,
  );
  assert.equal(oversized.scene, undefined);
  assert.equal(oversized.lookAt, undefined);
});
