import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Experimental browser edition: the same game with the browser model host in
// place of the native one. Relative URLs let it be served from any subpath.
const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"].join("; ");

export default defineConfig({
  base: "./",
  plugins: [react(), {
    name: "web-entry",
    transformIndexHtml: { order: "pre", handler: html => html.replace("/src/main.tsx", "/src/web/main.tsx") },
  }],
  resolve: { alias: [{ find: /^(?:\.\.?\/)+inference\/host\.ts$/, replacement: fileURLToPath(new URL("./src/web/browser-host.ts", import.meta.url)) }] },
  worker: { format: "es" },
  optimizeDeps: { entries: ["index.html"] }, // otherwise every HTML file under output/ and target/ is scanned
  clearScreen: false,
  server: { host: "127.0.0.1", port: 1430, strictPort: true },
  // The preview server sends the policy a real host would need.
  preview: { host: "127.0.0.1", port: 1431, strictPort: true, headers: { "Content-Security-Policy": CSP } },
  build: { target: "es2023", outDir: "dist-web", chunkSizeWarningLimit: 1000 },
});
