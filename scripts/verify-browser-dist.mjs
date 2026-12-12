import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const distDir = path.resolve(repoRoot, process.argv[2] ?? "apps/desktop/dist");

function fail(message) {
  console.error(`[verify-browser-dist] FAIL: ${message}`);
  process.exit(1);
}

const indexHtml = path.join(distDir, "index.html");
if (!fs.existsSync(indexHtml) || fs.statSync(indexHtml).size === 0) {
  fail(`Missing or empty frontend entry: ${indexHtml}`);
}

const wasmJs = path.join(distDir, "wasm", "vanguard_browser_wasm.js");
const wasmBin = path.join(distDir, "wasm", "vanguard_browser_wasm_bg.wasm");

if (!fs.existsSync(wasmJs) || fs.statSync(wasmJs).size === 0) {
  fail(`Missing or empty WASM JS loader in Vite dist: ${wasmJs}`);
}
if (!fs.existsSync(wasmBin) || fs.statSync(wasmBin).size === 0) {
  fail(`Missing or empty WASM binary in Vite dist: ${wasmBin}`);
}

const jsPrefix = fs.readFileSync(wasmJs, "utf8").slice(0, 256).trimStart().toLowerCase();
if (jsPrefix.startsWith("<!doctype") || jsPrefix.startsWith("<html")) {
  fail(`WASM JS loader contains HTML fallback content: ${wasmJs}`);
}

const header = fs.readFileSync(wasmBin).subarray(0, 4);
if (
  header.length < 4 ||
  header[0] !== 0x00 ||
  header[1] !== 0x61 ||
  header[2] !== 0x73 ||
  header[3] !== 0x6d
) {
  fail(`WASM binary does not start with valid \\0asm magic bytes: ${wasmBin}`);
}

console.log(
  `[verify-browser-dist] PASS: dist verified at ${distDir}\n` +
    `  - ${wasmJs} (${fs.statSync(wasmJs).size} bytes)\n` +
    `  - ${wasmBin} (${fs.statSync(wasmBin).size} bytes)`
);
