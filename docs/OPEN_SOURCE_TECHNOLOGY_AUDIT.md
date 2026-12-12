# Vanguard Studio — Open-Source Technology & License Audit

This audit records every open-source technology evaluated for Phase 01 and upcoming phases of Vanguard Studio. No unverified binaries are used, and no copyleft-encumbered dependencies are compiled into the core runtime without architectural isolation.

---

## 1. Core Desktop, Engine & Rendering Stack

### 1.1 Bevy Engine (`bevy`)
- **Official Repository**: `https://github.com/bevyengine/bevy`
- **Purpose**: Core Rust ECS, windowing, asset loading, PBR rendering, and scheduling foundation.
- **Version Evaluated**: `0.20.1` (released October 2026)
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Active; quarterly release cadence with large maintainer base.
- **Bevy / Rust Compatibility**: Native; requires Rust MSRV `1.97.1`.
- **Platform Compatibility**: Windows (DX12/Vulkan), Linux (Vulkan), macOS (Metal).
- **API Stability**: Pre-1.0 (`0.x`); breaking changes occur across minor versions (e.g., `0.15` required components, `0.19`/`0.20` window closing schedule & Solari updates). Mitigated by isolating Bevy behind `vanguard-engine` and `vanguard-rendering`.
- **Build Requirements**: Rust toolchain (`>= 1.97.1`), C linker; on Linux requires `libasound2-dev`, `libudev-dev`, `libwayland-dev` / `libx11-dev` for windowing/audio if enabled.
- **Known Limitations**: No built-in visual scene editor; official editor initiatives are early. Meshlets and Solari remain experimental/evolving.
- **Security Considerations**: Pure Rust core reduces memory-safety surface; dependency tree is large and requires `cargo-audit` in CI.
- **Approval**: **Approved for Prototype** | **Approved for Production (isolated behind Vanguard crates)**.

### 1.2 wgpu (`wgpu`)
- **Official Repository**: `https://github.com/gfx-rs/wgpu`
- **Purpose**: Cross-platform safe GPU abstraction (Vulkan, DirectX 12, Metal, WebGPU) used underneath Bevy.
- **Version Evaluated**: `30.x` (pinned transitively by Bevy `0.20.1`)
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Active (Mozilla / gfx-rs community).
- **Platform Compatibility**: Windows (DX12, Vulkan), Linux (Vulkan), macOS (Metal).
- **API Stability**: Rapidly evolving major versions; pinning through Bevy prevents version skew.
- **Known Limitations**: Hardware ray-tracing and mesh-shader extensions have varying backend parity across macOS Metal vs Vulkan/DX12.
- **Approval**: **Approved for Prototype (via Bevy)** | **Approved for Production**.

### 1.3 Bevy Solari (`bevy_solari`)
- **Official Repository**: `https://github.com/bevyengine/bevy` (crate `bevy_solari`)
- **Purpose**: Real-time path-traced / ray-traced direct and indirect global illumination research (ReSTIR DI/GI, denoising).
- **Version Evaluated**: `0.20.1`
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Active, experimental.
- **Known Limitations**: **Not equivalent to Unreal Engine Lumen.** Requires hardware ray-query GPU support, exhibits ReSTIR temporal convergence/shimmer constraints, and has limited material/alpha/foliage feature parity across platforms (especially Metal/older GPUs).
- **Approval**: **Not enabled in Phase 01 Prototype** | **Approved for Experimental R&D in Phase 03+**.

### 1.4 Bevy Meshlet Rendering (`bevy_pbr::meshlet`)
- **Official Repository**: `https://github.com/bevyengine/bevy`
- **Purpose**: Experimental GPU-driven cluster/meshlet virtual geometry pipeline.
- **Version Evaluated**: `0.20.1`
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Active, experimental.
- **Known Limitations**: **Not equivalent to Unreal Engine Nanite.** Preprocessing/simplification bottlenecks, deferred-only constraints, and incomplete feature parity with skinned/morph/transparent meshes.
- **Approval**: **Not enabled in Phase 01 Prototype** | **Approved for R&D in Phase 03+**.

### 1.5 meshoptimizer (`meshopt` / `meshopt-pure`)
- **Official Repository**: `https://github.com/zeux/meshoptimizer` (C++), `https://github.com/gwihlidal/meshopt-rs` / `https://crates.io/crates/meshopt-pure`
- **Purpose**: Vertex cache optimization, overdraw reduction, mesh simplification, meshlet generation, vertex/index compression.
- **Version Evaluated**: `meshopt` `0.4.x` / `meshopt-pure` `0.1.x`
- **License**: `MIT`
- **Maintenance Status**: Upstream C++ is mature and industry-standard; Rust ports/bindings vary in release cadence.
- **Build Requirements**: `meshopt` FFI requires a C++ compiler on target platforms; `meshopt-pure` avoids C++ build deps.
- **Approval**: **Evaluated — Deferred to Phase 02 Asset Pipeline**.

