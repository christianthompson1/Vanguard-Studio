import {
  PROJECT_FORMAT_VERSION,
  SCENE_FORMAT_VERSION,
  validateProjectBundle,
  type ProjectBundle,
} from "@vanguard/editor-protocol";
import { FOUNDATION_PROJECT_BUNDLE } from "./defaultProject";

const DB_NAME = "vanguard-studio-db";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_META = "meta";
const ACTIVE_PROJECT_KEY = "activeProjectId";

export interface StoredProjectSummary {
  projectId: string;
  name: string;
  modifiedUtc: string;
  entityCount: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser context."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "manifest.projectId" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open IndexedDB database."));
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  });
}

export async function saveBrowserProject(bundle: ProjectBundle): Promise<void> {
  const err = validateProjectBundle(bundle);
  if (err) {
    throw new Error(`Invalid project bundle: ${err}`);
  }
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_PROJECTS, STORE_META], "readwrite");
    await txPromise(tx.objectStore(STORE_PROJECTS).put(bundle));
    await txPromise(
      tx.objectStore(STORE_META).put(bundle.manifest.projectId, ACTIVE_PROJECT_KEY)
    );
  } finally {
    db.close();
  }
}

export async function listBrowserProjects(): Promise<StoredProjectSummary[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_PROJECTS], "readonly");
    const all = (await txPromise(
      tx.objectStore(STORE_PROJECTS).getAll()
    )) as ProjectBundle[];

    if (all.length === 0) {
      await saveBrowserProject(structuredClone(FOUNDATION_PROJECT_BUNDLE));
      return [
        {
          projectId: FOUNDATION_PROJECT_BUNDLE.manifest.projectId,
          name: FOUNDATION_PROJECT_BUNDLE.manifest.name,
          modifiedUtc: FOUNDATION_PROJECT_BUNDLE.manifest.metadata.modifiedUtc,
          entityCount: FOUNDATION_PROJECT_BUNDLE.scene.entities.length,
        },
      ];
    }

    return all
      .filter((b) => validateProjectBundle(b) === null)
      .map((b) => ({
        projectId: b.manifest.projectId,
        name: b.manifest.name,
        modifiedUtc: b.manifest.metadata.modifiedUtc,
        entityCount: b.scene.entities.length,
      }))
      .sort((a, b) => b.modifiedUtc.localeCompare(a.modifiedUtc));
  } finally {
    db.close();
  }
}

export async function loadBrowserProject(
  projectId: string
): Promise<ProjectBundle | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_PROJECTS, STORE_META], "readwrite");
    const found = (await txPromise(
      tx.objectStore(STORE_PROJECTS).get(projectId)
    )) as ProjectBundle | undefined;
    if (!found || validateProjectBundle(found) !== null) return null;
    await txPromise(tx.objectStore(STORE_META).put(projectId, ACTIVE_PROJECT_KEY));
    return found;
  } finally {
    db.close();
  }
}

export async function loadActiveBrowserProject(): Promise<ProjectBundle> {
  try {
    const db = await openDatabase();
    try {
      const tx = db.transaction([STORE_PROJECTS, STORE_META], "readonly");
      const activeId = (await txPromise(
        tx.objectStore(STORE_META).get(ACTIVE_PROJECT_KEY)
      )) as string | undefined;

      if (activeId) {
        const active = (await txPromise(
          tx.objectStore(STORE_PROJECTS).get(activeId)
        )) as ProjectBundle | undefined;
        if (active && validateProjectBundle(active) === null) {
          return active;
        }
      }

      const all = (await txPromise(
        tx.objectStore(STORE_PROJECTS).getAll()
      )) as ProjectBundle[];
      const valid = all.find((b) => validateProjectBundle(b) === null);
      if (valid) return valid;
    } finally {
      db.close();
    }
  } catch {
    // Fallback below if IndexedDB is blocked in private mode
  }

  const seeded = structuredClone(FOUNDATION_PROJECT_BUNDLE);
  try {
    await saveBrowserProject(seeded);
  } catch {
    // Ignore storage quota / private mode failures
  }
  return seeded;
}

export async function deleteBrowserProject(projectId: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_PROJECTS], "readwrite");
    await txPromise(tx.objectStore(STORE_PROJECTS).delete(projectId));
  } finally {
    db.close();
  }
}

export function createNewProjectBundle(name: string): ProjectBundle {
  const now = new Date().toISOString();
  const base = structuredClone(FOUNDATION_PROJECT_BUNDLE);
  const cleanName = name.trim() || "Untitled Vanguard Project";
  base.manifest.projectId = `proj-${crypto.randomUUID()}`;
  base.manifest.name = cleanName;
  base.manifest.formatVersion = PROJECT_FORMAT_VERSION;
  base.manifest.metadata.createdUtc = now;
  base.manifest.metadata.modifiedUtc = now;
  base.scene.formatVersion = SCENE_FORMAT_VERSION;
  base.scene.sceneId = `scene-${crypto.randomUUID()}`;
  base.scene.name = `${cleanName} — Main Stage`;
  return base;
}

export function parseImportedProjectJson(rawJson: string): ProjectBundle {
  const parsed = JSON.parse(rawJson) as unknown;
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "manifest" in parsed &&
    "scene" in parsed
  ) {
    const bundle = parsed as ProjectBundle;
    const err = validateProjectBundle(bundle);
    if (err) throw new Error(err);
    return bundle;
  }
  throw new Error(
    "JSON must be a Vanguard ProjectBundle ({ manifest, scene })."
  );
}
