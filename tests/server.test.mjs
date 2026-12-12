import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createPreviewServer, resolveSafeDistPath } from "../apps/browser-preview/server.mjs";

function makeTempDist({ includeWasm = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vanguard-dist-test-"));
  fs.writeFileSync(
    path.join(dir, "index.html"),
    "<!doctype html><html><body>Vanguard App</body></html>",
    "utf8"
  );
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "assets", "app.js"),
    "console.log('vanguard');",
    "utf8"
  );
  if (includeWasm) {
    fs.mkdirSync(path.join(dir, "wasm"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "wasm", "vanguard_browser_wasm.js"),
      "export default async function init() {}",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "wasm", "vanguard_browser_wasm_bg.wasm"),
      Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
    );
  }
  return dir;
}

async function withServer(distDir, fn) {
  const server = createPreviewServer({ distDir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("static server serves real JS and WASM with exact MIME types and 404s on missing assets", async () => {
  const distDir = makeTempDist({ includeWasm: true });
  try {
    await withServer(distDir, async (baseUrl) => {
      // Real JS loader
      const jsRes = await fetch(`${baseUrl}/wasm/vanguard_browser_wasm.js`);
      assert.equal(jsRes.status, 200);
      assert.match(jsRes.headers.get("content-type") ?? "", /^application\/javascript/);
      const jsBody = await jsRes.text();
      assert.ok(!jsBody.includes("<!doctype html>"));
      assert.match(jsBody, /export default/);

      // Real WASM binary
      const wasmRes = await fetch(`${baseUrl}/wasm/vanguard_browser_wasm_bg.wasm`);
      assert.equal(wasmRes.status, 200);
      assert.equal(wasmRes.headers.get("content-type"), "application/wasm");
      const wasmBytes = new Uint8Array(await wasmRes.arrayBuffer());
      assert.deepEqual([...wasmBytes.slice(0, 4)], [0x00, 0x61, 0x73, 0x6d]);

      // Missing WASM returns 404, never index.html
      const missingWasm = await fetch(`${baseUrl}/wasm/missing.wasm`);
      assert.equal(missingWasm.status, 404);
      const missingWasmText = await missingWasm.text();
      assert.ok(!missingWasmText.includes("<!doctype html>"));

      // Missing JS module outside /wasm returns 404, never index.html
      const missingJs = await fetch(`${baseUrl}/assets/missing-chunk.js`);
      assert.equal(missingJs.status, 404);
      const missingJsText = await missingJs.text();
      assert.ok(!missingJsText.includes("<!doctype html>"));

      // Arbitrary asset extension returns 404, never index.html
      const missingMjs = await fetch(`${baseUrl}/unknown/module.mjs`);
      assert.equal(missingMjs.status, 404);

      // SPA route falls back to index.html
      const spaRoute = await fetch(`${baseUrl}/workspace/scene`);
      assert.equal(spaRoute.status, 200);
      assert.match(spaRoute.headers.get("content-type") ?? "", /^text\/html/);
      assert.match(await spaRoute.text(), /Vanguard App/);

      // Path traversal rejected (direct resolver + raw HTTP request bypassing WHATWG URL normalization)
      const resolvedTraversal = resolveSafeDistPath(distDir, "/%2e%2e/package.json");
      assert.equal(resolvedTraversal.errorStatus, 403);
      const port = Number(new URL(baseUrl).port);
      const rawStatus = await new Promise((resolve, reject) => {
        const req = http.request(
          { host: "127.0.0.1", port, path: "/%2e%2e/package.json", method: "GET" },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          }
        );
        req.on("error", reject);
        req.end();
      });
      assert.equal(rawStatus, 403);
    });
  } finally {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
});

test("static server never returns index.html for /wasm/vanguard_browser_wasm.js when WASM is absent", async () => {
  const distDir = makeTempDist({ includeWasm: false });
  try {
    await withServer(distDir, async (baseUrl) => {
      const loaderRes = await fetch(`${baseUrl}/wasm/vanguard_browser_wasm.js`);
      assert.equal(loaderRes.status, 404);
      const body = await loaderRes.text();
      assert.ok(!body.includes("<!doctype html>"));

      const binRes = await fetch(`${baseUrl}/wasm/vanguard_browser_wasm_bg.wasm`);
      assert.equal(binRes.status, 404);
    });
  } finally {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
});
