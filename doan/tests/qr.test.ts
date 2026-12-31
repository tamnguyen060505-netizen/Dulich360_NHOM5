import assert from "node:assert/strict";
import test from "node:test";
import { encodeQr } from "../src/engine/qr.ts";

test("encodeQr generates valid square matrices for deep links and returns null for oversized payloads", () => {
  const shortQr = encodeQr("https://example.com/?startscene=home");
  assert.ok(shortQr);
  assert.equal(shortQr.modules.length, shortQr.size);
  assert.equal(shortQr.modules[0].length, shortQr.size);
  assert.equal(shortQr.size, shortQr.version * 4 + 17);

  const longUrl =
    "http://localhost:5173/?startscene=scene_01_brvt_05_tuong_chua_kito_tren_cao_(01)_home&startactions=lookat(-9.34,39.39,108.56,0,0);";
  const longQr = encodeQr(longUrl);
  assert.ok(longQr);
  assert.ok(longQr.version >= 4);

  const tooLong = encodeQr("x".repeat(2000));
  assert.equal(tooLong, null);
});
