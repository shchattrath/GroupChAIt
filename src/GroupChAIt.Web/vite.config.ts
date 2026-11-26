import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The host rejects requests whose Host/Origin is not its own 127.0.0.1 origin, so the dev
// proxy rewrites Host and drops Origin. Set GROUPCHAIT_API (e.g. http://127.0.0.1:5123) to the running host.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: loadEnv(mode, ".", "").GROUPCHAIT_API || "http://127.0.0.1:5000",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("proxyReq", (req) => req.removeHeader("origin"));
        },
      },
    },
  },
}));
