import {
  type CommandEnvelope,
  type EventEnvelope,
  type QualityPreset,
  validateCommandEnvelope,
} from "@vanguard/editor-protocol";

interface VanguardWasmModule {
  default: (moduleOrPath?: string | URL) => Promise<unknown>;
  register_vanguard_event_callback: (cb: (payloadJson: string) => void) => void;
  clear_vanguard_event_callback: () => void;
  start_vanguard_browser_engine: (canvasSelector: string, quality: string) => void;
  dispatch_vanguard_command: (commandJson: string) => void;
  shutdown_vanguard_browser_engine: () => void;
}

export type WasmLoadStage =
  | "idle"
  | "checking_capabilities"
  | "probing_loader"
  | "importing_js"
  | "initializing_wasm"
  | "mounting_bevy"
  | "awaiting_first_frame"
  | "connected"
  | "stopped"
  | "failed";

export interface WasmRuntimeState {
  stage: WasmLoadStage;
  wasmModuleLoaded: boolean;
  wasmBinaryLoaded: boolean;
  bevyReady: boolean;
  firstFrameConfirmed: boolean;
  frameNumber: number | null;
  failedStage: WasmLoadStage | null;
  errorMessage: string | null;
}

const WASM_MODULE_URL = "/wasm/vanguard_browser_wasm.js";
const WASM_BINARY_URL = "/wasm/vanguard_browser_wasm_bg.wasm";
const WINIT_CONTROL_FLOW_PREFIX =
  "Using exceptions for control flow, don't mind me.";
const MAX_PENDING_COMMANDS = 32;

let loadedModule: VanguardWasmModule | null = null;
let startInFlight: Promise<void> | null = null;
let hasExitedInPage = false;
const pendingCommands: CommandEnvelope[] = [];

let runtimeState: WasmRuntimeState = {
  stage: "idle",
  wasmModuleLoaded: false,
  wasmBinaryLoaded: false,
  bevyReady: false,
  firstFrameConfirmed: false,
  frameNumber: null,
  failedStage: null,
  errorMessage: null,
};

function updateRuntimeState(
  patch: Partial<WasmRuntimeState>,
  onStateChange?: (state: WasmRuntimeState) => void
) {
  runtimeState = { ...runtimeState, ...patch };
  onStateChange?.(runtimeState);
}

export function getWasmRuntimeState(): WasmRuntimeState {
  return runtimeState;
}

export function isWasmEngineRunning(): boolean {
  return (
    runtimeState.stage === "mounting_bevy" ||
    runtimeState.stage === "awaiting_first_frame" ||
    runtimeState.stage === "connected"
  );
}

export function isWasmEngineConnected(): boolean {
  return (
    runtimeState.stage === "connected" &&
    runtimeState.bevyReady &&
    runtimeState.firstFrameConfirmed
  );
}

