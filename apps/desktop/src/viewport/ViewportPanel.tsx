import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Cpu,
  Monitor,
  Power,
  RefreshCw,
  SlidersHorizontal,
  Terminal,
} from "lucide-react";
import type {
  CameraPreset,
  CommandEnvelope,
  QualityPreset,
  SceneEntity,
} from "@vanguard/editor-protocol";
import type { BrowserGraphicsDiagnostics } from "../services/browserCapabilities";
import type { EngineConnectionInfo } from "../services/engineBridge";
import type { WasmRuntimeState } from "../services/wasmEngineBridge";

export interface ViewportPanelProps {
  connection: EngineConnectionInfo;
  viewportSize: { width: number; height: number; scaleFactor: number } | null;
  selectedEntity: SceneEntity | null;
  lastCommand: CommandEnvelope | null;
  qualityPreset: QualityPreset;
  diagnostics: BrowserGraphicsDiagnostics | null;
  wasmState: WasmRuntimeState;
  onChangeQuality: (quality: QualityPreset) => void;
  onLaunchEngine: () => void;
  onStopEngine: () => void;
  onPingEngine: () => void;
  onRequestSnapshot: () => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onCanvasContextLost?: (reason: string) => void;
  onCanvasContextRestored?: () => void;
  showHierarchyMobile?: boolean;
  showInspectorMobile?: boolean;
  onToggleHierarchyMobile?: () => void;
  onToggleInspectorMobile?: () => void;
}

const PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: "perspective", label: "Perspective" },
  { id: "top", label: "Top" },
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
  { id: "reset", label: "Reset" },
];