### 1.6 Tauri 2 (`tauri`, `@tauri-apps/api`, `@tauri-apps/cli`)
- **Official Repository**: `https://github.com/tauri-apps/tauri`
- **Purpose**: Native desktop shell hosting the React editor UI with Rust IPC, capability-based security, and child-process management.
- **Version Evaluated**: `2.13.0` (strictly matched Rust crate & npm package)
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Very active, production-ready.
- **Build Requirements**: WebView2 (Windows), WKWebView (macOS), WebKitGTK 4.1 (`libwebkit2gtk-4.1-dev` + `soup3` on Linux).
- **Security Considerations**: Tauri v2 capability ACLs (`src-tauri/capabilities/default.json`) block unpermitted IPC commands by default.
- **Approval**: **Approved for Prototype** | **Approved for Production**.

---

## 2. Physics

### 2.1 Avian 3D (`avian3d`)
- **Official Repository**: `https://github.com/Jondolf/avian`
- **Purpose**: Bevy-native ECS rigid-body physics, collision detection, joints, spatial queries, and debug rendering.
- **Version Evaluated**: `0.8` (compatible with Bevy `0.20`)
- **License**: `MIT OR Apache-2.0`
- **Maintenance Status**: Active, primary Bevy-native physics engine (successor to `bevy_xpbd`).
- **Known Limitations**: Vehicle, soft-body, and cloth physics are not turnkey AAA solutions out of the box and require Vanguard systems on top of solver primitives.
- **Approval**: **Approved (boundary stub in Phase 01, active integration in Phase 02)**.

---

## 3. 3D Assets, Textures & Interchange Formats

### 3.1 glTF 2.0 / GLB (`bevy_gltf` / `gltf`)
- **Official Repository**: `https://github.com/bevyengine/bevy` (`bevy_gltf`), `https://github.com/gltf-rs/gltf`
- **Purpose**: Primary runtime and interchange mesh, PBR material, hierarchy, camera, and skeletal animation format.
- **Version Evaluated**: `bevy_gltf` `0.20.1` / `gltf` `1.4.x`
- **License**: `MIT OR Apache-2.0`
- **Approval**: **Approved for Phase 01/02 Asset Pipeline**.

### 3.2 KTX2 & Basis Universal (`ktx2` / `basis-universal` via `bevy_image`)
- **Official Repository**: `https://github.com/BinomialLLC/basis_universal`, `https://github.com/KhronosGroup/KTX-Software`
- **Purpose**: GPU-compressed supercompressed textures (BC7, ASTC, ETC2) reducing VRAM usage and load times.
- **License**: `Apache-2.0` (Basis Universal & KTX2 Rust decoders `MIT OR Apache-2.0`)
- **Known Limitations**: C++ transcoder compilation (`basis-universal-sys`) adds native build toolchain requirements unless pure-Rust transcoding subsets are used.
- **Approval**: **Approved for Phase 02 Production Pipeline**.

### 3.3 OpenEXR (`exr`)
- **Official Repository**: `https://github.com/johannesvollmer/exrs`
- **Purpose**: Pure-Rust high-dynamic-range multi-layer EXR reading/writing for HDRIs, lightmaps, and offline render output.
- **Version Evaluated**: `1.73.x`
- **License**: `BSD-3-Clause`
- **Approval**: **Approved for Phase 02+ Rendering & Export**.

### 3.4 OpenUSD (`openusd` / `openusd-rs`)
- **Official Repository**: `https://github.com/mxpv/openusd`, `https://github.com/FloatyMonkey/openusd-rs`, `https://github.com/PixarAnimationStudios/OpenUSD`
- **Purpose**: Scene composition (`.usda`, `.usdc`, `.usdz`), layering, and studio interchange.
- **License**: Pure-Rust crates (`MIT` / `Apache-2.0`, with Pixar schema notices under `TOST-1.0`); official C++ OpenUSD is `TOST-1.0` (Tomorrow Open Source Technology License 1.0).
- **Known Limitations**: Rust OpenUSD implementations do not yet match full Pixar C++ OpenUSD Hydra/USDImaging completeness. C++ OpenUSD builds are heavy (~GB build artifacts).
- **Approval**: **Deferred — Evaluate in Phase 03+ via isolated interchange worker**.

