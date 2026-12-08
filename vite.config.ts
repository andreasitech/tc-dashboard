import { defineConfig } from "vite";

// base relativa: l'estensione funziona da qualsiasi sottocartella dell'hosting
export default defineConfig({
  base: "./",
  server: { port: 5173 },
});
