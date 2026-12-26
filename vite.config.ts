import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // The tile origin requires the upstream site's Referer. The dev proxy
      // forwards it so the browser can load tiles directly during development.
      "/tile": {
        target: "https://s3.hcm-1.cloud.cmctelecom.vn",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tile/, ""),
        headers: { Referer: "https://map3d.visithcmc.vn/" },
      },
    },
  },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom"],
        },
      },
    },
  },
});
