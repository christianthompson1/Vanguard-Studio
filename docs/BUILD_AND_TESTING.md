# Vanguard Studio — Build, Platform Strategy & Testing

## 1. Desktop Platform Requirements

| OS | Graphics Backend (`wgpu`) | Minimum GPU Requirement | Native Build & Runtime Dependencies | Packaging Target |
| :--- | :--- | :--- | :--- | :--- |
| **Windows 10/11 (x64)** | DirectX 12 (primary), Vulkan 1.2+ | DX12 Feature Level 12_0 / Vulkan 1.2 capable GPU | MSVC Build Tools (2022+), WebView2 Runtime (preinstalled on Win11) | `.msi` / `.exe` (NSIS) |
| **Linux (x64)** | Vulkan 1.2+ | Vulkan 1.2 capable driver (Mesa RADV/ANV or proprietary NVIDIA) | `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libxdo-dev`, `libssl-dev`, `libasound2-dev`, `libudev-dev`, `libx11-dev`, `libwayland-dev` | `.deb`, `.AppImage`, `.rpm` |
| **macOS (arm64 / x64)** | Metal | Apple Silicon (M1+) or Metal 2.2+ GPU | Xcode Command Line Tools, WKWebView (system), macOS 12+ | `.app` / `.dmg` |

**Note on Platform Validation**: Support for an operating system is only claimed once a CI build (`cargo check` / `cargo test` / `tauri build`) has succeeded on that runner.

---

## 2. Environment Separation: Cloud AI Studio vs Native Desktop

| Capability | AI Studio / Browser Preview | GitHub Actions CI | Local Native Desktop |
| :--- | :---: | :---: | :---: |
| React + TypeScript + Tailwind UI | **Yes** (`npm run dev` on `:3000`) | **Yes** (`npm run build`, `lint`, `typecheck`) | **Yes** |
| Protocol & Project Schema Validation | **Yes** (`packages/editor-protocol`) | **Yes** (Rust + TS tests) | **Yes** |
| **Rust Workspace & Native Engine** | No (`rustc`/`cargo` absent in sandbox) | **Yes** (Ubuntu/Windows/macOS runners) | **Yes** |
| **Bevy WebGL2 WASM Build (`vanguard-browser-wasm`)** | No (`rustc` absent in sandbox) | **Yes** (`wasm-build` job) | **Yes** (`./apps/browser-preview/build-wasm.sh`) |
| **Tauri 2 Native Window & Bevy 3D Rendering** | **No** (no desktop display/GPU) | Build artifact verification | **Yes** (live native GPU) |

---

## 3. Local & Cloud Commands

### Frontend & Protocol (Node 22 + npm 10)
```bash
npm install
npm run typecheck
npm run lint
npm run build
npm run dev        # Starts Vite dev server on 0.0.0.0:3000
```

### Rust Workspace & Native Engine (Requires Rust >= 1.97.1)
```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets
cargo test --workspace
cargo build -p vanguard-engine
```

### Bevy WebGL2 WebAssembly Browser Preview (Requires `wasm32-unknown-unknown` + `wasm-bindgen-cli`)
```bash
rustup target add wasm32-unknown-unknown
./apps/browser-preview/build-wasm.sh
# Outputs vanguard_browser_wasm.js and vanguard_browser_wasm_bg.wasm into apps/desktop/public/wasm/
npm run dev
```

### Full Tauri Desktop App (Requires Rust + OS WebView deps)
```bash
# Build engine binary so Tauri can locate/spawn it during dev or bundling
cargo build -p vanguard-engine
npm run tauri dev --workspace=@vanguard/desktop
```

### Cloud Run Browser Preview Container
`apps/browser-preview/Dockerfile` builds the real Bevy WebGL2 WASM engine in stage 1 (`rust:1.97-bookworm`), builds the Vite frontend + verifies `dist/wasm/` in stage 2 (`node:22-bookworm-slim`), and runs the static Node server (`apps/browser-preview/server.mjs`) in stage 3.

```bash
# Build container locally
docker build -f apps/browser-preview/Dockerfile -t vanguard-browser-preview .
docker run -p 8080:8080 vanguard-browser-preview

# Deploy directly to Google Cloud Run (requires gcloud CLI + GCP project with Cloud Run & Artifact Registry enabled)
# Note: Cloud Run has a monthly free tier, but GCP requires an active billing account on the project.
gcloud run deploy vanguard-browser-preview \
  --source . \
  --dockerfile apps/browser-preview/Dockerfile \
  --region europe-west2 \
  --allow-unauthenticated
```

Or using `npm run build` + verified WASM artifacts:
```bash
./apps/browser-preview/build-wasm.sh
npm run build
node scripts/verify-browser-dist.mjs apps/desktop/dist
node apps/browser-preview/server.mjs   # Serves dist + /wasm/*.wasm on :8080
```

---

## 4. Continuous Integration (`.github/workflows/ci.yml`)

GitHub Actions automates:
1. **Frontend Validation (`frontend-and-protocol`)**: `npm install`, TypeScript check, ESLint, Vite production build, and Node unit tests (`protocol.test.mjs`, `server.test.mjs`, `verify-dist.test.mjs`).
2. **Rust Workspace Validation (`rust-and-native`)**: `cargo fmt --check`, `cargo test` for protocol/scene/project crates, `cargo check -p vanguard-engine-core -p vanguard-browser-wasm`, and native `vanguard-engine` + `vanguard-desktop-host` verification on Ubuntu/Windows/macOS runners.
3. **Bevy WebGL2 WASM Build (`wasm-build`)**: Compiles `vanguard-browser-wasm` for `wasm32-unknown-unknown`, installs matching `wasm-bindgen-cli`, generates JS/WASM into `apps/desktop/public/wasm`, runs `npm run build`, verifies `dist/wasm/` via `scripts/verify-browser-dist.mjs`, and uploads the deployable `vanguard-browser-preview-dist` bundle.

---

## 5. Troubleshooting Missing WASM Assets

- **Symptom**: Browser diagnostic shows `HTTP 404` or `SPA HTML fallback returned` for `/wasm/vanguard_browser_wasm.js`.
  - **Cause**: `apps/desktop/public/wasm/` has not been populated by `./apps/browser-preview/build-wasm.sh` (or CI `wasm-build`) before running `vite` / `vite build`.
  - **Fix**: Run `./apps/browser-preview/build-wasm.sh` on a machine with Rust (`wasm32-unknown-unknown`) + matching `wasm-bindgen-cli`, or deploy using `apps/browser-preview/Dockerfile` / CI `vanguard-browser-preview-dist` artifact. Both Vite dev middleware and `apps/browser-preview/server.mjs` explicitly return HTTP `404` JSON instead of `index.html` when static assets are missing.

