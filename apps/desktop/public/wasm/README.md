# Vanguard Bevy WebAssembly Output Directory

This directory is intentionally kept empty in source control so large compiled `.wasm` binaries are not committed to Git.

To generate the real Bevy 0.20.1 WebGL2 WebAssembly runtime here:

```bash
./apps/browser-preview/build-wasm.sh
```

That script compiles `vanguard-browser-wasm` (`apps/browser-preview`) for `wasm32-unknown-unknown` and outputs:
- `vanguard_browser_wasm.js`
- `vanguard_browser_wasm_bg.wasm`

Vite automatically serves files from `apps/desktop/public/wasm/` at `/wasm/...` during `npm run dev` and copies them into `apps/desktop/dist/wasm/` during `npm run build`.
