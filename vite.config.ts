import { defineConfig } from "vite";
import { resolve } from "node:path";

// base relativa: le estensioni funzionano da qualsiasi sottocartella dell'hosting
export default defineConfig({
  base: "./",
  // versione mostrata nella pagina: data e ora della build (ora italiana)
  define: {
    __BUILD__: JSON.stringify(new Date().toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" })),
  },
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
