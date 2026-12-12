import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const scriptPath = path.join(repoRoot, "scripts", "verify-browser-dist.mjs");

test("verify-browser-dist passes on valid JS + WASM dist and fails on HTML fallback or bad WASM magic", () => {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "vanguard-verify-dist-"));
  try {
    fs.writeFileSync(path.join(tmpDist, "index.html"), "<!doctype html><html></html>");
    fs.mkdirSync(path.join(tmpDist, "wasm"));
    fs.writeFileSync(
      path.join(tmpDist, "wasm", "vanguard_browser_wasm.js"),
      "export default function init() {}"
    );
    fs.writeFileSync(
      path.join(tmpDist, "wasm", "vanguard_browser_wasm_bg.wasm"),
      Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
    );

    const out = execFileSync(process.execPath, [scriptPath, tmpDist], {
      encoding: "utf8",
    });
    assert.match(out, /PASS/);

    // Corrupt JS loader with HTML fallback
    fs.writeFileSync(
      path.join(tmpDist, "wasm", "vanguard_browser_wasm.js"),
      "<!doctype html><html><body>oops</body></html>"
    );
    assert.throws(() =>
      execFileSync(process.execPath, [scriptPath, tmpDist], { stdio: "pipe" })
    );

    // Restore valid JS, corrupt WASM header
    fs.writeFileSync(
      path.join(tmpDist, "wasm", "vanguard_browser_wasm.js"),
      "export default function init() {}"
    );
    fs.writeFileSync(
      path.join(tmpDist, "wasm", "vanguard_browser_wasm_bg.wasm"),
      "<!doctype html>"
    );
    assert.throws(() =>
      execFileSync(process.execPath, [scriptPath, tmpDist], { stdio: "pipe" })
    );
  } finally {
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
});
