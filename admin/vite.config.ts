import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

// The backend resolves the tenant from the Host header, so the proxy must keep it
// (changeOrigin: false). Open http://signal.localhost:5174/admin/ in development.
const backend = { target: "http://127.0.0.1:8080", changeOrigin: false };

export default defineConfig({
  base: "/admin/",
  plugins: [solid(), tailwindcss()],
  resolve: { alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5174,
    strictPort: true,
    host: true,
    allowedHosts: [".localhost"],
    proxy: {
      "/api": backend,
      "/media": backend,
      // Everything outside /admin/ is the storefront (used by the Studio preview iframe).
      "^/(?!admin(?:/|$)).*": backend,
    },
  },
  build: { outDir: "dist", target: "es2022", sourcemap: false },
});