export function ViewportPanel({
  connection,
  viewportSize,
  selectedEntity,
  lastCommand,
  qualityPreset,
  diagnostics,
  wasmState,
  onChangeQuality,
  onLaunchEngine,
  onStopEngine,
  onPingEngine,
  onRequestSnapshot,
  onSelectCameraPreset,
  onCanvasContextLost,
  onCanvasContextRestored,
  showHierarchyMobile,
  showInspectorMobile,
  onToggleHierarchyMobile,
  onToggleInspectorMobile,
}: ViewportPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const isTauri = connection.runtimeEnvironment === "tauri_desktop";
  const isNativeReady = isTauri && connection.lifecycleState === "ready";
  const isBrowserWasmReady =
    !isTauri &&
    wasmState.stage === "connected" &&
    wasmState.bevyReady &&
    wasmState.firstFrameConfirmed &&
    connection.viewportMode === "browser_wasm_canvas";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      onCanvasContextLost?.(
        "Browser WebGL2 context lost (GPU reset or memory pressure)."
      );
    };
    const handleContextRestored = () => {
      onCanvasContextRestored?.();
    };

    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
    return () => {
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
    };
  }, [onCanvasContextLost, onCanvasContextRestored]);

  return (
    <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-zinc-950">
      {/* Viewport toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/60 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {onToggleHierarchyMobile ? (
            <button
              type="button"
              onClick={onToggleHierarchyMobile}
              className={`lg:hidden px-2 py-1 text-[11px] rounded border transition-colors ${
                showHierarchyMobile
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300"
              }`}
            >
              Hierarchy
            </button>
          ) : null}

          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectCameraPreset(preset.id)}
              className="px-2 py-1 text-[11px] rounded border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
            >
              {preset.label}
            </button>
          ))}

          {onToggleInspectorMobile ? (
            <button
              type="button"
              onClick={onToggleInspectorMobile}
              className={`lg:hidden px-2 py-1 text-[11px] rounded border transition-colors ${
                showInspectorMobile
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300"
              }`}
            >
              Inspector
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
          {/* Quality preset selector */}
          <label className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3 h-3 text-zinc-500" />
            <span className="hidden sm:inline text-zinc-500">Quality</span>
            <select
              aria-label="Viewport quality preset"
              value={qualityPreset}
              onChange={(e) => onChangeQuality(e.target.value as QualityPreset)}
              className="px-1.5 py-0.5 text-[11px] rounded border border-zinc-800 bg-zinc-900 text-zinc-200 focus:outline-none focus:border-amber-500/70"
            >
              <option value="standard">Standard (Shadows)</option>
              <option value="reduced">Reduced (Tablet)</option>
            </select>
          </label>

          <span className="hidden md:inline">
            Selection:{" "}
            <strong className="font-medium text-zinc-200">
              {selectedEntity ? selectedEntity.name : "None"}
            </strong>
          </span>

          {viewportSize ? (
            <span className="hidden sm:inline font-mono tabular-nums text-zinc-300">
              {viewportSize.width}x{viewportSize.height} @{" "}
              {viewportSize.scaleFactor.toFixed(1)}x
            </span>
          ) : null}

          {!isTauri ? (
            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition-colors ${
                showDiagnostics
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <Cpu className="w-3 h-3" />
              <span>Diagnostics</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Central Viewport Surface */}
      {!isTauri ? (
        <div className="flex-1 min-h-[260px] min-w-0 relative bg-zinc-950 overflow-hidden">
          {/* Real Bevy WebGL2 WebAssembly target canvas */}
          <canvas
            id="vanguard-bevy-canvas"
            ref={canvasRef}
            className={`w-full h-full block touch-none outline-none ${
              isBrowserWasmReady ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          />

          {/* Compact non-intrusive touch & status bar when Bevy WASM has confirmed first frame */}
          {isBrowserWasmReady ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-1.5 bg-zinc-950/75 border-t border-zinc-800/80 text-[11px] text-zinc-400">
              <span className="truncate">
                1-finger drag: Orbit · 2-finger pinch: Zoom · 2-finger drag: Pan ·
                Tap: Select
              </span>
              <span className="font-mono text-emerald-400 shrink-0">
                WebGL2 · Connected (Frame #{wasmState.frameNumber ?? 1})
              </span>
            </div>
          ) : null}

          {/* Honest diagnostics / launch panel when WASM isn't active or Diagnostics toggled */}
          {!isBrowserWasmReady || showDiagnostics ? (
            <div className="absolute inset-0 overflow-y-auto p-4 sm:p-6 flex items-center justify-center bg-zinc-950/90 backdrop-blur-[1px]">
              <div className="w-full max-w-2xl border border-zinc-800 bg-zinc-900/95 rounded p-5 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-amber-500" />
                      <h1 className="text-sm font-semibold text-zinc-100">
                        Bevy WebAssembly Browser Preview (WebGL2)
                      </h1>
                    </div>
                    <p className="text-xs text-zinc-400">
                      Compiles the real Rust Bevy 0.20.1 engine (vanguard-browser-wasm)
                      to wasm32-unknown-unknown while keeping native Tauri 2 desktop
                      rendering unchanged.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-medium ${
                        isBrowserWasmReady
                          ? "text-emerald-400"
                          : wasmState.stage === "failed"
                            ? "text-rose-400"
                            : "text-amber-400"
                      }`}
                    >
                      {isBrowserWasmReady
                        ? "Connected"
                        : wasmState.stage === "failed"
                          ? `Failed (${wasmState.failedStage ?? "init"})`
                          : "Disconnected"}
                    </div>
                    {showDiagnostics && isBrowserWasmReady ? (
                      <button
                        type="button"
                        onClick={() => setShowDiagnostics(false)}
                        className="mt-1 text-[11px] text-zinc-400 hover:text-zinc-200 underline"
                      >
                        Return to 3D Canvas
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Required Phase 01.3 Runtime Diagnostics */}
                <div className="space-y-1.5 text-xs">
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">Browser graphics backend</span>
                    <span className="col-span-2 text-zinc-200 font-mono">
                      {diagnostics
                        ? diagnostics.webgl2Supported
                          ? `WebGL2 (${diagnostics.webgl2Renderer ?? "GPU"}, max tex ${diagnostics.webgl2MaxTextureSize ?? "?"})`
                          : "Unavailable"
                        : "Probing..."}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">WASM module</span>
                    <span
                      className={`col-span-2 font-mono ${
                        wasmState.wasmModuleLoaded
                          ? "text-emerald-400"
                          : diagnostics?.wasmLoaderPresent
                            ? "text-zinc-200"
                            : "text-amber-300"
                      }`}
                    >
                      {wasmState.wasmModuleLoaded
                        ? "Loaded (/wasm/vanguard_browser_wasm.js)"
                        : diagnostics?.wasmLoaderStatus ?? "Probing /wasm/vanguard_browser_wasm.js..."}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">WASM binary</span>
                    <span
                      className={`col-span-2 font-mono ${
                        wasmState.wasmBinaryLoaded
                          ? "text-emerald-400"
                          : diagnostics?.wasmBinaryPresent
                            ? "text-zinc-200"
                            : "text-amber-300"
                      }`}
                    >
                      {wasmState.wasmBinaryLoaded
                        ? `Loaded (${diagnostics?.wasmBinaryStatus ?? "application/wasm"})`
                        : diagnostics?.wasmBinaryStatus ?? "Probing /wasm/vanguard_browser_wasm_bg.wasm..."}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">Bevy initialization</span>
                    <span
                      className={`col-span-2 font-mono ${
                        wasmState.bevyReady
                          ? "text-emerald-400"
                          : wasmState.stage === "failed"
                            ? "text-rose-400"
                            : "text-zinc-300"
                      }`}
                    >
                      {wasmState.bevyReady
                        ? "Ready"
                        : wasmState.stage === "idle"
                          ? "Not Started"
                          : wasmState.stage}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">First rendered frame</span>
                    <span
                      className={`col-span-2 font-mono ${
                        wasmState.firstFrameConfirmed
                          ? "text-emerald-400"
                          : "text-zinc-300"
                      }`}
                    >
                      {wasmState.firstFrameConfirmed
                        ? `Confirmed (Frame #${wasmState.frameNumber ?? 1})`
                        : "Pending"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">Engine connection</span>
                    <span
                      className={`col-span-2 font-mono ${
                        isBrowserWasmReady ? "text-emerald-400" : "text-amber-300"
                      }`}
                    >
                      {isBrowserWasmReady ? "Connected" : "Disconnected"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">Storage & Touch</span>
                    <span className="col-span-2 text-zinc-300 font-mono tabular-nums">
                      {diagnostics
                        ? `IndexedDB: ${diagnostics.indexedDbSupported ? "yes" : "no"} · OPFS: ${diagnostics.opfsSupported ? "yes" : "no"} · DPR: ${diagnostics.devicePixelRatio.toFixed(1)} · Touch pts: ${diagnostics.maxTouchPoints}`
                        : "Probing..."}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                    <span className="text-zinc-500">Engine Detail</span>
                    <span className="col-span-2 text-zinc-300">
                      {wasmState.errorMessage ?? connection.detail}
                    </span>
                  </div>
                </div>

                {/* Real WASM lifecycle controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onLaunchEngine}
                    disabled={
                      !diagnostics?.wasmArtifactPresent ||
                      !diagnostics?.webgl2Supported ||
                      isBrowserWasmReady
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 transition-colors"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>Start Bevy WASM Viewport</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPingEngine}
                    disabled={!isBrowserWasmReady}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Ping Engine</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRequestSnapshot}
                    disabled={!isBrowserWasmReady}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sync Snapshot</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStopEngine}
                    disabled={!isBrowserWasmReady}
                    className="px-3 py-1.5 text-xs rounded border border-zinc-800 text-rose-300 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                  >
                    Stop WASM
                  </button>
                </div>

                {!diagnostics?.wasmArtifactPresent ? (
                  <div className="border border-zinc-800 bg-zinc-950 rounded p-3 space-y-1.5 text-xs text-zinc-400">
                    <div className="font-medium text-zinc-200">
                      Build or deploy the Bevy WebAssembly bundle to render in browser
                    </div>
                    <p className="leading-relaxed">
                      Vanguard never substitutes Three.js or a fake CSS cube when the
                      Bevy WASM bundle is absent. Run GitHub Actions{" "}
                      <code className="text-zinc-200">wasm-build</code>, build the
                      Docker preview image{" "}
                      <code className="text-zinc-200">apps/browser-preview/Dockerfile</code>,
                      or run{" "}
                      <code className="text-zinc-200">./apps/browser-preview/build-wasm.sh</code>{" "}
                      so <code className="text-zinc-200">vanguard_browser_wasm.js</code>{" "}
                      and{" "}
                      <code className="text-zinc-200">vanguard_browser_wasm_bg.wasm</code>{" "}
                      exist in <code className="text-zinc-200">apps/desktop/public/wasm/</code>.
                    </p>
                  </div>
                ) : null}

                {/* Latest validated protocol envelope */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Terminal className="w-3.5 h-3.5 text-zinc-500" />
                    <span>
                      Latest Validated Protocol Envelope (vanguard-protocol 1.0.0)
                    </span>
                  </div>
                  <pre className="p-3 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-36">
                    {lastCommand
                      ? JSON.stringify(lastCommand, null, 2)
                      : "// Edit any entity transform, material, or add a primitive to inspect generated IPC commands."}
                  </pre>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        /* Native Tauri 2 Desktop Viewport Host Diagnostic Surface */
        <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
          <div className="w-full max-w-2xl border border-zinc-800 bg-zinc-900/60 rounded p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-amber-500" />
                  <h1 className="text-sm font-semibold text-zinc-100">
                    Native Bevy 3D Viewport Host
                  </h1>
                </div>
                <p className="text-xs text-zinc-400">
                  Desktop Architecture: Separate native Bevy window synchronized over
                  Tauri-managed stdio NDJSON IPC.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-xs font-medium ${
                    isNativeReady
                      ? "text-emerald-400"
                      : connection.lifecycleState === "failed"
                        ? "text-rose-400"
                        : "text-amber-400"
                  }`}
                >
                  Engine: {connection.lifecycleState}
                </div>
                {connection.pid ? (
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                    PID {connection.pid}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                <span className="text-zinc-500">Runtime Host</span>
                <span className="col-span-2 text-zinc-200 font-mono">
                  Tauri 2 Native Desktop
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                <span className="text-zinc-500">Viewport Integration</span>
                <span className="col-span-2 text-zinc-200 font-mono">
                  Separate Native Bevy Window (wgpu / Bevy 0.20.1)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                <span className="text-zinc-500">Diagnostic Detail</span>
                <span className="col-span-2 text-zinc-300">{connection.detail}</span>
              </div>
              {connection.backend ? (
                <div className="grid grid-cols-3 gap-2 py-1 border-b border-zinc-800/60">
                  <span className="text-zinc-500">GPU Backend</span>
                  <span className="col-span-2 text-zinc-200 font-mono">
                    {connection.backend}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onLaunchEngine}
                disabled={isNativeReady}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 transition-colors"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Launch Bevy Viewport Window</span>
              </button>
              <button
                type="button"
                onClick={onPingEngine}
                disabled={!isNativeReady}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Ping IPC</span>
              </button>
              <button
                type="button"
                onClick={onRequestSnapshot}
                disabled={!isNativeReady}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync Scene Snapshot</span>
              </button>
              <button
                type="button"
                onClick={onStopEngine}
                disabled={!isNativeReady}
                className="px-3 py-1.5 text-xs rounded border border-zinc-800 text-rose-300 hover:bg-zinc-800 disabled:opacity-40 transition-colors"
              >
                Stop Engine
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Terminal className="w-3.5 h-3.5 text-zinc-500" />
                <span>
                  Latest Validated Protocol Envelope (vanguard-protocol 1.0.0)
                </span>
              </div>
              <pre className="p-3 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-40">
                {lastCommand
                  ? JSON.stringify(lastCommand, null, 2)
                  : "// Edit any entity transform, material, or add a primitive to inspect generated IPC commands."}
              </pre>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
