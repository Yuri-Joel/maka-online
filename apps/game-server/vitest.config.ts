import { defineConfig } from "vitest/config";

/** Testes com medição do tempo do tick (carga): correm no fim, um ficheiro de cada vez, para não haver contenção de CPU. */
const LOAD = ["test/police.test.ts", "test/squads.test.ts", "test/throw-soak.test.ts", "test/crowd.test.ts", "test/quickplay.test.ts", "test/maps-soak.test.ts"];

export default defineConfig({
  test: {
    testTimeout: 15000,
    projects: [
      { extends: true, test: { name: "unidade", include: ["test/**/*.test.ts"], exclude: LOAD, sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: "carga", include: LOAD, fileParallelism: false, sequence: { groupOrder: 2 } } },
    ],
  },
});
