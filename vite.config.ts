import { defineConfig } from "vite";
import { resolve } from "node:path";

// base relativa: le estensioni funzionano da qualsiasi sottocartella dell'hosting
export default defineConfig({
  base: "./",
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        dashboard: resolve(__dirname, "index.html"),
        cronoprogramma: resolve(__dirname, "cronoprogramma/index.html"),
      },
    },
  },
});
