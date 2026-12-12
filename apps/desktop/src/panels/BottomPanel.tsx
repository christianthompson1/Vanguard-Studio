import { useState } from "react";
import { Trash2 } from "lucide-react";

export interface ConsoleEntry {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  source: "protocol" | "engine" | "project";
  message: string;
}

export interface ProblemEntry {
  id: string;
  severity: "warning" | "error" | "diagnostic";
  source: string;
  detail: string;
}

export interface BottomPanelProps {
  consoleEntries: ConsoleEntry[];
  problems: ProblemEntry[];
  onClearConsole: () => void;
}

export function BottomPanel({
  consoleEntries,
  problems,
  onClearConsole,
}: BottomPanelProps) {
  const [activeTab, setActiveTab] = useState<"console" | "problems" | "timeline_planned">(
    "console"
  );

  return (
    <section className="h-52 border-t border-zinc-800 bg-zinc-950 flex flex-col shrink-0">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("console")}
            className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
              activeTab === "console"
                ? "bg-zinc-800 text-zinc-100 font-medium"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Console ({consoleEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("problems")}
            className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
              activeTab === "problems"
                ? "bg-zinc-800 text-zinc-100 font-medium"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Problems ({problems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("timeline_planned")}
            className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
              activeTab === "timeline_planned"
                ? "bg-zinc-800 text-zinc-100 font-medium"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Timeline (Planned)
          </button>
        </div>

        {activeTab === "console" ? (
          <button
            type="button"
            onClick={onClearConsole}
            className="flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 rounded hover:bg-zinc-800 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto font-mono text-xs p-2 space-y-1">
        {activeTab === "console" ? (
          consoleEntries.length === 0 ? (
            <div className="text-zinc-500 p-2">No protocol or engine events recorded yet.</div>
          ) : (
            consoleEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-2.5 px-2 py-0.5 rounded hover:bg-zinc-900/60 leading-5"
              >
                <span className="text-zinc-600 tabular-nums shrink-0">{entry.timestamp}</span>
                <span
                  className={`uppercase text-[10px] w-12 shrink-0 pt-0.5 ${
                    entry.level === "error"
                      ? "text-rose-400"
                      : entry.level === "warn"
                        ? "text-amber-400"
                        : "text-zinc-400"
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-zinc-500 w-16 shrink-0">{entry.source}</span>
                <span className="text-zinc-200 break-all">{entry.message}</span>
              </div>
            ))
          )
        ) : activeTab === "problems" ? (
          problems.length === 0 ? (
            <div className="text-zinc-500 p-2">No schema validation errors or environment diagnostics.</div>
          ) : (
            problems.map((problem) => (
              <div
                key={problem.id}
                className="flex items-start gap-3 px-2 py-1.5 rounded bg-zinc-900/50 border border-zinc-800/80"
              >
                <span
                  className={`text-[11px] uppercase shrink-0 ${
                    problem.severity === "error"
                      ? "text-rose-400"
                      : problem.severity === "warning"
                        ? "text-amber-400"
                        : "text-sky-400"
                  }`}
                >
                  {problem.severity}
                </span>
                <span className="text-zinc-400 shrink-0">{problem.source}</span>
                <span className="text-zinc-200 font-sans">{problem.detail}</span>
              </div>
            ))
          )
        ) : (
          <div className="p-3 font-sans text-xs text-zinc-400 space-y-1.5">
            <div className="font-medium text-zinc-200">
              Sequencer & Timeline (Planned — Phase 04)
            </div>
            <p className="text-zinc-400 max-w-2xl leading-relaxed">
              This dock will host keyframe tracks, camera cuts, audio sync, and OpenTimelineIO
              (.otio) interchange once real-time playback and animation graph evaluation are
              implemented in Bevy. No placeholder scrubber is rendered in Phase 01.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
