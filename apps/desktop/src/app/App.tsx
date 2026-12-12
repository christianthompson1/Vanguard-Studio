import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createCommandEnvelope,
  validateProjectBundle,
  type CameraPreset,
  type CommandEnvelope,
  type EditorCommand,
  type EventEnvelope,
  type PrimitiveShape,
  type ProjectBundle,
  type QualityPreset,
  type SceneEntity,
  type SceneEntityState,
  type Vec3,
} from "@vanguard/editor-protocol";
import { TopBar, type WorkspaceId } from "../components/TopBar";
import { BottomPanel, type ConsoleEntry, type ProblemEntry } from "../panels/BottomPanel";
import { HierarchyPanel } from "../panels/HierarchyPanel";
import { InspectorPanel } from "../panels/InspectorPanel";
import {
  probeBrowserCapabilities,
  type BrowserGraphicsDiagnostics,
} from "../services/browserCapabilities";
import {
  createNewProjectBundle,
  listBrowserProjects,
  loadActiveBrowserProject,
  loadBrowserProject,
  parseImportedProjectJson,
  saveBrowserProject,
  type StoredProjectSummary,
} from "../services/browserProjectStore";
import { FOUNDATION_PROJECT_BUNDLE } from "../services/defaultProject";
import {
  dispatchEngineCommand,
  getHostEngineStatus,
  isTauriEnvironment,
  launchNativeEngine,
  loadExampleProjectFromHost,
  loadLocalCachedProject,
  saveProjectToHostOrLocal,
  stopNativeEngine,
  subscribeEngineEvents,
  type EngineConnectionInfo,
} from "../services/engineBridge";
import {
  getWasmRuntimeState,
  isWasmEngineConnected,
  isWasmEngineRunning,
  shutdownWasmBevyViewport,
  startWasmBevyViewport,
  type WasmRuntimeState,
} from "../services/wasmEngineBridge";
import { ViewportPanel } from "../viewport/ViewportPanel";
import { PlannedWorkspaceNotice } from "../workspaces/PlannedWorkspaceNotice";

function nowTimestamp(): string {
  return new Date().toISOString().slice(11, 19);
}

function cloneBundle(bundle: ProjectBundle): ProjectBundle {
  return structuredClone(bundle);
}

function toSceneEntityStates(entities: SceneEntity[]): SceneEntityState[] {
  return entities.map((e) => ({
    entityId: e.id,
    name: e.name,
    kind: e.kind,
    parentId: e.parentId ?? null,
    position: e.transform.position,
    rotationEulerDeg: e.transform.rotationEulerDeg,
    scale: e.transform.scale,
    primitive: e.mesh?.primitive ?? null,
    material: e.material
      ? {
          baseColor: e.material.baseColor,
          metallic: e.material.metallic,
          roughness: e.material.roughness,
        }
      : null,
    light: e.light
      ? {
          intensity: e.light.intensity,
          color: e.light.color,
          shadowsEnabled: e.light.shadowsEnabled,
        }
      : null,
  }));
}

function mergeSnapshotIntoEntities(
  previous: SceneEntity[],
  snapshotEntities: SceneEntityState[]
): SceneEntity[] {
  const prevById = new Map(previous.map((e) => [e.id, e]));
  return snapshotEntities.map((s) => {
    const existing = prevById.get(s.entityId);
    const kind =
      s.kind === "mesh" ||
      s.kind === "light" ||
      s.kind === "camera" ||
      s.kind === "group"
        ? s.kind
        : "mesh";
    return {
      id: s.entityId,
      name: s.name,
      kind,
      parentId: s.parentId ?? null,
      visible: existing?.visible ?? true,
      transform: {
        position: s.position,
        rotationEulerDeg: s.rotationEulerDeg,
        scale: s.scale,
      },
      mesh: s.primitive
        ? {
            primitive: s.primitive,
            meshAssetRef: existing?.mesh?.meshAssetRef ?? null,
          }
        : existing?.mesh ?? null,
      material: s.material
        ? {
            materialAssetRef: existing?.material?.materialAssetRef ?? null,
            baseColor: s.material.baseColor,
            metallic: s.material.metallic,
            roughness: s.material.roughness,
          }
        : existing?.material ?? null,
      light: s.light
        ? {
            lightType: existing?.light?.lightType ?? "directional",
            color: s.light.color,
            intensity: s.light.intensity,
            shadowsEnabled: s.light.shadowsEnabled,
          }
        : existing?.light ?? null,
      camera: existing?.camera ?? null,
    };
  });
}

