import assert from "node:assert/strict";
import test from "node:test";
import { getUiText, normalizeSearchText } from "../src/tour/i18n.ts";
import {
  buildSearchIndex,
  filterSearchIndex,
  getCollectionNeighbors,
} from "../src/tour/search.ts";
import type { Scene } from "../src/tour/types.ts";

function makeScene(
  name: string,
  labelVn: string,
  labelEn: string,
  collection: string,
): Scene {
  return {
    name,
    title: labelVn,
    label: labelVn,
    labels: { vn: labelVn, en: labelEn },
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

const SCENES = [
  makeScene("s1", "Chợ Bến Thành", "Ben Thanh Market", "landmarks"),
  makeScene("s2", "Công viên Đầm Sen", "Dam Sen Park", "architecture"),
  makeScene("s3", "Dinh Độc Lập", "Independence Palace", "landmarks"),
  makeScene("s4", "Bảo tàng Chứng tích Chiến tranh", "War Remnants Museum", "museums"),
];

test("normalizeSearchText folds Vietnamese diacritics and đ/Đ", () => {
  assert.equal(normalizeSearchText("Chợ Bến Thành"), "cho ben thanh");
  assert.equal(normalizeSearchText("Đầm Sen  Độc Lập"), "dam sen doc lap");
});

test("buildSearchIndex and filterSearchIndex support diacritic-insensitive multi-term search and collection filter", () => {
  const index = buildSearchIndex(SCENES, "vn");

  const benThanh = filterSearchIndex(index, "cho ben thanh");
  assert.equal(benThanh.totalMatches, 1);
  assert.equal(benThanh.results[0].scene.name, "s1");

  const damSen = filterSearchIndex(index, "dam sen");
  assert.equal(damSen.totalMatches, 1);
  assert.equal(damSen.results[0].scene.name, "s2");

  const landmarksOnly = filterSearchIndex(index, "", "landmarks");
  assert.equal(landmarksOnly.totalMatches, 2);
  assert.deepEqual(
    landmarksOnly.results.map((r) => r.scene.name),
    ["s1", "s3"],
  );
});

test("getCollectionNeighbors wraps around sibling scenes cleanly", () => {
  const first = getCollectionNeighbors(SCENES, SCENES[0]);
  assert.equal(first.position, 1);
  assert.equal(first.total, 2);
  assert.equal(first.prev?.name, "s3");
  assert.equal(first.next?.name, "s3");

  const single = getCollectionNeighbors(SCENES, SCENES[3]);
  assert.equal(single.prev, null);
  assert.equal(single.next, null);
  assert.equal(single.position, 1);
  assert.equal(single.total, 1);
});

test("getUiText returns localized strings for all 6 languages and falls back to EN", () => {
  for (const lang of ["vn", "en", "fr", "es", "de", "zh"]) {
    const t = getUiText(lang);
    assert.ok(t.brandTitle.length > 0);
    assert.ok(t.search.length > 0);
  }
  assert.equal(getUiText("unknown").brandTitle, getUiText("en").brandTitle);
});
