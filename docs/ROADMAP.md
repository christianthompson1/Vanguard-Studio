# Vanguard Studio — Engineering Roadmap

## Phase 01 — Master Foundation (Current Scope)
- [x] Monorepo structure (`apps/desktop`, `crates/*`, `packages/*`, `docs/*`, `examples/*`).
- [x] Technology, compatibility, and license audit (`OPEN_SOURCE_TECHNOLOGY_AUDIT.md`).
- [x] Versioned Engine–Editor IPC protocol (`1.0.0`) in Rust (`vanguard-protocol`) and TypeScript (`@vanguard/editor-protocol`).
- [x] Vanguard Project & Scene schema (`vanguard.project/1.0`, `vanguard.scene/1.0`) with atomic save/recovery helpers.
- [x] Native Bevy `0.20.1` engine crate (`vanguard-engine` + `vanguard-rendering`) with 3D mesh, PBR material, perspective camera, directional/fill lighting, orbit controls, resize events, and stdio NDJSON IPC loop.
- [x] Tauri 2 (`2.13.0`) host (`src-tauri`) managing engine process lifecycle, atomic project persistence, and IPC forwarding.
- [x] Dark industrial React + TypeScript + Tailwind v4 desktop editor shell with honest connection state diagnostics.
- [x] GitHub Actions CI workflows for frontend and native Rust verification.

## Phase 02 — Embedded Viewport R&D, Asset Pipeline & Physics
- Evaluate native child-surface viewport tracking (Approach B on Windows/macOS) and fallback docked windowing on Linux Wayland.
- Implement `vanguard-assets` glTF 2.0 / GLB ingestion, KTX2 texture transcoding, and `meshoptimizer` LOD generation.
- Integrate `avian3d` (`0.8`) rigid-body physics, colliders, and debug wireframe gizmos inside `vanguard-physics`.
- Implement real gizmo manipulation (translate/rotate/scale) synchronized via command history and undo/redo stacks.

## Phase 03 — Graph Systems, Scripting & Advanced Rendering
- Implement Node Graph workspace (`@xyflow/react`) for visual scripting and material graphs.
- Implement Scripting workspace (`@codemirror/view`) for Vanguard script modules.
- Evaluate `bevy_solari` (`0.20+`) and `meshlet` pipelines behind hardware-capability feature gates.
- Evaluate `ocio-rs` (OpenColorIO) ACEScg color pipeline integration.

## Phase 04 — Characters, Sequencer & Production Export
- Animation graph editor, skeletal retargeting, IK solvers, and morph target controls.
- OpenTimelineIO (`.otio`) sequencer integration and camera track animation.
- Offline EXR image-sequence rendering (`exr`) and isolated media encoding via `ffmpeg-sidecar`.
