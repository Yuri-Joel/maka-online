import { defineConfig } from "tsup";
// O @maka/shared exporta TypeScript, por isso é incluído no bundle; o resto fica em node_modules.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  noExternal: [/^@maka\//],
});
