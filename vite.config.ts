import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        // Phase 0 Transcribe test page (not linked from the app)
        transcribeSpike: "transcribe-spike.html",
      },
    },
  },
  // ONNX Runtime Web finds its .wasm next to its own module; keep Vite from pre-bundling it
  optimizeDeps: {
    exclude: ["onnxruntime-web"],
  },
  worker: {
    format: "es",
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "icon.svg",
        "favicon.ico",
        "apple-touch-icon-180x180.png",
        "pwa-192x192.png",
        "pwa-512x512.png",
        "maskable-icon-512x512.png",
      ],
      manifest: {
        name: "FretFlow — Calm Guitar Practice",
        short_name: "FretFlow",
        description:
          "Offline-first, ADHD-friendly guitar practice companion with a visual sprint timer, BPM ladder, project rotator, and instant riff capture.",
        theme_color: "#09090b",
        background_color: "#09090b",
        display: "standalone",
        orientation: "any",
        scope: "/",
        start_url: "/",
        categories: ["music", "productivity", "utilities"],
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "maskable-icon-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        // The Transcribe test page and its worker/runtime stay out of the offline precache
        globIgnores: ["**/transcribe-spike*.html", "**/transcribe.worker-*.js", "**/ort*.mjs"],
        navigateFallbackDenylist: [/^\/transcribe-spike/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/audio/voice/") &&
              /\.(?:m4a|mp3|wav)$/i.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "fretflow-voice-pack-v2",
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
});
