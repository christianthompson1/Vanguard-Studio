import { useRef, useState } from "react";
import {
  ChevronDown,
  Play,
  Redo2,
  Save,
  Undo2,
} from "lucide-react";
import type { PrimitiveShape } from "@vanguard/editor-protocol";
import type { StoredProjectSummary } from "../services/browserProjectStore";

export type WorkspaceId = "scene" | "nodes_planned" | "script_planned";

export interface TopBarProps {
  projectName: string;
  isDirty: boolean;
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onNewProject: () => void;
  onResetToExample: () => void;
  onExportBundle: () => void;
  onExportSceneJson: () => void;
  onImportProjectJson: (rawJson: string) => void;
  savedProjects: StoredProjectSummary[];
  onLoadSavedProject: (projectId: string) => void;
  onAddPrimitive: (shape: PrimitiveShape) => void;
  onLaunchEngine: () => void;
  onStopEngine: () => void;
  onPingEngine: () => void;
  isTauri: boolean;
  canLaunchBrowserWasm: boolean;
  isEngineRunning: boolean;
}

export function TopBar({
  projectName,
  isDirty,
  activeWorkspace,
  onSelectWorkspace,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSave,
  onNewProject,
  onResetToExample,
  onExportBundle,
  onExportSceneJson,
  onImportProjectJson,
  savedProjects,
  onLoadSavedProject,
  onAddPrimitive,
  onLaunchEngine,
  onStopEngine,
  onPingEngine,
  isTauri,
  canLaunchBrowserWasm,
  isEngineRunning,
}: TopBarProps) {
  const [openMenu, setOpenMenu] = useState<"file" | "edit" | "engine" | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canStart = isTauri ? !isEngineRunning : canLaunchBrowserWasm && !isEngineRunning;

  return (
    <header className="h-11 px-3 flex items-center justify-between gap-2 sm:gap-4 border-b border-zinc-800 bg-zinc-950 select-none shrink-0 z-30">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.vgproj,.vgscene"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          file.text().then((text) => {
            onImportProjectJson(text);
          });
          e.target.value = "";
        }}
      />

      {/* Left: Brand mark, project identity, and application menus */}
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-amber-500"
          >
            <path
              d="M12 2L21 7V17L12 22L3 17V7L12 2Z"
              stroke="currentColor"
              strokeWidth="1.75"
            />
            <path
              d="M12 22V12M12 12L21 7M12 12L3 7"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          <span className="hidden sm:inline text-xs font-semibold tracking-tight text-zinc-100 whitespace-nowrap">
            Vanguard Studio
          </span>
        </div>

        <div className="hidden sm:block h-4 w-px bg-zinc-800 shrink-0" />

        {/* Application menus */}
        <nav className="relative flex items-center gap-0.5 sm:gap-1 text-xs text-zinc-400">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "file" ? null : "file")}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-zinc-900 hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              <span>File</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === "file" ? (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-full mt-1 w-64 bg-zinc-900 border border-zinc-800 rounded shadow-xl py-1 z-50"
              >
                <button
                  type="button"
                  onClick={() => {
                    onNewProject();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  New Project (IndexedDB)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSave();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  {isTauri ? "Save Project (Atomic Disk)" : "Save Project (IndexedDB)"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Import Project Bundle JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportBundle();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Export Project Bundle (.vgproj.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportSceneJson();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Export Scene Document (.vgscene)
                </button>

                {!isTauri && savedProjects.length > 0 ? (
                  <>
                    <div className="my-1 border-t border-zinc-800" />
                    <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                      Browser Projects (IndexedDB)
                    </div>
                    <div className="max-h-36 overflow-y-auto">
                      {savedProjects.map((proj) => (
                        <button
                          key={proj.projectId}
                          type="button"
                          onClick={() => {
                            onLoadSavedProject(proj.projectId);
                            setOpenMenu(null);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{proj.name}</span>
                          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                            {proj.entityCount} ent
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}

                <div className="my-1 border-t border-zinc-800" />
                <button
                  type="button"
                  onClick={() => {
                    onResetToExample();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Reset to Foundation Scene
                </button>
              </div>
            ) : null}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "edit" ? null : "edit")}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-zinc-900 hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              <span>Edit</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === "edit" ? (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-full mt-1 w-48 bg-zinc-900 border border-zinc-800 rounded shadow-xl py-1 z-50"
              >
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => {
                    onUndo();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Undo
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={() => {
                    onRedo();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Redo
                </button>
                <div className="my-1 border-t border-zinc-800" />
                <button
                  type="button"
                  onClick={() => {
                    onAddPrimitive("cube");
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Create Cube
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddPrimitive("sphere");
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Create Sphere
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddPrimitive("cylinder");
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Create Cylinder
                </button>
              </div>
            ) : null}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === "engine" ? null : "engine")}
              className="flex items-center gap-1 px-2 py-1 rounded hover:bg-zinc-900 hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              <span>Engine</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === "engine" ? (
              <div
                onMouseLeave={() => setOpenMenu(null)}
                className="absolute left-0 top-full mt-1 w-60 bg-zinc-900 border border-zinc-800 rounded shadow-xl py-1 z-50"
              >
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    onLaunchEngine();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  {isTauri
                    ? "Launch Bevy Engine Window"
                    : "Start Bevy WebGL2 WASM Viewport"}
                </button>
                <button
                  type="button"
                  disabled={!isEngineRunning}
                  onClick={() => {
                    onPingEngine();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Ping Engine IPC
                </button>
                <button
                  type="button"
                  disabled={!isEngineRunning}
                  onClick={() => {
                    onStopEngine();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-rose-300 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Stop Engine
                </button>
              </div>
            ) : null}
          </div>
        </nav>

        <div className="h-4 w-px bg-zinc-800 shrink-0 hidden xl:block" />

        <div className="hidden xl:flex items-center gap-2 text-xs min-w-0">
          <span className="text-zinc-200 font-medium truncate">{projectName}</span>
          <span className="text-zinc-600" aria-hidden="true">
            ·
          </span>
          <span className={isDirty ? "text-amber-400" : "text-zinc-500"}>
            {isDirty ? "Unsaved changes" : "Saved"}
          </span>
        </div>
      </div>

      {/* Center: Workspace switcher */}
      <div className="hidden md:flex items-center gap-1 p-0.5 bg-zinc-900 border border-zinc-800 rounded">
        <button
          type="button"
          onClick={() => onSelectWorkspace("scene")}
          className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap ${
            activeWorkspace === "scene"
              ? "bg-zinc-800 text-zinc-100 font-medium"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Scene
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspace("nodes_planned")}
          className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap ${
            activeWorkspace === "nodes_planned"
              ? "bg-zinc-800 text-zinc-100 font-medium"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Node Graph (Planned)
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspace("script_planned")}
          className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap ${
            activeWorkspace === "script_planned"
              ? "bg-zinc-800 text-zinc-100 font-medium"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Script (Planned)
        </button>
      </div>

      {/* Right: Edit history, save, and explicit unimplemented preview state */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo"
          aria-label="Undo"
          className="p-1.5 rounded border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 transition-colors"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo"
          aria-label="Redo"
          className="p-1.5 rounded border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 transition-colors"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onSave}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 transition-colors whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>

        <button
          type="button"
          disabled
          title="Play / Runtime Preview is planned for Phase 02 after physics & simulation loop integration"
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-zinc-800 bg-zinc-900/60 text-zinc-500 cursor-not-allowed whitespace-nowrap"
        >
          <Play className="w-3 h-3" />
          <span>Play (Not Implemented)</span>
        </button>
      </div>
    </header>
  );
}