function flushPendingCommands(
  onLog: (level: "info" | "warn" | "error", message: string) => void
) {
  if (!loadedModule || !isWasmEngineConnected() || pendingCommands.length === 0) {
    return;
  }
  const queued = pendingCommands.splice(0, pendingCommands.length);
  for (const cmd of queued) {
    try {
      loadedModule.dispatch_vanguard_command(JSON.stringify(cmd));
    } catch (err) {
      onLog(
        "error",
        `Failed to flush queued command ${cmd.type}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }
}

export async function startWasmBevyViewport(options: {
  canvasSelector: string;
  quality: QualityPreset;
  onEvent: (event: EventEnvelope) => void;
  onLog: (level: "info" | "warn" | "error", message: string) => void;
  onStateChange?: (state: WasmRuntimeState) => void;
}): Promise<void> {
  if (isWasmEngineConnected() || isWasmEngineRunning()) {
    return;
  }
  if (startInFlight) {
    return startInFlight;
  }
  if (hasExitedInPage) {
    const msg =
      "Bevy winit browser event loop cannot be restarted in-place after shutdown; reload the browser tab to restart.";
    updateRuntimeState(
      {
        stage: "failed",
        failedStage: "mounting_bevy",
        errorMessage: msg,
      },
      options.onStateChange
    );
    throw new Error(msg);
  }

  startInFlight = (async () => {
    let activeStage: WasmLoadStage = "checking_capabilities";
    try {
      updateRuntimeState(
        {
          stage: activeStage,
          failedStage: null,
          errorMessage: null,
        },
        options.onStateChange
      );

      if (typeof WebAssembly !== "object") {
        throw new Error("WebAssembly is not supported by this browser.");
      }

      const canvasEl = document.querySelector(options.canvasSelector);
      if (!(canvasEl instanceof HTMLCanvasElement)) {
        throw new Error(
          `Target canvas element '${options.canvasSelector}' was not found in DOM.`
        );
      }

      activeStage = "probing_loader";
      updateRuntimeState({ stage: activeStage }, options.onStateChange);

      const probe = await fetch(WASM_MODULE_URL, {
        method: "GET",
        cache: "no-store",
      });
      if (!probe.ok) {
        throw new Error(
          `WASM loader request failed with HTTP ${probe.status} (${WASM_MODULE_URL}).`
        );
      }
      const probeCt = (probe.headers.get("content-type") ?? "").toLowerCase();
      if (probeCt.includes("text/html")) {
        throw new Error(
          `Server returned HTML (${probeCt}) instead of JavaScript for ${WASM_MODULE_URL}.`
        );
      }

      activeStage = "importing_js";
      updateRuntimeState({ stage: activeStage }, options.onStateChange);

      const dynamicImport = new Function(
        "specifier",
        "return import(specifier);"
      ) as (specifier: string) => Promise<VanguardWasmModule>;
      const mod = await dynamicImport(`${WASM_MODULE_URL}?v=1`);
      updateRuntimeState({ wasmModuleLoaded: true }, options.onStateChange);

      activeStage = "initializing_wasm";
      updateRuntimeState({ stage: activeStage }, options.onStateChange);

      await mod.default(new URL(WASM_BINARY_URL, window.location.href));
      loadedModule = mod;
      updateRuntimeState({ wasmBinaryLoaded: true }, options.onStateChange);

      activeStage = "mounting_bevy";
      updateRuntimeState({ stage: activeStage }, options.onStateChange);

      mod.register_vanguard_event_callback((payloadJson: string) => {
        try {
          const parsed = JSON.parse(payloadJson) as EventEnvelope;
          if (parsed.type === "viewport.first_frame") {
            updateRuntimeState(
              {
                firstFrameConfirmed: true,
                frameNumber: parsed.frameNumber,
                stage: runtimeState.bevyReady ? "connected" : "awaiting_first_frame",
              },
              options.onStateChange
            );
            flushPendingCommands(options.onLog);
          } else if (parsed.type === "engine.status") {
            if (parsed.status === "ready") {
              updateRuntimeState(
                {
                  bevyReady: true,
                  stage: runtimeState.firstFrameConfirmed
                    ? "connected"
                    : "awaiting_first_frame",
                },
                options.onStateChange
              );
              flushPendingCommands(options.onLog);
            } else if (parsed.status === "failed") {
              updateRuntimeState(
                {
                  stage: "failed",
                  failedStage: "awaiting_first_frame",
                  errorMessage: parsed.detail,
                },
                options.onStateChange
              );
            }
          }
          options.onEvent(parsed);
        } catch (err) {
          options.onLog(
            "error",
            `Failed to parse Bevy WASM event JSON: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      });

      activeStage = "awaiting_first_frame";
      updateRuntimeState({ stage: activeStage }, options.onStateChange);

      try {
        mod.start_vanguard_browser_engine(options.canvasSelector, options.quality);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.startsWith(WINIT_CONTROL_FLOW_PREFIX)) {
          options.onLog(
            "info",
            "Bevy WebGL2 WASM event loop scheduled on requestAnimationFrame; awaiting first rendered frame."
          );
          return;
        }
        throw err;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pendingCommands.length = 0;
      updateRuntimeState(
        {
          stage: "failed",
          failedStage: activeStage,
          errorMessage: msg,
        },
        options.onStateChange
      );
      throw err;
    } finally {
      startInFlight = null;
    }
  })();

  return startInFlight;
}

export function dispatchWasmCommand(envelope: CommandEnvelope): {
  delivered: boolean;
  queued?: boolean;
  validationError: string | null;
} {
  const validationError = validateCommandEnvelope(envelope);
  if (validationError) {
    return { delivered: false, validationError };
  }
  if (!loadedModule) {
    return {
      delivered: false,
      validationError: "Bevy WASM module is not loaded.",
    };
  }
  if (
    runtimeState.stage === "mounting_bevy" ||
    runtimeState.stage === "awaiting_first_frame"
  ) {
    if (pendingCommands.length >= MAX_PENDING_COMMANDS) {
      return {
        delivered: false,
        validationError: `Pending command queue full (max ${MAX_PENDING_COMMANDS} commands while awaiting first frame).`,
      };
    }
    pendingCommands.push(envelope);
    return { delivered: false, queued: true, validationError: null };
  }
  if (!isWasmEngineConnected()) {
    return {
      delivered: false,
      validationError: `Engine is not connected (stage: ${runtimeState.stage}).`,
    };
  }
  loadedModule.dispatch_vanguard_command(JSON.stringify(envelope));
  return { delivered: true, validationError: null };
}

export function shutdownWasmBevyViewport(
  onStateChange?: (state: WasmRuntimeState) => void
): void {
  pendingCommands.length = 0;
  if (!loadedModule || !isWasmEngineRunning()) return;
  try {
    loadedModule.shutdown_vanguard_browser_engine();
    loadedModule.clear_vanguard_event_callback();
  } finally {
    hasExitedInPage = true;
    updateRuntimeState(
      {
        stage: "stopped",
        bevyReady: false,
        firstFrameConfirmed: false,
      },
      onStateChange
    );
  }
}