export function App() {
  const inTauri = useMemo(() => isTauriEnvironment(), []);

  const [bundle, setBundle] = useState<ProjectBundle>(() => {
    const cached = loadLocalCachedProject();
    return cached ?? cloneBundle(FOUNDATION_PROJECT_BUNDLE);
  });
  const bundleRef = useRef(bundle);
  useEffect(() => {
    bundleRef.current = bundle;
  }, [bundle]);

  const [savedProjects, setSavedProjects] = useState<StoredProjectSummary[]>([]);
  const [undoStack, setUndoStack] = useState<ProjectBundle[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectBundle[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>("scene");
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(
    "entity-calibration-cube"
  );
  const [lastCommand, setLastCommand] = useState<CommandEnvelope | null>(null);
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
    scaleFactor: number;
  } | null>(null);

  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(() =>
    typeof navigator !== "undefined" && navigator.maxTouchPoints > 0
      ? "reduced"
      : "standard"
  );
  const [diagnostics, setDiagnostics] =
    useState<BrowserGraphicsDiagnostics | null>(null);
  const [wasmState, setWasmState] = useState<WasmRuntimeState>(() =>
    getWasmRuntimeState()
  );

  const [showHierarchyMobile, setShowHierarchyMobile] = useState(false);
  const [showInspectorMobile, setShowInspectorMobile] = useState(false);

  const [connection, setConnection] = useState<EngineConnectionInfo>(() => ({
    runtimeEnvironment: inTauri ? "tauri_desktop" : "browser_preview",
    lifecycleState: inTauri ? "stopped" : "disconnected",
    viewportMode: inTauri ? "separate_native_window" : "not_integrated",
    pid: null,
    backend: null,
    detail: inTauri
      ? "Tauri desktop host ready. Click 'Launch Bevy Viewport Window' to start vanguard-engine."
      : "Browser preview probing WebGL2 & Bevy WebAssembly artifact...",
  }));

  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>(() => [
    {
      id: "init-1",
      timestamp: nowTimestamp(),
      level: "info",
      source: "engine",
      message: inTauri
        ? "Tauri 2 desktop host initialized. Engine process not started yet."
        : "Browser preview initialized. Probing WebGL2, IndexedDB, and Bevy WASM viewport bundle...",
    },
  ]);

  const appendLog = useCallback(
    (level: ConsoleEntry["level"], source: ConsoleEntry["source"], message: string) => {
      setConsoleEntries((prev) => [
        ...prev.slice(-199),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTimestamp(),
          level,
          source,
          message,
        },
      ]);
    },
    []
  );

  const sendProtocolCommand = useCallback(
    async (command: EditorCommand) => {
      const envelope = createCommandEnvelope(command);
      setLastCommand(envelope);
      const result = await dispatchEngineCommand(envelope);
      if (result.validationError) {
        appendLog("error", "protocol", `Validation rejected: ${result.validationError}`);
        return;
      }
      if (result.delivered) {
        appendLog("info", "protocol", `Sent ${envelope.type} (${envelope.requestId})`);
      } else {
        appendLog(
          "info",
          "protocol",
          `Validated ${envelope.type} (${envelope.requestId}) [queued/preview: engine not running]`
        );
      }
    },
    [appendLog]
  );

  const handleEngineEvent = useCallback(
    (ev: EventEnvelope) => {
      switch (ev.type) {
        case "engine.status":
          setConnection((prev) => ({
            ...prev,
            lifecycleState: ev.status,
            viewportMode: ev.viewportMode,
            backend: ev.backend ?? prev.backend,
            pid: ev.pid ?? prev.pid,
            detail: ev.detail,
          }));
          appendLog(ev.status === "failed" ? "error" : "info", "engine", ev.detail);
          if (ev.status === "ready") {
            const activeBundle = bundleRef.current;
            void sendProtocolCommand({
              type: "scene.load_snapshot",
              sceneName: activeBundle.scene.name,
              entities: toSceneEntityStates(activeBundle.scene.entities),
            });
          }
          break;
        case "engine.pong":
          appendLog("info", "engine", `Pong (${ev.requestId}) — uptime ${ev.uptimeMs}ms`);
          break;
        case "command.completed":
          appendLog("info", "engine", ev.summary ?? `Command ${ev.requestId} completed`);
          break;
        case "command.failed":
          appendLog("error", "engine", `[${ev.code}] ${ev.error}`);
          break;
        case "scene.snapshot":
          if (ev.requestId !== "bootstrap") {
            setBundle((prev) => {
              const next = cloneBundle(prev);
              next.scene.name = ev.sceneName;
              next.scene.entities = mergeSnapshotIntoEntities(
                prev.scene.entities,
                ev.entities
              );
              return next;
            });
            if (ev.selectedEntityId !== undefined) {
              setSelectedEntityId(ev.selectedEntityId ?? null);
            }
          }
          break;
        case "viewport.resized":
          setViewportSize({
            width: ev.width,
            height: ev.height,
            scaleFactor: ev.scaleFactor,
          });
          break;
        case "viewport.first_frame":
          appendLog(
            "info",
            "engine",
            `First rendered frame confirmed on ${ev.backend} (frame #${ev.frameNumber}).`
          );
          break;
        case "entity.selected":
          setSelectedEntityId(ev.entityId);
          break;
        case "engine.log":
          appendLog(ev.level, "engine", ev.message);
          break;
        default:
          break;
      }
    },
    [appendLog, sendProtocolCommand]
  );

  const launchBrowserWasmEngine = useCallback(
    async (diag?: BrowserGraphicsDiagnostics | null) => {
      if (inTauri) return;
      const cap = diag ?? diagnostics;
      if (!cap?.webgl2Supported) {
        appendLog("error", "engine", "WebGL2 context is unavailable in this browser.");
        return;
      }
      if (!cap?.wasmArtifactPresent) {
        appendLog(
          "warn",
          "engine",
          `Bevy WASM bundle unavailable: ${cap?.wasmArtifactStatus ?? "not built yet"}`
        );
        return;
      }

      setConnection((prev) => ({
        ...prev,
        lifecycleState: "starting",
        viewportMode: "browser_wasm_canvas",
        detail: "Initializing Bevy 0.20.1 WebGL2 WebAssembly runtime...",
      }));

      try {
        await startWasmBevyViewport({
          canvasSelector: "#vanguard-bevy-canvas",
          quality: qualityPreset,
          onEvent: handleEngineEvent,
          onLog: (level, msg) => appendLog(level, "engine", msg),
          onStateChange: setWasmState,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setConnection((prev) => ({
          ...prev,
          lifecycleState: "failed",
          detail: `Bevy WASM startup failed: ${msg}`,
        }));
        appendLog("error", "engine", `Bevy WASM startup failed: ${msg}`);
      }
    },
    [inTauri, diagnostics, qualityPreset, handleEngineEvent, appendLog]
  );

  // Tauri native host bootstrap
  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    getHostEngineStatus()
      .then((status) => {
        if (!active || !status) return;
        setConnection((prev) => ({
          ...prev,
          lifecycleState: status.running ? "ready" : "stopped",
          pid: status.pid,
          viewportMode: status.viewportMode,
        }));
      })
      .catch((err) => {
        appendLog("error", "engine", `Failed to query Tauri host status: ${String(err)}`);
      });

    loadExampleProjectFromHost()
      .then((example) => {
        if (!active || !example) return;
        setBundle(example);
        setIsDirty(false);
        appendLog("info", "project", "Loaded examples/foundation-scene from disk via Tauri host.");
      })
      .catch(() => {
        // Fallback to bundled initial project when running from arbitrary CWD
      });

    subscribeEngineEvents((ev) => {
      if (active) handleEngineEvent(ev);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [inTauri, appendLog, handleEngineEvent]);

  // Browser preview bootstrap: IndexedDB project load + graphics/WASM capability probe
  useEffect(() => {
    if (inTauri) return;
    let active = true;

    loadActiveBrowserProject()
      .then(async (loaded) => {
        if (!active) return;
        setBundle(loaded);
        setIsDirty(false);
        const list = await listBrowserProjects().catch(() => []);
        if (active) setSavedProjects(list);
      })
      .catch(() => {
        // Fallback already seeded in state
      });

    probeBrowserCapabilities().then((caps) => {
      if (!active) return;
      setDiagnostics(caps);
      if (caps.wasmArtifactPresent && caps.webgl2Supported && !isWasmEngineRunning()) {
        setConnection((prev) => ({
          ...prev,
          viewportMode: "browser_wasm_canvas",
          detail: "Bevy WebGL2 WASM module detected. Starting browser viewport...",
        }));
        void launchBrowserWasmEngine(caps);
      } else {
        setConnection((prev) => ({
          ...prev,
          lifecycleState: "disconnected",
          viewportMode: "not_integrated",
          detail: caps.wasmArtifactPresent
            ? "WebGL2 unavailable in this browser."
            : "Bevy WASM binary not built into /wasm/ yet; protocol, scene hierarchy, inspector, and IndexedDB storage remain active.",
        }));
      }
    });

    const onVisibility = () => {
      if (document.hidden && isWasmEngineRunning()) {
        appendLog("info", "engine", "Browser tab hidden — Bevy WASM animation frame paused by browser.");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Run once on mount in browser preview
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inTauri]);

  const commitSceneMutation = useCallback(
    (mutator: (draft: ProjectBundle) => void) => {
      setUndoStack((prev) => [...prev.slice(-49), cloneBundle(bundle)]);
      setRedoStack([]);
      const next = cloneBundle(bundle);
      mutator(next);
      next.manifest.metadata.modifiedUtc = new Date().toISOString();
      setBundle(next);
      setIsDirty(true);
    },
    [bundle]
  );

  const syncLoadedBundleToEngine = useCallback(
    (nextBundle: ProjectBundle) => {
      const firstEntity = nextBundle.scene.entities.find((e) => e.kind === "mesh") ?? null;
      setSelectedEntityId(firstEntity?.id ?? null);
      void sendProtocolCommand({
        type: "scene.load_snapshot",
        sceneName: nextBundle.scene.name,
        entities: toSceneEntityStates(nextBundle.scene.entities),
      });
    },
    [sendProtocolCommand]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, cloneBundle(bundle)]);
    setBundle(previous);
    setIsDirty(true);
    syncLoadedBundleToEngine(previous);
    appendLog("info", "project", "Undo applied to scene document.");
  }, [undoStack, bundle, syncLoadedBundleToEngine, appendLog]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, cloneBundle(bundle)]);
    setBundle(next);
    setIsDirty(true);
    syncLoadedBundleToEngine(next);
    appendLog("info", "project", "Redo applied to scene document.");
  }, [redoStack, bundle, syncLoadedBundleToEngine, appendLog]);

  const handleSelectEntity = useCallback(
    (entityId: string | null) => {
      setSelectedEntityId(entityId);
      void sendProtocolCommand({ type: "entity.select", entityId });
    },
    [sendProtocolCommand]
  );

  const handleAddPrimitive = useCallback(
    (shape: PrimitiveShape) => {
      const id = `entity-${shape}-${Date.now().toString(36)}`;
      const label = `${shape.charAt(0).toUpperCase()}${shape.slice(1)}`;
      const position: Vec3 = [0, 0.5, 0];
      const newEntity: SceneEntity = {
        id,
        name: label,
        kind: "mesh",
        parentId: null,
        visible: true,
        transform: {
          position,
          rotationEulerDeg: [0, 0, 0],
          scale: [1, 1, 1],
        },
        mesh: { primitive: shape, meshAssetRef: null },
        material: {
          materialAssetRef: null,
          baseColor: [0.65, 0.68, 0.74, 1.0],
          metallic: 0.15,
          roughness: 0.45,
        },
      };
      commitSceneMutation((draft) => {
        draft.scene.entities.push(newEntity);
      });
      setSelectedEntityId(id);
      void sendProtocolCommand({
        type: "scene.create_primitive",
        shape,
        name: label,
        entityId: id,
        position,
      });
    },
    [commitSceneMutation, sendProtocolCommand]
  );

  const handleDeleteEntity = useCallback(
    (entityId: string) => {
      commitSceneMutation((draft) => {
        draft.scene.entities = draft.scene.entities.filter((e) => e.id !== entityId);
      });
      if (selectedEntityId === entityId) {
        setSelectedEntityId(null);
      }
      void sendProtocolCommand({ type: "entity.delete", entityId });
    },
    [commitSceneMutation, selectedEntityId, sendProtocolCommand]
  );

  const handleToggleVisibility = useCallback(
    (entityId: string) => {
      commitSceneMutation((draft) => {
        const target = draft.scene.entities.find((e) => e.id === entityId);
        if (target) target.visible = !target.visible;
      });
    },
    [commitSceneMutation]
  );

  const handleRenameEntity = useCallback(
    (entityId: string, nextName: string) => {
      commitSceneMutation((draft) => {
        const target = draft.scene.entities.find((e) => e.id === entityId);
        if (target) target.name = nextName;
      });
      if (nextName.trim()) {
        void sendProtocolCommand({ type: "entity.rename", entityId, name: nextName });
      }
    },
    [commitSceneMutation, sendProtocolCommand]
  );

  const handleUpdateTransform = useCallback(
    (
      entityId: string,
      patch: Partial<{ position: Vec3; rotationEulerDeg: Vec3; scale: Vec3 }>
    ) => {
      commitSceneMutation((draft) => {
        const target = draft.scene.entities.find((e) => e.id === entityId);
        if (!target) return;
        if (patch.position) target.transform.position = patch.position;
        if (patch.rotationEulerDeg) target.transform.rotationEulerDeg = patch.rotationEulerDeg;
        if (patch.scale) target.transform.scale = patch.scale;
      });
      void sendProtocolCommand({
        type: "entity.set_transform",
        entityId,
        ...patch,
      });
    },
    [commitSceneMutation, sendProtocolCommand]
  );

  const handleUpdateMaterial = useCallback(
    (
      entityId: string,
      patch: { baseColor: [number, number, number, number]; metallic: number; roughness: number }
    ) => {
      commitSceneMutation((draft) => {
        const target = draft.scene.entities.find((e) => e.id === entityId);
        if (target?.material) {
          target.material.baseColor = patch.baseColor;
          target.material.metallic = patch.metallic;
          target.material.roughness = patch.roughness;
        }
      });
      void sendProtocolCommand({
        type: "entity.set_material",
        entityId,
        ...patch,
      });
    },
    [commitSceneMutation, sendProtocolCommand]
  );

  const handleUpdateLight = useCallback(
    (
      entityId: string,
      patch: { intensity: number; color: [number, number, number]; shadowsEnabled: boolean }
    ) => {
      commitSceneMutation((draft) => {
        const target = draft.scene.entities.find((e) => e.id === entityId);
        if (target?.light) {
          target.light.intensity = patch.intensity;
          target.light.color = patch.color;
          target.light.shadowsEnabled = patch.shadowsEnabled;
        }
      });
      void sendProtocolCommand({
        type: "entity.set_light",
        entityId,
        ...patch,
      });
    },
    [commitSceneMutation, sendProtocolCommand]
  );

  const handleSave = useCallback(async () => {
    if (inTauri) {
      const res = await saveProjectToHostOrLocal(bundle, "examples/foundation-scene");
      if (res.error) {
        appendLog("error", "project", `Save rejected: ${res.error}`);
        return;
      }
      setIsDirty(false);
      appendLog(
        "info",
        "project",
        "Saved project atomically with .vgbackup rotation via Tauri host."
      );
      return;
    }

    try {
      await saveBrowserProject(bundle);
      await saveProjectToHostOrLocal(bundle, null);
      const list = await listBrowserProjects();
      setSavedProjects(list);
      setIsDirty(false);
      appendLog(
        "info",
        "project",
        `Saved '${bundle.manifest.name}' to browser IndexedDB (note: browser sandbox storage is separate from native disk atomic saves).`
      );
    } catch (err) {
      appendLog(
        "error",
        "project",
        `Browser IndexedDB save failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }, [bundle, inTauri, appendLog]);

  const handleNewProject = useCallback(async () => {
    const next = createNewProjectBundle(`Vanguard Project ${savedProjects.length + 1}`);
    setUndoStack((prev) => [...prev.slice(-49), cloneBundle(bundle)]);
    setRedoStack([]);
    setBundle(next);
    setIsDirty(false);
    syncLoadedBundleToEngine(next);
    if (!inTauri) {
      try {
        await saveBrowserProject(next);
        setSavedProjects(await listBrowserProjects());
      } catch {
        // Ignore IndexedDB error
      }
    }
    appendLog("info", "project", `Created new project '${next.manifest.name}'.`);
  }, [savedProjects.length, bundle, inTauri, syncLoadedBundleToEngine, appendLog]);

  const handleLoadSavedProject = useCallback(
    async (projectId: string) => {
      const loaded = await loadBrowserProject(projectId);
      if (!loaded) {
        appendLog("error", "project", `Failed to load project '${projectId}' from IndexedDB.`);
        return;
      }
      setUndoStack((prev) => [...prev.slice(-49), cloneBundle(bundle)]);
      setRedoStack([]);
      setBundle(loaded);
      setIsDirty(false);
      syncLoadedBundleToEngine(loaded);
      appendLog("info", "project", `Loaded '${loaded.manifest.name}' from IndexedDB.`);
    },
    [bundle, syncLoadedBundleToEngine, appendLog]
  );

  const handleImportProjectJson = useCallback(
    async (rawJson: string) => {
      try {
        const imported = parseImportedProjectJson(rawJson);
        setUndoStack((prev) => [...prev.slice(-49), cloneBundle(bundle)]);
        setRedoStack([]);
        setBundle(imported);
        setIsDirty(true);
        syncLoadedBundleToEngine(imported);
        if (!inTauri) {
          await saveBrowserProject(imported).catch(() => undefined);
          setSavedProjects(await listBrowserProjects().catch(() => []));
        }
        appendLog("info", "project", `Imported project '${imported.manifest.name}'.`);
      } catch (err) {
        appendLog(
          "error",
          "project",
          `Import failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [bundle, inTauri, syncLoadedBundleToEngine, appendLog]
  );

  const handleExportBundle = useCallback(() => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${bundle.manifest.name.toLowerCase().replace(/\s+/g, "-")}.vgproj.json`;
    link.click();
    URL.revokeObjectURL(url);
    appendLog("info", "project", "Exported portable Vanguard ProjectBundle (.vgproj.json).");
  }, [bundle, appendLog]);

  const handleExportSceneJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(bundle.scene, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${bundle.scene.name.toLowerCase().replace(/\s+/g, "-")}.vgscene`;
    link.click();
    URL.revokeObjectURL(url);
    appendLog("info", "project", "Exported scene document (.vgscene).");
  }, [bundle.scene, appendLog]);

  const handleResetToExample = useCallback(() => {
    const reset = cloneBundle(FOUNDATION_PROJECT_BUNDLE);
    setUndoStack((prev) => [...prev.slice(-49), cloneBundle(bundle)]);
    setRedoStack([]);
    setBundle(reset);
    setSelectedEntityId("entity-calibration-cube");
    setIsDirty(false);
    syncLoadedBundleToEngine(reset);
    appendLog("info", "project", "Reset project to Foundation Stage.");
  }, [bundle, syncLoadedBundleToEngine, appendLog]);

  const handleLaunchEngine = useCallback(async () => {
    if (!inTauri) {
      await launchBrowserWasmEngine();
      return;
    }
    try {
      const status = await launchNativeEngine();
      setConnection((prev) => ({
        ...prev,
        lifecycleState: status.running ? "starting" : "stopped",
        pid: status.pid,
        detail: "Spawned vanguard-engine child process via stdio NDJSON IPC.",
      }));
      appendLog("info", "engine", `Spawned vanguard-engine (PID ${status.pid ?? "?"})`);
    } catch (err) {
      appendLog("error", "engine", String(err));
    }
  }, [inTauri, launchBrowserWasmEngine, appendLog]);

  const handleStopEngine = useCallback(async () => {
    if (!inTauri) {
      shutdownWasmBevyViewport(setWasmState);
      setConnection((prev) => ({
        ...prev,
        lifecycleState: "stopped",
        detail: "Bevy WebGL2 WASM viewport stopped by editor.",
      }));
      appendLog("info", "engine", "Stopped Bevy WebGL2 WASM viewport.");
      return;
    }
    await stopNativeEngine();
    setConnection((prev) => ({
      ...prev,
      lifecycleState: "stopped",
      pid: null,
      detail: "Native Bevy engine process stopped by editor.",
    }));
    appendLog("info", "engine", "Stopped vanguard-engine child process.");
  }, [inTauri, appendLog]);

  const handlePingEngine = useCallback(() => {
    void sendProtocolCommand({ type: "engine.ping" });
  }, [sendProtocolCommand]);

  const handleRequestSnapshot = useCallback(() => {
    void sendProtocolCommand({ type: "scene.request_snapshot" });
  }, [sendProtocolCommand]);

  const handleSelectCameraPreset = useCallback(
    (preset: CameraPreset) => {
      void sendProtocolCommand({ type: "viewport.set_camera_preset", preset });
    },
    [sendProtocolCommand]
  );

  const handleChangeQuality = useCallback(
    (nextQuality: QualityPreset) => {
      setQualityPreset(nextQuality);
      void sendProtocolCommand({ type: "viewport.set_quality", quality: nextQuality });
    },
    [sendProtocolCommand]
  );

  const selectedEntity = useMemo(
    () => bundle.scene.entities.find((e) => e.id === selectedEntityId) ?? null,
    [bundle.scene.entities, selectedEntityId]
  );

  const problems = useMemo<ProblemEntry[]>(() => {
    const items: ProblemEntry[] = [];
    const schemaError = validateProjectBundle(bundle);
    if (schemaError) {
      items.push({
        id: "schema-err",
        severity: "error",
        source: "vanguard-project",
        detail: schemaError,
      });
    }
    if (!inTauri && diagnostics && !diagnostics.wasmArtifactPresent) {
      items.push({
        id: "wasm-missing",
        severity: "diagnostic",
        source: "vanguard-browser-wasm",
        detail: `${diagnostics.wasmArtifactStatus}. Build with ./apps/browser-preview/build-wasm.sh or GitHub Actions wasm-build job.`,
      });
    }
    if (!inTauri && diagnostics && !diagnostics.webgl2Supported) {
      items.push({
        id: "webgl2-unavailable",
        severity: "error",
        source: "browser-gpu",
        detail: "WebGL2 context could not be initialized in this browser.",
      });
    }
    return items;
  }, [bundle, inTauri, diagnostics]);

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      <TopBar
        projectName={bundle.manifest.name}
        isDirty={isDirty}
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={setActiveWorkspace}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleSave}
        onNewProject={handleNewProject}
        onResetToExample={handleResetToExample}
        onExportBundle={handleExportBundle}
        onExportSceneJson={handleExportSceneJson}
        onImportProjectJson={handleImportProjectJson}
        savedProjects={savedProjects}
        onLoadSavedProject={handleLoadSavedProject}
        onAddPrimitive={handleAddPrimitive}
        onLaunchEngine={handleLaunchEngine}
        onStopEngine={handleStopEngine}
        onPingEngine={handlePingEngine}
        isTauri={inTauri}
        canLaunchBrowserWasm={Boolean(
          diagnostics?.wasmArtifactPresent && diagnostics?.webgl2Supported
        )}
        isEngineRunning={
          inTauri
            ? connection.lifecycleState === "ready"
            : isWasmEngineConnected()
        }
      />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {activeWorkspace === "scene" ? (
          <>
            <HierarchyPanel
              sceneName={bundle.scene.name}
              entities={bundle.scene.entities}
              selectedEntityId={selectedEntityId}
              onSelectEntity={handleSelectEntity}
              onToggleVisibility={handleToggleVisibility}
              onAddPrimitive={handleAddPrimitive}
              onDeleteEntity={handleDeleteEntity}
              className={`${
                showHierarchyMobile
                  ? "flex absolute inset-y-0 left-0 z-20 w-72 shadow-2xl"
                  : "hidden"
              } lg:static lg:flex w-72 border-r border-zinc-800 bg-zinc-900/95 lg:bg-zinc-900/70 flex-col min-h-0 shrink-0`}
            />

            <ViewportPanel
              connection={connection}
              viewportSize={viewportSize}
              selectedEntity={selectedEntity}
              lastCommand={lastCommand}
              qualityPreset={qualityPreset}
              diagnostics={diagnostics}
              wasmState={wasmState}
              onChangeQuality={handleChangeQuality}
              onLaunchEngine={handleLaunchEngine}
              onStopEngine={handleStopEngine}
              onPingEngine={handlePingEngine}
              onRequestSnapshot={handleRequestSnapshot}
              onSelectCameraPreset={handleSelectCameraPreset}
              onCanvasContextLost={(reason) => {
                setConnection((prev) => ({
                  ...prev,
                  lifecycleState: "failed",
                  detail: reason,
                }));
                appendLog("error", "engine", reason);
              }}
              onCanvasContextRestored={() => {
                appendLog("info", "engine", "Browser WebGL2 context restored.");
              }}
              showHierarchyMobile={showHierarchyMobile}
              showInspectorMobile={showInspectorMobile}
              onToggleHierarchyMobile={() => {
                setShowHierarchyMobile((prev) => !prev);
                setShowInspectorMobile(false);
              }}
              onToggleInspectorMobile={() => {
                setShowInspectorMobile((prev) => !prev);
                setShowHierarchyMobile(false);
              }}
            />

            <InspectorPanel
              entity={selectedEntity}
              onRenameEntity={handleRenameEntity}
              onUpdateTransform={handleUpdateTransform}
              onUpdateMaterial={handleUpdateMaterial}
              onUpdateLight={handleUpdateLight}
              className={`${
                showInspectorMobile
                  ? "flex absolute inset-y-0 right-0 z-20 w-80 shadow-2xl"
                  : "hidden"
              } lg:static lg:flex w-80 border-l border-zinc-800 bg-zinc-900/95 lg:bg-zinc-900/70 flex-col min-h-0 shrink-0`}
            />
          </>
        ) : (
          <PlannedWorkspaceNotice
            workspace={activeWorkspace}
            onReturnToScene={() => setActiveWorkspace("scene")}
          />
        )}
      </div>

      <BottomPanel
        consoleEntries={consoleEntries}
        problems={problems}
        onClearConsole={() => setConsoleEntries([])}
      />
    </div>
  );
}

export default App;
