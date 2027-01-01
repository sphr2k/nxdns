import { cloudflare } from "@cloudflare/vite-plugin";
import locales from "@react-aria/optimize-locales-plugin";
import macros from "unplugin-parcel-macros";
import type { UserConfig } from "vite-plus";

/** Everything that a Worker with the Common Shell needs to build, and to run in `cf dev`. */
export const workerApp = (): UserConfig => ({
  // The style macros of React Spectrum have to run before everything else.
  // The shell speaks English, so the other translations of React Spectrum stay out.
  plugins: [macros.vite(), { ...locales.vite({ locales: ["en-US"] }), enforce: "pre" }, cloudflare()],
  build: {
    // React Spectrum needs its styles in one file, as their order counts, and Lightning CSS to merge them.
    cssCodeSplit: false,
    cssMinify: "lightningcss",
  },
  // The search for dependencies fails at the import attributes of the macros. What is CommonJS has to be named then.
  optimizeDeps: {
    noDiscovery: true,
    include: [
      "react",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "react-dom",
      "react-dom/client",
      "react-aria-components",
      "@tanstack/react-query",
      "@tanstack/react-router",
      "use-sync-external-store/shim",
    ],
  },
  // React has this hook itself. The package is CommonJS.
  resolve: { alias: [{ find: /^use-sync-external-store\/shim(?:\/index\.js)?$/, replacement: "react" }] },
});