---

## 4. Animation & Digital Humans

### 4.1 Bevy Animation (`bevy_animation`)
- **Official Repository**: `https://github.com/bevyengine/bevy`
- **Purpose**: Animation clips, `AnimationGraph` blending, bone transforms, morph target weights.
- **Version Evaluated**: `0.20.1`
- **License**: `MIT OR Apache-2.0`
- **Known Limitations**: Lacks built-in full-body IK solvers, retargeting pipelines, muscle/facial rig solvers, or strand hair/cloth simulation. **Does not provide MetaHuman-quality character pipelines out of the box**; Vanguard must build dedicated rigging, IK, and retargeting layers.
- **Approval**: **Approved as foundational runtime playback layer**.

---

## 5. Film, Color & Production Pipelines

### 5.1 FFmpeg (`ffmpeg-sidecar` vs `ffmpeg-next` / `ffmpeg-the-third`)
- **Official Repositories**: `https://github.com/nathanbauthor/ffmpeg-sidecar`, `https://github.com/FFmpeg/FFmpeg`
- **Purpose**: Video/audio encoding and muxing of rendered image sequences (strictly separate from 3D rendering).
- **License Analysis**:
  - `ffmpeg-next` / `ffmpeg-the-third` (`WTFPL` wrapper) links directly to `libav*`, causing the host binary to inherit FFmpeg's **LGPL-2.1+ or GPL-2+/GPL-3+** obligations.
  - `ffmpeg-sidecar` (`MIT`) invokes an external FFmpeg CLI binary via subprocess pipes, keeping Vanguard's core Rust binary permissively licensed. Distributing a bundled FFmpeg binary still requires compliance with that binary's LGPL/GPL build configuration.
- **Approval**: **Reject direct GPL-linked FFI (`ffmpeg-next` with GPL)** | **Approve `ffmpeg-sidecar` (external/LGPL-compliant binary architecture) for Phase 04**.

### 5.2 OpenColorIO (`ocio-rs`)
- **Official Repository**: `https://github.com/AcademySoftwareFoundation/OpenColorIO`, `https://crates.io/crates/ocio-rs`
- **Purpose**: ACEScg / AgX / scene-referred color management across viewport, textures, and offline exports.
- **License**: `BSD-3-Clause`
- **Build Requirements**: Requires C++ OpenColorIO library headers/build (`cmake`, C++17).
- **Approval**: **Approved for Phase 03/04 Color Pipeline (isolated behind feature flag)**.

### 5.3 OpenTimelineIO (`opentimelineio-bind`)
- **Official Repository**: `https://github.com/AcademySoftwareFoundation/OpenTimelineIO`
- **Purpose**: Editorial cut/sequencer interchange (`.otio`).
- **License**: `Apache-2.0`
- **Build Requirements**: C++ bindings; early Rust binding maturity.
- **Approval**: **Deferred to Phase 04 Sequencer**.

---

## 6. Editor UI, Graphs & Code Editing

### 6.1 React, TypeScript, Vite, Tailwind CSS
- **Versions**: `react@19.3.1`, `react-dom@19.3.1`, `typescript@7.0.2`, `vite@8.4.2`, `tailwindcss@4.3.5`, `@tailwindcss/vite@4.3.5`
- **Licenses**: `MIT`
- **Approval**: **Approved & Active in Phase 01**.

### 6.2 Lucide Icons (`lucide-react`)
- **Official Repository**: `https://github.com/lucide-icons/lucide`
- **Version**: `1.89.0`
- **License**: `ISC` (permissive)
- **Approval**: **Approved & Active in Phase 01**.

### 6.3 React Flow (`@xyflow/react`)
- **Official Repository**: `https://github.com/xyflow/xyflow`
- **Version Evaluated**: `13.0.3`
- **License**: `MIT` (core library; Pro examples are separate)
- **Approval**: **Approved for Phase 02/03 Visual Programming / Shader Node Graph**.

### 6.4 CodeMirror 6 (`@codemirror/view`, `@codemirror/state`)
- **Official Repository**: `https://github.com/codemirror/dev`
- **Version Evaluated**: `6.44.2`
- **License**: `MIT`
- **Approval**: **Approved for Phase 02/03 Scripting Workspace**.

### 6.5 `bevy_egui`
- **Official Repository**: `https://github.com/vladbat00/bevy_egui`
- **Purpose**: Lightweight in-viewport debug gizmo / stats overlays directly inside the Bevy render pass if needed.
- **License**: `MIT`
- **Approval**: **Evaluated — Optional for engine-side debug overlays only; NOT primary editor UI**.
