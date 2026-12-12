# Tauri 2 & Bevy Viewport Integration Analysis

## 1. The Core Architectural Problem

Tauri 2 (`wry` + `tao`) owns a native desktop window containing an OS WebView (WebView2 on Windows, WKWebView on macOS, WebKitGTK 4.1 on Linux) and runs the desktop event loop. Bevy (`winit` + `wgpu`) expects to own its own `winit` event loop, window surface, and GPU swapchain.

Putting both crates in one `Cargo.toml` does not unify their rendering surfaces or event loops.

---

## 2. Evaluation of Integration Architectures (A–E)

### Approach A: Single-Process Shared Window (Bevy owns window, WebView overlaid)
Bevy runs `WinitPlugin` on the main thread and attempts to attach `wry::WebView` as a child view inside Bevy's window.
- **Cross-Platform**: Weak. `winit` and `tao` duplicate windowing abstractions; `wry` requires `tao`/platform handle plumbing that breaks under Wayland and macOS `NSWindow` responder chains.
- **Input/Focus**: Severe conflicts over keyboard shortcuts and pointer capture.
- **Crash Isolation**: None — a GPU panic kills the UI and unsaved editor state.

### Approach B: Child Native Window Embedded Inside Tauri (`raw_window_handle`)
Tauri owns the main window; Bevy's `WinitPlugin` is disabled and Bevy creates a `wgpu::Surface` targeting a child native window/view positioned over a DOM placeholder rect.
- **Windows**: Feasible via Win32 `WS_CHILD` HWND, though resize flicker and DPI scaling offsets require careful `SetWindowPos` hooks.
- **macOS**: Feasible via child `NSView` (`MTKView`), requires main-thread AppKit synchronization.
- **Linux (X11 / Wayland)**: **High risk / unstable.** WebKitGTK 4.1 on Wayland does not reliably allow transparent webviews or z-ordered native Vulkan subsurfaces to clip and receive pointer events cleanly across compositors (GNOME Mutter, KDE KWin, wlroots).
- **Verdict**: Viable target for **Phase 02/03** via OS-specific child-surface adapters, NOT reliable enough to falsely claim universal Linux/Wayland stability on Day 1.

### Approach C: Separate Native Bevy Process + Authenticated Local Process IPC (**Selected for Phase 01**)
Tauri 2 runs as the editor shell and spawns `vanguard-engine` (Bevy `0.20.1`) as a managed child process communicating via **private OS `stdin`/`stdout` NDJSON pipes**.
- **Windows / Linux / macOS**: High compatibility. Bevy uses its native `WinitPlugin` + `wgpu` backend (DX12 / Vulkan / Metal) with zero compositor hacks.
- **GPU Performance & Frame Latency**: Full native GPU swapchain performance, zero webview compositing overhead, zero CPU texture readback.
- **Input, High-DPI, Multi-Monitor, Resizing**: Handled natively by Bevy/winit (`WindowResized` events emitted back over IPC) and OS window managers.
- **Memory & Threading**: Clean process boundary; Bevy's multi-threaded ECS task pools never contend with WebView JS threads.
- **Crash Isolation**: **Complete.** If Bevy panics or hits a GPU driver error, `src-tauri` catches the non-zero exit, reports `engine.status = "failed"` to React, and preserves the editor state and project document.
- **Security**: Uses inherited anonymous OS pipes (`stdin`/`stdout`) rather than an open local TCP/WebSocket server, eliminating unauthenticated localhost network exposure.
- **Trade-off**: The 3D viewport renders in a **separate native Bevy OS window** rather than inside the React DOM frame.

### Approach D: Offscreen GPU Texture Transfer / Frame Readback to WebView
Bevy renders offscreen to a `wgpu::Texture` and transfers pixels or OS GPU handles (DXGI / IOSurface / DMA-BUF) into the React UI (`<canvas>` / WebGPU / WebView).
- **CPU Readback**: Unacceptable latency and memory bandwidth at 1440p/4K 60–120fps.
- **Zero-Copy Shared Texture**: Requires unsafe per-OS GPU/WebView interop not exposed in public Tauri 2 APIs; high maintenance burden.

