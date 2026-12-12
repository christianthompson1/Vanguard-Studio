# Vanguard Studio

**Vanguard Studio** is a desktop-first 3D creation, game development, animation, world-building, and virtual production environment built on **Tauri 2**, **React**, **TypeScript**, **Rust**, and **Bevy (`0.20.1`)**.

## Phase 01 Foundation Status

This repository establishes the Phase 01 engineering foundation:

- **Desktop Shell (`apps/desktop`)**: Tauri `2.13.0` native host + React `19.3.1` + TypeScript `7.0.2` + Tailwind CSS `4.3.5` dark industrial editor layout.
- **Native 3D Engine (`crates/vanguard-engine`, `crates/vanguard-rendering`)**: Bevy `0.20.1` (`wgpu` `30.x`) native PBR scene renderer with orbit camera, mesh/material/lighting entities, resize reporting, and `stdin`/`stdout` NDJSON IPC command execution.
- **Typed Protocol (`crates/vanguard-protocol`, `packages/editor-protocol`)**: Versioned (`1.0.0`) command and event contract ensuring React never accesses Bevy ECS memory directly.
- **Vanguard Project Format (`crates/vanguard-project`, `crates/vanguard-scene`)**: Versioned project/scene schema with portable asset references and atomic save/backup semantics.
- **Viewport Status**: In Phase 01, the Bevy renderer runs in a **separate native OS window** supervised by Tauri over private stdio pipes (Approach C). In a browser-only preview (such as AI Studio Web Preview), the editor explicitly displays the disconnected native-host state rather than simulating a fake 3D viewport.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System boundaries, repository layout, pinned versions
- [`docs/VIEWPORT_INTEGRATION.md`](docs/VIEWPORT_INTEGRATION.md) — Tauri 2 / Bevy integration analysis (Approaches A–E)
- [`docs/OPEN_SOURCE_TECHNOLOGY_AUDIT.md`](docs/OPEN_SOURCE_TECHNOLOGY_AUDIT.md) — Library & license audit
- [`docs/BUILD_AND_TESTING.md`](docs/BUILD_AND_TESTING.md) — Windows/Linux/macOS build requirements & cloud workflows
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Multi-phase engineering plan

## Quick Commands

```bash
# Frontend & protocol validation (Node 22 + npm 10)
npm install
npm run typecheck
npm run lint
npm run build
npm run dev        # Serves editor UI on http://0.0.0.0:3000

# Rust workspace validation (requires Rust >= 1.97.1 & OS Tauri/Bevy system libs)
cargo test --workspace
cargo build -p vanguard-engine
```
