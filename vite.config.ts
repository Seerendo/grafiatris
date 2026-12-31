import { defineConfig, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

/** The embedded database is ready before the development server answers. */
function databaseFirst(): Plugin {
  return {
    name: "grafiatris:database-first",
    apply: "serve",
    async configureServer(server) {
      const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
        ensureDbReady: () => Promise<void>;
      };
      await mod.ensureDbReady();
    },
  };
}

export default defineConfig(({ command }) => ({
  server: { host: "127.0.0.1", port: 8090, strictPort: true },
  resolve: { tsconfigPaths: true },
  plugins: [
    databaseFirst(),
    tailwindcss(),
    tanstackStart(),
    ...(command === "build"
      ? // PGlite reads its files next to its own module: traced, and not bundled.
        [nitro({ preset: "node-server", traceDeps: ["@electric-sql/pglite*"] })]
      : []),
    viteReact(),
  ],
}));
