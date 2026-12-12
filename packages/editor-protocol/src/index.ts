export const PROTOCOL_VERSION = "1.0.0";
export const PROTOCOL_MAJOR_VERSION = 1;
export const PROJECT_FORMAT_VERSION = "vanguard.project/1.0";
export const SCENE_FORMAT_VERSION = "vanguard.scene/1.0";
export const MAX_MESSAGE_BYTES = 1_048_576;

export type Vec3 = [number, number, number];
export type RgbaColor = [number, number, number, number];
export type RgbColor = [number, number, number];

export type PrimitiveShape = "cube" | "sphere" | "plane" | "cylinder";
export type CameraPreset = "perspective" | "top" | "front" | "side" | "reset";
export type QualityPreset = "standard" | "reduced";
export type EngineLifecycleState = "starting" | "ready" | "stopped" | "failed";
export type ViewportIntegrationMode =
  | "separate_native_window"
  | "embedded_native_child"
  | "gpu_texture_bridge"
  | "browser_wasm_canvas"
  | "not_integrated";

export type SelectionSource = "editor" | "engine_viewport";
export type LogLevel = "info" | "warn" | "error";

export interface MaterialState {
  baseColor: RgbaColor;
  metallic: number;
  roughness: number;
}

export interface LightState {
  intensity: number;
  color: RgbColor;
  shadowsEnabled: boolean;
}

export interface SceneEntityState {
  entityId: string;
  name: string;
  kind: "mesh" | "light" | "camera" | "group" | string;
  parentId?: string | null;
  position: Vec3;
  rotationEulerDeg: Vec3;
  scale: Vec3;
  primitive?: PrimitiveShape | null;
  material?: MaterialState | null;
  light?: LightState | null;
}

export type EditorCommand =
  | {
      type: "scene.create_primitive";
      shape: PrimitiveShape;
      name?: string;
      entityId?: string;
      position?: Vec3;
    }
  | {
      type: "scene.load_snapshot";
      sceneName: string;
      entities: SceneEntityState[];
    }
  | {
      type: "scene.request_snapshot";
    }
  | {
      type: "entity.select";
      entityId: string | null;
    }
  | {
      type: "entity.rename";
      entityId: string;
      name: string;
    }
  | {
      type: "entity.set_transform";
      entityId: string;
      position?: Vec3;
      rotationEulerDeg?: Vec3;
      scale?: Vec3;
    }
  | {
      type: "entity.set_material";
      entityId: string;
      baseColor: RgbaColor;
      metallic: number;
      roughness: number;
    }
  | {
      type: "entity.set_light";
      entityId: string;
      intensity: number;
      color: RgbColor;
      shadowsEnabled: boolean;
    }
  | {
      type: "entity.delete";
      entityId: string;
    }
  | {
      type: "viewport.set_camera_preset";
      preset: CameraPreset;
    }
  | {
      type: "viewport.set_quality";
      quality: QualityPreset;
    }
  | {
      type: "engine.ping";
    }
  | {
      type: "engine.shutdown";
    };

export type CommandEnvelope = EditorCommand & {
  protocolVersion: string;
  requestId: string;
};

export type EngineEvent =
  | {
      type: "engine.status";
      status: EngineLifecycleState;
      detail: string;
      viewportMode: ViewportIntegrationMode;
      backend?: string | null;
      pid?: number | null;
    }
  | {
      type: "engine.pong";
      requestId: string;
      uptimeMs: number;
    }
  | {
      type: "command.completed";
      requestId: string;
      summary?: string | null;
    }
  | {
      type: "command.failed";
      requestId: string;
      code: string;
      error: string;
    }
  | {
      type: "scene.snapshot";
      requestId: string;
      sceneName: string;
      entities: SceneEntityState[];
      selectedEntityId?: string | null;
    }
  | {
      type: "entity.selected";
      entityId: string | null;
      source: SelectionSource;
    }
  | {
      type: "viewport.resized";
      width: number;
      height: number;
      scaleFactor: number;
    }
  | {
      type: "viewport.first_frame";
      backend: string;
      frameNumber: number;
    }
  | {
      type: "engine.log";
      level: LogLevel;
      message: string;
    };

export type EventEnvelope = EngineEvent & {
  protocolVersion: string;
};

export interface TransformData {
  position: Vec3;
  rotationEulerDeg: Vec3;
  scale: Vec3;
}

export interface SceneEntity {
  id: string;
  name: string;
  kind: "mesh" | "light" | "camera" | "group";
  parentId?: string | null;
  visible: boolean;
  transform: TransformData;
  mesh?: {
    primitive?: PrimitiveShape | null;
    meshAssetRef?: string | null;
  } | null;
  material?: {
    materialAssetRef?: string | null;
    baseColor: RgbaColor;
    metallic: number;
    roughness: number;
  } | null;
  light?: {
    lightType: string;
    color: RgbColor;
    intensity: number;
    shadowsEnabled: boolean;
  } | null;
  camera?: {
    fovDegrees: number;
    nearClip: number;
    farClip: number;
    isPrimary: boolean;
  } | null;
}

export interface SceneDocument {
  formatVersion: string;
  sceneId: string;
  name: string;
  activeCameraId?: string | null;
  environment: {
    clearColor: RgbaColor;
    ambientColor: RgbColor;
    ambientBrightness: number;
  };
  entities: SceneEntity[];
}

