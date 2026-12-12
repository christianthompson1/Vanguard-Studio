import {
  PROJECT_FORMAT_VERSION,
  SCENE_FORMAT_VERSION,
  type ProjectBundle,
} from "@vanguard/editor-protocol";

export const FOUNDATION_PROJECT_BUNDLE: ProjectBundle = {
  manifest: {
    formatVersion: PROJECT_FORMAT_VERSION,
    projectId: "a72c5e61-0e98-401d-937e-8e56bb14f001",
    name: "Foundation Stage",
    engineCompatibility: {
      minEngineVersion: "0.1.0",
      recommendedBevy: "0.20.1",
      protocolVersion: "1.0.0",
    },
    activeScene: "scenes/foundation.vgscene",
    scenes: ["scenes/foundation.vgscene"],
    assets: [],
    settings: {
      unitScaleMeters: 1.0,
      upAxis: "Y",
      defaultClearColor: [0.06, 0.065, 0.075, 1.0],
    },
    metadata: {
      author: "Vanguard Studio",
      createdUtc: "2026-12-10T00:00:00Z",
      modifiedUtc: "2026-12-10T00:00:00Z",
    },
  },
  scene: {
    formatVersion: SCENE_FORMAT_VERSION,
    sceneId: "f94b63e2-45c4-4d0c-9a56-912c0b3a0002",
    name: "Foundation Stage",
    activeCameraId: "entity-viewport-camera",
    environment: {
      clearColor: [0.06, 0.065, 0.075, 1.0],
      ambientColor: [0.85, 0.9, 1.0],
      ambientBrightness: 180.0,
    },
    entities: [
      {
        id: "entity-viewport-camera",
        name: "Viewport Camera",
        kind: "camera",
        parentId: null,
        visible: true,
        transform: {
          position: [-3.6, 2.9, 4.9],
          rotationEulerDeg: [-24.0, -37.0, 0.0],
          scale: [1.0, 1.0, 1.0],
        },
        camera: {
          fovDegrees: 45.0,
          nearClip: 0.1,
          farClip: 1000.0,
          isPrimary: true,
        },
      },
      {
        id: "entity-key-sun",
        name: "Key Sun Light",
        kind: "light",
        parentId: null,
        visible: true,
        transform: {
          position: [5.0, 8.5, 4.5],
          rotationEulerDeg: [-52.0, 38.0, 0.0],
          scale: [1.0, 1.0, 1.0],
        },
        light: {
          lightType: "directional",
          color: [1.0, 0.96, 0.9],
          intensity: 14000.0,
          shadowsEnabled: true,
        },
      },
      {
        id: "entity-stage-floor",
        name: "Stage Floor",
        kind: "mesh",
        parentId: null,
        visible: true,
        transform: {
          position: [0.0, 0.0, 0.0],
          rotationEulerDeg: [0.0, 0.0, 0.0],
          scale: [1.0, 1.0, 1.0],
        },
        mesh: {
          primitive: "plane",
          meshAssetRef: null,
        },
        material: {
          materialAssetRef: null,
          baseColor: [0.11, 0.12, 0.135, 1.0],
          metallic: 0.08,
          roughness: 0.78,
        },
      },
      {
        id: "entity-calibration-cube",
        name: "Calibration Block",
        kind: "mesh",
        parentId: null,
        visible: true,
        transform: {
          position: [0.0, 0.55, 0.0],
          rotationEulerDeg: [0.0, 24.0, 0.0],
          scale: [1.0, 1.0, 1.0],
        },
        mesh: {
          primitive: "cube",
          meshAssetRef: null,
        },
        material: {
          materialAssetRef: null,
          baseColor: [0.76, 0.48, 0.2, 1.0],
          metallic: 0.25,
          roughness: 0.36,
        },
      },
      {
        id: "entity-chrome-sphere",
        name: "Reference Sphere",
        kind: "mesh",
        parentId: null,
        visible: true,
        transform: {
          position: [1.65, 0.55, -0.4],
          rotationEulerDeg: [0.0, 0.0, 0.0],
          scale: [1.0, 1.0, 1.0],
        },
        mesh: {
          primitive: "sphere",
          meshAssetRef: null,
        },
        material: {
          materialAssetRef: null,
          baseColor: [0.72, 0.76, 0.82, 1.0],
          metallic: 0.88,
          roughness: 0.18,
        },
      },
    ],
  },
};
