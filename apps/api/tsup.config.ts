import { defineConfig } from "tsup";

// Bundles the API into dist/. Code from @minispot/shared is inlined; packages
// from node_modules stay external and are installed on the server.
export default defineConfig({
  entry: ["src/server.ts", "src/scripts/cleanup-sessions.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  sourcemap: true,
  clean: true,
  noExternal: ["@minispot/shared"],
});