export interface ProjectManifest {
  formatVersion: string;
  projectId: string;
  name: string;
  engineCompatibility: {
    minEngineVersion: string;
    recommendedBevy: string;
    protocolVersion: string;
  };
  activeScene: string;
  scenes: string[];
  assets: Array<{
    id: string;
    logicalPath: string;
    assetType: "gltf" | "texture_ktx2" | "texture_png" | "shader_wgsl" | "audio";
    sha256?: string | null;
  }>;
  settings: {
    unitScaleMeters: number;
    upAxis: string;
    defaultClearColor: RgbaColor;
  };
  metadata: {
    author: string;
    createdUtc: string;
    modifiedUtc: string;
  };
}

export interface ProjectBundle {
  manifest: ProjectManifest;
  scene: SceneDocument;
}

let requestSequence = 0;

export function nextRequestId(prefix = "cmd"): string {
  requestSequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${requestSequence.toString(36)}`;
}

export function createCommandEnvelope(
  command: EditorCommand,
  requestId = nextRequestId()
): CommandEnvelope {
  return {
    protocolVersion: PROTOCOL_VERSION,
    requestId,
    ...command,
  };
}

function isFiniteVec3(v: unknown): v is Vec3 {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function validateCommandEnvelope(envelope: CommandEnvelope): string | null {
  const major = Number(envelope.protocolVersion?.split(".")[0]);
  if (major !== PROTOCOL_MAJOR_VERSION) {
    return `Unsupported protocol version '${envelope.protocolVersion}' (expected ${PROTOCOL_MAJOR_VERSION}.x)`;
  }
  if (!envelope.requestId || envelope.requestId.trim().length === 0) {
    return "requestId must not be empty";
  }

  switch (envelope.type) {
    case "entity.rename":
      if (!envelope.entityId.trim()) return "entityId must not be empty";
      if (!envelope.name.trim()) return "name must not be empty";
      break;
    case "entity.delete":
      if (!envelope.entityId.trim()) return "entityId must not be empty";
      break;
    case "entity.set_transform":
      if (!envelope.entityId.trim()) return "entityId must not be empty";
      if (envelope.position && !isFiniteVec3(envelope.position)) {
        return "position must contain 3 finite numbers";
      }
      if (envelope.rotationEulerDeg && !isFiniteVec3(envelope.rotationEulerDeg)) {
        return "rotationEulerDeg must contain 3 finite numbers";
      }
      if (envelope.scale) {
        if (!isFiniteVec3(envelope.scale) || envelope.scale.some((s) => s <= 0.0001)) {
          return "scale components must be > 0.0001";
        }
      }
      break;
    case "entity.set_material":
      if (!envelope.entityId.trim()) return "entityId must not be empty";
      if (
        !Array.isArray(envelope.baseColor) ||
        envelope.baseColor.length !== 4 ||
        envelope.baseColor.some((c) => !Number.isFinite(c) || c < 0 || c > 10)
      ) {
        return "baseColor must have 4 components in [0, 10]";
      }
      break;
    case "entity.set_light":
      if (!envelope.entityId.trim()) return "entityId must not be empty";
      if (!Number.isFinite(envelope.intensity) || envelope.intensity < 0) {
        return "light intensity must be >= 0";
      }
      break;
    case "viewport.set_quality":
      if (envelope.quality !== "standard" && envelope.quality !== "reduced") {
        return "quality must be 'standard' or 'reduced'";
      }
      break;
    default:
      break;
  }

  const byteSize = new TextEncoder().encode(JSON.stringify(envelope)).length;
  if (byteSize > MAX_MESSAGE_BYTES) {
    return `Command exceeds max size (${byteSize} > ${MAX_MESSAGE_BYTES} bytes)`;
  }
  return null;
}

export function validateSceneDocument(scene: SceneDocument): string | null {
  if (scene.formatVersion !== SCENE_FORMAT_VERSION) {
    return `Unsupported scene format version '${scene.formatVersion}'`;
  }
  if (!scene.name.trim()) {
    return "Scene name must not be empty";
  }
  const byId = new Map<string, string | null>();
  for (const entity of scene.entities) {
    if (!entity.id.trim() || !entity.name.trim()) {
      return `Entity '${entity.id}' has invalid id or name`;
    }
    if (byId.has(entity.id)) {
      return `Duplicate entity id '${entity.id}'`;
    }
    if (
      !isFiniteVec3(entity.transform.position) ||
      !isFiniteVec3(entity.transform.rotationEulerDeg) ||
      !isFiniteVec3(entity.transform.scale) ||
      entity.transform.scale.some((s) => s <= 0.0001)
    ) {
      return `Entity '${entity.id}' has invalid transform`;
    }
    byId.set(entity.id, entity.parentId ?? null);
  }
  for (const entity of scene.entities) {
    if (entity.parentId && !byId.has(entity.parentId)) {
      return `Entity '${entity.id}' references missing parent '${entity.parentId}'`;
    }
    const visited = new Set<string>();
    let cursor: string | null | undefined = entity.id;
    while (cursor) {
      if (visited.has(cursor)) {
        return `Hierarchy cycle detected at '${cursor}'`;
      }
      visited.add(cursor);
      cursor = byId.get(cursor);
    }
  }
  return null;
}

export function validateProjectBundle(bundle: ProjectBundle): string | null {
  if (bundle.manifest.formatVersion !== PROJECT_FORMAT_VERSION) {
    return `Unsupported project format version '${bundle.manifest.formatVersion}'`;
  }
  if (!bundle.manifest.name.trim()) {
    return "Project name must not be empty";
  }
  for (const path of [
    bundle.manifest.activeScene,
    ...bundle.manifest.scenes,
    ...bundle.manifest.assets.map((a) => a.logicalPath),
  ]) {
    if (!path || path.startsWith("/") || path.includes("..") || path.includes("\\")) {
      return `Unsafe or non-portable relative path '${path}'`;
    }
  }
  return validateSceneDocument(bundle.scene);
}
