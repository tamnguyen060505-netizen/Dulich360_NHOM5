import { posix } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const ALLOWED_TILE_PREFIX = "/starglobal-3d/";
const ALLOWED_TILE_EXT = /\.(?:jpe?g|png|webp)$/i;

function isAllowedTileRequest(urlPath: string | undefined): boolean {
  if (!urlPath || !urlPath.startsWith("/tile/")) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.slice("/tile".length));
  } catch {
    return false;
  }
  if (/[?#%\\\x00-\x1f\x7f]/.test(decoded)) return false;
  const normalized = posix.normalize(decoded);
  return (
    normalized.startsWith(ALLOWED_TILE_PREFIX) &&
    ALLOWED_TILE_EXT.test(normalized)
  );
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    headers: SECURITY_HEADERS,
    proxy: {
      // The tile origin requires the upstream site's Referer. The dev proxy
      // forwards only allowlisted image paths under /starglobal-3d/.
      "/tile": {
        target: "https://s3.hcm-1.cloud.cmctelecom.vn",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tile/, ""),
        headers: { Referer: "https://map3d.visithcmc.vn/" },
        bypass(req, res) {
          if (!isAllowedTileRequest(req.url)) {
            res.statusCode = 403;
            res.end("forbidden");
            return false;
          }
        },
      },
    },
  },
  preview: {
    headers: SECURITY_HEADERS,
  },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom"],
          engine: [
            "./src/engine/PanoramaRenderer.ts",
            "./src/engine/TileCache.ts",
            "./src/engine/ViewController.ts",
            "./src/engine/cube.ts",
            "./src/engine/shaders.ts",
          ],
        },
      },
    },
  },
});