### Approach E: Bevy Compiled to WASM / WebGPU Inside WebView
Compiling Bevy to `wasm32` inside Tauri's WebView.
- **Verdict**: Rejected. Sacrifices native multi-threading, native filesystem/shader tooling, `wgpu` desktop GPU features (mesh shaders, ray queries for future Solari), and native C/C++ pipeline libraries (Avian/OpenEXR/OCIO).

---

## 3. Evaluation Matrix

| Criterion | A: Bevy-Owned + wry | B: Embedded Child Handle | **C: Managed Process + Pipe IPC (Phase 01)** | D: GPU Texture Bridge | E: WASM in WebView |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Windows** | Poor | Good (Win32) | **Native DX12/Vulkan** | Complex (DXGI) | Limited |
| **Linux (X11/Wayland)** | Broken on Wayland | Unstable (WebKitGTK) | **Native Vulkan** | Very Hard (DMA-BUF) | Limited |
| **macOS** | Fragile | Good (`NSView`) | **Native Metal** | Complex (`IOSurface`) | Limited |
| **GPU Performance** | Native | Native | **Native (100%)** | Copy/Interop Cost | Lower (WASM) |
| **Frame Latency** | Low | Low | **Minimal (Native Swapchain)** | +1–3 frames | +1–2 frames |
| **Input / Focus** | Conflicted | Complex Z-order | **Clean Native Separation** | DOM-captured | DOM-captured |
| **Resize / HiDPI / Multi-Mon** | Fragile | Needs DOM sync | **Native OS + IPC Events** | Canvas DPR Sync | Canvas DPR Sync |
| **Crash Isolation** | None | None | **Full Process Isolation** | High if Separate Proc | None (Tab crash) |
| **Maintenance** | High | High | **Low / Clean Boundary** | Very High | Medium |
| **License** | Permissive | Permissive | **MIT / Apache-2.0** | Permissive | Permissive |

---

## 4. Phase 01, 01.2 & 01.3 Classification & Honest Status

- **Production Desktop Target (Unchanged)**: **Rendered in a separate native Bevy window synchronized via Tauri-managed `stdio` NDJSON IPC (`Approach C`).**
- **Browser Development Preview Target (Phase 01.2 / 01.3)**: **Real Bevy `0.20.1` compiled to `wasm32-unknown-unknown` (`vanguard-browser-wasm`) targeting WebGL2 on `<canvas id="vanguard-bevy-canvas">`.**
  - Shares `vanguard-engine-core`, `vanguard-rendering`, `vanguard-scene`, and `vanguard-protocol` directly with the native engine.
  - Prioritizes **WebGL2** for Android tablet Chrome compatibility (auto-selecting `Reduced` quality with `Msaa::Off` and disabled directional shadow maps on touch devices; `webgl2` and `webgpu` remain mutually exclusive in `wgpu` browser builds).
  - **Explicit Browser Initialization & First-Frame Sequence**:
    1. Probe `WebAssembly`, `WebGL2RenderingContext`, `/wasm/vanguard_browser_wasm.js` (non-HTML JS), and `/wasm/vanguard_browser_wasm_bg.wasm` (`application/wasm` + `\0asm` magic bytes).
    2. Dynamically import `/wasm/vanguard_browser_wasm.js` and instantiate the `.wasm` binary.
    3. Register the JS event callback and mount Bevy onto `#vanguard-bevy-canvas`.
    4. Bevy emits `engine.status = "starting"` in `PostStartup` and only emits `viewport.first_frame` + `engine.status = "ready"` after completing its first render frame pass.
    5. Commands sent via `dispatch_vanguard_command` while starting use a bounded queue (max 32) and flush once `Connected`.
  - If `/wasm/vanguard_browser_wasm.js` or `_bg.wasm` is missing (`HTTP 404` — never HTML fallback), the viewport displays live browser diagnostics and exact build instructions without substituting a fake renderer.
- **Phase 02/03 Path**: Once the protocol, asset pipeline, and project format are hardened, Phase 02/03 will evaluate **Approach B** (borderless OS child surface tracked to the React viewport container bounds on Windows/macOS, with X11/Wayland fallback to docked separate window) and **Approach D** (platform zero-copy surface composition) without changing the `vanguard-protocol` contract.

