// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  nitro: {
    preset: "node-server",
    rolldownConfig: {
      checks: {
        moduleLevelDirective: false,
      },
      onwarn(warning, warn) {
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" ||
          warning.code === "EVAL" ||
          warning.code === "CIRCULAR_DEPENDENCY" ||
          warning.code === "THIS_IS_UNDEFINED" ||
          warning.code === "EMPTY_BUNDLE" ||
          (typeof warning.message === "string" && warning.message.includes('"use client"'))
        ) {
          return;
        }
        warn(warning);
      },
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    optimizeDeps: {
      include: [
        "@tanstack/react-query",
        "@supabase/supabase-js",
        "lucide-react",
        "sonner",
        "clsx",
        "tailwind-merge",
      ],
    },
    plugins: [
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        includeAssets: ["favicon.ico", "robots.txt", "sitemap.xml"],
        manifest: {
          id: "/",
          name: "ChemStudio — Scientific Vector Workbench & Reaction Studio",
          short_name: "ChemStudio",
          description:
            "Publication-grade vector graphics workbench for chemistry papers, reaction schemes, 3D structures, and journal submission dossiers.",
          theme_color: "#06B6D4",
          background_color: "#090d16",
          display: "standalone",
          start_url: "/",
          scope: "/",
          icons: [
            {
              src: "/favicon.ico",
              sizes: "64x64 32x32 24x24 16x16",
              type: "image/x-icon",
            },
          ],
        },
        workbox: {
          navigateFallback: null,
          globDirectory: "dist/client",
          globPatterns: ["**/*.{js,css,ico,png,svg,woff,woff2}"],
        },
        devOptions: {
          enabled: true,
          type: "module",
          suppressWarnings: true,
        },
      }),
    ],
    build: {
      rolldownOptions: {
        checks: {
          moduleLevelDirective: false,
        },
        onwarn(warning, warn) {
          if (
            warning.code === "MODULE_LEVEL_DIRECTIVE" ||
            (typeof warning.message === "string" && warning.message.includes('"use client"'))
          ) {
            return;
          }
          warn(warning);
        },
      },
    },
  },
});
