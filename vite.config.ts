import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Two pages: the game (index.html) and the about page (about.html).
export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        about: fileURLToPath(new URL("./about.html", import.meta.url)),
      },
    },
  },
});
