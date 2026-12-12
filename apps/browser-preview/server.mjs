import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, "../desktop/dist");
const DEFAULT_PORT = Number.parseInt(process.env.PORT ?? "8080", 10);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".wgsl": "text/plain; charset=utf-8",
  ".gltf": "model/gltf+json",
  ".glb": "model/gltf-binary",
};

const ASSET_PREFIXES = ["/wasm/", "/assets/", "/examples/"];

export function isStaticAssetPath(urlPathname) {
  if (ASSET_PREFIXES.some((prefix) => urlPathname === prefix.slice(0, -1) || urlPathname.startsWith(prefix))) {
    return true;
  }
  const ext = path.posix.extname(urlPathname).toLowerCase();
  return ext !== "" && ext !== ".html";
}

export function resolveSafeDistPath(distDir, rawUrl) {
  const rawPathname = (rawUrl ?? "/").split("?")[0] ?? "/";
  if (rawPathname.includes("\0")) {
    return { errorStatus: 400, pathname: rawPathname, filePath: null };
  }
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return { errorStatus: 400, pathname: rawPathname, filePath: null };
  }
  if (decoded.includes("\0") || decoded.includes("\\")) {
    return { errorStatus: 403, pathname: decoded, filePath: null };
  }
  const segments = decoded.split("/");
  if (segments.some((seg) => seg === "..")) {
    return { errorStatus: 403, pathname: decoded, filePath: null };
  }

  const normalized = path.posix.normalize(decoded.startsWith("/") ? decoded : `/${decoded}`);
  const relative = normalized === "/" ? "index.html" : normalized.slice(1);
  const resolvedDist = path.resolve(distDir);
  const candidate = path.resolve(resolvedDist, relative);

  if (candidate !== resolvedDist && !candidate.startsWith(resolvedDist + path.sep)) {
    return { errorStatus: 403, pathname: normalized, filePath: null };
  }
  return { errorStatus: null, pathname: normalized, filePath: candidate };
}

export function createPreviewServer({ distDir = DEFAULT_DIST_DIR } = {}) {
  const resolvedDistDir = path.resolve(distDir);

  return http.createServer((req, res) => {
    const method = (req.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }

    const resolved = resolveSafeDistPath(resolvedDistDir, req.url ?? "/");
    if (resolved.errorStatus || !resolved.filePath) {
      res.writeHead(resolved.errorStatus ?? 403, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify({ error: "Invalid or forbidden path" }));
      return;
    }

    let targetFile = resolved.filePath;
    const isAsset = isStaticAssetPath(resolved.pathname);

    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      if (isAsset) {
        res.writeHead(404, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        });
        if (method === "GET") {
          res.end(
            JSON.stringify({
              error: `Static asset not found: ${resolved.pathname}`,
            })
          );
        } else {
          res.end();
        }
        return;
      }

      // Only non-asset application routes fall back to index.html
      targetFile = path.join(resolvedDistDir, "index.html");
    }

    if (!fs.existsSync(targetFile)) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Frontend dist/index.html missing. Run npm run build first." }));
      return;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const mime = MIME_TYPES[ext] ?? "application/octet-stream";

    res.writeHead(200, {
      "Content-Type": mime,
      "Cache-Control":
        ext === ".html" ? "no-cache" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });

    if (method === "HEAD") {
      res.end();
      return;
    }

    fs.createReadStream(targetFile).pipe(res);
  });
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const server = createPreviewServer({ distDir: DEFAULT_DIST_DIR });
  server.listen(DEFAULT_PORT, "0.0.0.0", () => {
    console.log(
      `Vanguard Browser Preview server listening on http://0.0.0.0:${DEFAULT_PORT} (dist: ${DEFAULT_DIST_DIR})`
    );
  });
}
