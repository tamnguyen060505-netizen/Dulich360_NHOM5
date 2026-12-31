import assert from "node:assert/strict";
import test from "node:test";
import { proxyAssetUrl } from "../src/engine/cube.ts";
import {
  buildOsmTileUrl,
  rewriteAssetUrl,
  sanitizeDownloadName,
  sanitizeExternalUrl,
} from "../src/tour/external.ts";

test("sanitizeExternalUrl allows clean http/https URLs and blocks unsafe schemes/credentials", () => {
  assert.equal(
    sanitizeExternalUrl("https://example.com/path?q=1"),
    "https://example.com/path?q=1",
  );
  assert.equal(
    sanitizeExternalUrl("/video/demo.mp4", "https://map3d.visithcmc.vn"),
    "https://map3d.visithcmc.vn/video/demo.mp4",
  );
  assert.equal(sanitizeExternalUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeExternalUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(sanitizeExternalUrl("vbscript:msgbox(1)"), null);
  assert.equal(sanitizeExternalUrl("https://user:pass@example.com/"), null);
  assert.equal(sanitizeExternalUrl("not a url"), null);
});

test("rewriteAssetUrl and proxyAssetUrl rewrite S3 tiles to /tile and reject unsafe schemes", () => {
  const s3Url =
    "https://s3.hcm-1.cloud.cmctelecom.vn/starglobal-3d/demo/thumb.jpg";
  assert.equal(rewriteAssetUrl(s3Url), "/tile/starglobal-3d/demo/thumb.jpg");
  assert.equal(proxyAssetUrl(s3Url), "/tile/starglobal-3d/demo/thumb.jpg");
  assert.equal(rewriteAssetUrl("/local/thumb.png"), "/local/thumb.png");
  assert.equal(rewriteAssetUrl("//evil.example/x.png"), null);
  assert.equal(rewriteAssetUrl("javascript:alert(1)"), null);
  assert.equal(rewriteAssetUrl("data:image/svg+xml,<svg/>"), null);
});

test("buildOsmTileUrl wraps x coordinates and rejects out-of-range zoom/y", () => {
  assert.equal(
    buildOsmTileUrl(1, 2, 3),
    "https://tile.openstreetmap.org/3/1/2.png",
  );
  // x = -1 at z = 3 (maxTile = 8) wraps to 7
  assert.equal(
    buildOsmTileUrl(-1, 2, 3),
    "https://tile.openstreetmap.org/3/7/2.png",
  );
  assert.equal(buildOsmTileUrl(0, -1, 3), null);
  assert.equal(buildOsmTileUrl(0, 8, 3), null);
  assert.equal(buildOsmTileUrl(0, 0, 25), null);
});

test("sanitizeDownloadName removes path separators and unsafe characters", () => {
  assert.equal(sanitizeDownloadName("../../etc/passwd"), "etc_passwd");
  assert.equal(sanitizeDownloadName("scene:ben/thanh*01"), "scene_ben_thanh_01");
  assert.equal(sanitizeDownloadName("   ", "fallback"), "fallback");
});
