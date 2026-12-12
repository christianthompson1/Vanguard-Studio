import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  type CommandEnvelope,
  type EngineEvent,
  type EngineLifecycleState,
  type EventEnvelope,
  type ProjectBundle,
  type ViewportIntegrationMode,
  validateCommandEnvelope,
  validateProjectBundle,
} from "@vanguard/editor-protocol";

import { dispatchWasmCommand, isWasmEngineRunning } from "./wasmEngineBridge";

export interface HostStatus {
  running: boolean;
  pid: number | null;
  viewportMode: ViewportIntegrationMode;
}

export interface EngineConnectionInfo {
  runtimeEnvironment: "tauri_desktop" | "browser_preview";
  lifecycleState: EngineLifecycleState | "disconnected";
  viewportMode: ViewportIntegrationMode;
  pid: number | null;
  backend: string | null;
  detail: string;
}

export function isTauriEnvironment(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

export async function getHostEngineStatus(): Promise<HostStatus | null> {
  if (!isTauriEnvironment()) return null;
  return invoke<HostStatus>("get_engine_status");
}

export async function launchNativeEngine(): Promise<HostStatus> {
  if (!isTauriEnvironment()) {
    throw new Error(
      "Native Bevy engine cannot launch in browser preview. Run inside the Tauri 2 desktop host."
    );
  }
  return invoke<HostStatus>("launch_engine");
}

export async function stopNativeEngine(): Promise<void> {
  if (!isTauriEnvironment()) return;
  await invoke("stop_engine");
}

export async function dispatchEngineCommand(
  envelope: CommandEnvelope
): Promise<{ delivered: boolean; queued?: boolean; validationError: string | null }> {
  const validationError = validateCommandEnvelope(envelope);
  if (validationError) {
    return { delivered: false, validationError };
  }
  if (isTauriEnvironment()) {
    await invoke("send_engine_command", { command: envelope });
    return { delivered: true, validationError: null };
  }
  if (isWasmEngineRunning()) {
    return dispatchWasmCommand(envelope);
  }
  return { delivered: false, validationError: null };
}

export async function subscribeEngineEvents(
  onEvent: (event: EventEnvelope) => void
): Promise<UnlistenFn | null> {
  if (!isTauriEnvironment()) return null;
  return listen<EventEnvelope>("vanguard://engine-event", (msg) => {
    onEvent(msg.payload);
  });
}

export async function saveProjectToHostOrLocal(
  bundle: ProjectBundle,
  projectDir: string | null
): Promise<{ mode: "tauri_atomic" | "browser_local"; error?: string }> {
  const validationError = validateProjectBundle(bundle);
  if (validationError) {
    return { mode: isTauriEnvironment() ? "tauri_atomic" : "browser_local", error: validationError };
  }

  if (isTauriEnvironment() && projectDir) {
    await invoke("save_project_atomic", { projectDir, payload: bundle });
    return { mode: "tauri_atomic" };
  }

  localStorage.setItem("vanguard.phase01.project", JSON.stringify(bundle));
  return { mode: "browser_local" };
}

export function loadLocalCachedProject(): ProjectBundle | null {
  try {
    const raw = localStorage.getItem("vanguard.phase01.project");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectBundle;
    if (validateProjectBundle(parsed) !== null) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function loadExampleProjectFromHost(): Promise<ProjectBundle | null> {
  if (!isTauriEnvironment()) return null;
  return invoke<ProjectBundle>("load_example_project");
}

export type { EngineEvent };
