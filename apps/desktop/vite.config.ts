import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

function preventMissingAssetSpaFallback(): Plugin {
  const attachMiddleware = (
    middlewares: {
      use: (
        fn: (
          req: { url?: string },
          res: {
            statusCode: number;
            setHeader: (name: string, value: string) => void;
            end: (body: string) => void;
          },
          next: () => void
        ) => void
      ) => void;
    },
    rootDir: string
  ) => {
    middlewares.use((req, res, next) => {
      const cleanUrl = (req.url ?? "/").split("?")[0] ?? "/";
      if (cleanUrl.startsWith("/wasm/") || cleanUrl.startsWith("/examples/")) {
        const rel = cleanUrl.slice(1);
        const candidate = path.resolve(rootDir, rel);
        if (!candidate.startsWith(rootDir + path.sep) || !fs.existsSync(candidate)) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              error: `Asset not found in ${path.basename(rootDir)}: ${cleanUrl}`,
            })
          );
          return;
        }
        if (cleanUrl.endsWith(".wasm")) {
          res.setHeader("Content-Type", "application/wasm");
        }
      }
      next();
    });
  };

  return {
    name: "vanguard-no-missing-asset-spa-fallback",
    configureServer(server) {
      attachMiddleware(
        server.middlewares,
        path.resolve(import.meta.dirname, "public")
      );
    },
    configurePreviewServer(server) {
      attachMiddleware(
        server.middlewares,
        path.resolve(import.meta.dirname, "dist")
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preventMissingAssetSpaFallback()],
  resolve: {
    alias: {
      "@vanguard/editor-protocol": path.resolve(
        import.meta.dirname,
        "../../packages/editor-protocol/src/index.ts"
      ),
      "@vanguard/editor-ui": path.resolve(
        import.meta.dirname,
        "../../packages/editor-ui/src/index.tsx"
      ),
    },
  },
  clearScreen: false,
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
});
