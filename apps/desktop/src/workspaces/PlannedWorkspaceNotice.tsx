export interface PlannedWorkspaceNoticeProps {
  workspace: "nodes_planned" | "script_planned";
  onReturnToScene: () => void;
}

export function PlannedWorkspaceNotice({
  workspace,
  onReturnToScene,
}: PlannedWorkspaceNoticeProps) {
  const isNodes = workspace === "nodes_planned";

  return (
    <main className="flex-1 flex items-center justify-center bg-zinc-950 p-8">
      <div className="max-w-lg w-full border border-zinc-800 bg-zinc-900/60 rounded p-6 space-y-4">
        <div className="text-xs font-mono text-amber-400">
          {isNodes ? "Phase 02 / 03 Planned Subsystem" : "Phase 03 Planned Subsystem"}
        </div>
        <h1 className="text-base font-semibold text-zinc-100">
          {isNodes ? "Visual Node Graph Workspace" : "Scripting Workspace"}
        </h1>
        <p className="text-xs text-zinc-400 leading-relaxed">
          {isNodes
            ? "This workspace will integrate @xyflow/react (MIT) for material graphs, procedural world-building graphs, and gameplay logic graphs compiled into typed Vanguard protocol commands."
            : "This workspace will integrate CodeMirror 6 (MIT) for Vanguard script modules, shader editing (WGSL), and asset pipeline automation."}
        </p>
        <p className="text-xs text-zinc-500 leading-relaxed">
          Per Phase 01 architecture rules, no placeholder graph nodes or mock code execution are
          simulated before engine compilation support exists.
        </p>
        <div>
          <button
            type="button"
            onClick={onReturnToScene}
            className="px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors"
          >
            Return to Scene Workspace
          </button>
        </div>
      </div>
    </main>
  );
}
