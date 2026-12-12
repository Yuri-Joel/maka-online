import { defineConfig } from "vitest/config";
// 15 s por teste: as caminhadas pelos mapas demoram ~2 s sozinhas e mais quando os pacotes correm em paralelo
export default defineConfig({ test: { include: ["test/**/*.test.ts"], testTimeout: 15000 } });
