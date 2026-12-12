# Vanguard Studio — System Architecture

## 1. Product & Engineering Mandate

Vanguard Studio is a desktop-first 3D creation, game development, animation, world-building, and virtual production environment. Its architecture enforces strict separation between:

1. **Desktop Shell & Editor UI (`apps/desktop`)**: Tauri 2 native host + React 19 + TypeScript + Tailwind CSS v4. Responsible for workspace chrome, scene hierarchy, inspector, command routing, project management, and future node-graph / scripting tools.
2. **Browser Development Preview Host (`apps/browser-preview`)**: Second execution target (`vanguard-browser-wasm`) compiling the real Bevy `0.20.1` engine to `wasm32-unknown-unknown` (WebGL2 baseline) for Android tablet and browser inspection without modifying the desktop product architecture.
3. **Real-Time 3D Engine (`crates/vanguard-engine-core`, `crates/vanguard-engine`, `crates/vanguard-rendering`)**: Shared Rust engine core built on Bevy `0.20.1` and `wgpu` `30.x`. Native desktop uses `vanguard-engine` (`DefaultPlugins` + native GPU); browser preview uses `vanguard-browser-wasm` (`WebGL2` + `<canvas id="vanguard-bevy-canvas">`).
4. **Engine–Editor Protocol (`crates/vanguard-protocol`, `packages/editor-protocol`)**: Versioned (`1.0.0`), strongly-typed command/event contract. Native desktop serializes NDJSON over `stdin`/`stdout`; browser preview bridges the exact same envelopes via `wasm-bindgen`. React never owns Bevy's internal ECS `World`.
5. **Vanguard Project & Scene Format (`crates/vanguard-project`, `crates/vanguard-scene`)**: Vanguard-owned, versioned JSON schema (`vanguard.project/1.0`, `vanguard.scene/1.0`) with stable UUID entity identifiers, portable relative asset paths, atomic disk saves on desktop, and IndexedDB persistence + JSON import/export in browser preview.

---

## 2. Repository Structure

```text
vanguard-studio/
├── apps/
│   ├── desktop/
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   ├── public/wasm/              # Generated wasm-bindgen JS/WASM bundle (uncommitted)
│   │   ├── src/
│   │   │   ├── app/                  # Application shell & root state provider
│   │   │   ├── components/           # Reusable industrial UI primitives
│   │   │   ├── panels/               # Hierarchy, Inspector, Console/Problems
│   │   │   ├── services/             # Tauri IPC, WASM bridge, IndexedDB store, GPU probes
│   │   │   ├── viewport/             # Native host & Bevy WASM canvas viewport surface
│   │   │   └── workspaces/           # Modular workspace layouts (Scene, Nodes planned, Script planned)
│   │   └── src-tauri/                # Tauri 2 native Rust host & engine process supervisor
│   └── browser-preview/              # Bevy 0.20.1 WebGL2 WASM crate, build script, Cloud Run server
├── crates/
│   ├── vanguard-protocol/            # Versioned EditorCommand / EngineEvent Rust types & validation
│   ├── vanguard-project/             # Vanguard Project & Scene format, atomic save/load, recovery
│   ├── vanguard-scene/               # Scene document model, hierarchy validation & diffing
│   ├── vanguard-rendering/           # Bevy 0.20 PBR scene assembly, picking, touch/mouse orbit, gizmos
│   ├── vanguard-engine-core/         # Shared Bevy ECS command processor & snapshot emitter
│   ├── vanguard-engine/              # Native Bevy binary with stdio NDJSON IPC loop & render loop
│   ├── vanguard-assets/              # Phase 01 asset reference descriptors (glTF/KTX2 pipeline target)
│   └── vanguard-physics/             # Phase 01 physics integration boundary (Avian 3D target)
├── packages/
│   ├── editor-protocol/              # Canonical TypeScript protocol schema, runtime validator & types
│   └── editor-ui/                    # Shared dark-industrial UI primitives & design tokens
├── examples/
│   └── foundation-scene/             # Reference Vanguard project (.vgproj + scene.vgscene)
├── docs/
│   ├── ARCHITECTURE.md
│   ├── OPEN_SOURCE_TECHNOLOGY_AUDIT.md
│   ├── VIEWPORT_INTEGRATION.md
│   ├── BUILD_AND_TESTING.md
│   └── ROADMAP.md
├── scripts/
│   └── verify-browser-dist.mjs       # Validates Vite dist contains non-HTML JS loader & \0asm binary
├── tests/                            # Protocol, static server MIME/404, and dist verification tests
├── .github/workflows/                # Cloud CI for Frontend, Rust, Tauri native, and WASM build
├── Cargo.toml                        # Rust workspace manifest
├── package.json                      # npm workspace root (dev/build/lint/test on port 3000)
├── LICENSE
└── README.md
```

---

## 3. Pinned Stack & Compatibility Rationale

| Layer | Technology | Pinned Version | Rationale |
| :--- | :--- | :--- | :--- |
| **Desktop Host** | Tauri | `2.13.0` | Stable v2 capabilities model, native OS windowing, sidecar/child process management, small binary footprint. |
| **Rust Toolchain** | Rust (`stable`) | `>= 1.97.1` | Required MSRV for Bevy `0.20.1`. Verified available via `dtolnay/rust-toolchain@stable`. |
| **3D Engine** | Bevy | `0.20.1` | Modern required-component ECS (`Mesh3d`, `Camera3d`, `DirectionalLight`), `wgpu` 30.x backend, updated Solari & meshlet infrastructure. |
| **Physics Target** | Avian 3D | `0.8` | Bevy-native ECS physics (`avian3d` 0.8 explicitly targets Bevy 0.20). Deferred to Phase 02 execution after viewport & scene round-trip validation. |
| **UI Runtime** | React / React DOM | `19.3.1` | Current stable React with clean TypeScript 7.0 integration and fast Vite 8 bundling. |
| **Build Tool** | Vite | `8.4.2` | Fast ESM dev server bound to `0.0.0.0:3000` for both Tauri dev and cloud browser inspection. |
| **Language** | TypeScript | `7.0.2` | Strict type checking across editor shell and `editor-protocol`. |
| **Styling** | Tailwind CSS | `4.3.5` | `@tailwindcss/vite` v4 pipeline for compact dark-industrial desktop panels. |
| **Package Manager** | npm | `10.x` | Single workspace package manager (`npm workspaces`), matching Node 22 and AI Studio cloud build constraints. |

---

## 4. Architectural Boundaries & Safety Invariants

1. **No Direct ECS Mutation**: React sends validated `EditorCommand` payloads with a `protocolVersion` and unique `requestId`. The Bevy engine validates each command, mutates its ECS world on the main engine loop, and emits `command.completed` / `command.failed` + updated `scene.snapshot`.
2. **Process & Crash Isolation**: Running `vanguard-engine` as a child process supervised by `src-tauri` guarantees that a GPU driver reset or Bevy panic cannot crash the editor UI or lose unsaved project documents.
3. **Authenticated Local IPC**: Commands travel exclusively over private OS anonymous pipes (`stdin`/`stdout`) inherited by the child process. No unauthenticated local HTTP/WebSocket server is exposed on `localhost` or `0.0.0.0`.
4. **Bounded Queues & Explicit Failure**: IPC channels use bounded `mpsc` queues (`capacity = 256`). Full queues or malformed messages return explicit structured errors rather than silently dropping commands.
5. **Atomic Project Persistence**: Saving writes to `<target>.tmp.<uuid>`, flushes to disk (`sync_all`), backs up any existing file to `.vgbackup`, and performs an atomic rename so a crash mid-save cannot corrupt the user's project.
