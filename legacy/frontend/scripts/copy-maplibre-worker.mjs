// MapLibre 6 loads its web worker from a file next to its ES module. Bundlers don't emit that
// file, so we serve a version-matched copy from /public and point MapLibre at it (see map-view.tsx).
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/maplibre", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre/maplibre-gl-worker.mjs");
console.log("Copied MapLibre worker → public/maplibre/");
