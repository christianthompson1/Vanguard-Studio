import { useMemo, useState } from "react";
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  Plus,
  Search,
  Sun,
  Trash2,
} from "lucide-react";
import type { PrimitiveShape, SceneEntity } from "@vanguard/editor-protocol";
import { PanelHeader } from "@vanguard/editor-ui";

export interface HierarchyPanelProps {
  sceneName: string;
  entities: SceneEntity[];
  selectedEntityId: string | null;
  onSelectEntity: (entityId: string | null) => void;
  onToggleVisibility: (entityId: string) => void;
  onAddPrimitive: (shape: PrimitiveShape) => void;
  onDeleteEntity: (entityId: string) => void;
  className?: string;
}

export function HierarchyPanel({
  sceneName,
  entities,
  selectedEntityId,
  onSelectEntity,
  onToggleVisibility,
  onAddPrimitive,
  onDeleteEntity,
  className,
}: HierarchyPanelProps) {
  const [query, setQuery] = useState("");
  const [sceneExpanded, setSceneExpanded] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const filteredEntities = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return entities;
    return entities.filter(
      (e) =>
        e.name.toLowerCase().includes(trimmed) ||
        e.kind.toLowerCase().includes(trimmed) ||
        e.id.toLowerCase().includes(trimmed)
    );
  }, [entities, query]);

  const renderKindIcon = (kind: SceneEntity["kind"]) => {
    switch (kind) {
      case "camera":
        return <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
      case "light":
        return <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case "group":
        return <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
      default:
        return <Box className="w-3.5 h-3.5 text-zinc-300 shrink-0" />;
    }
  };

  return (
    <aside
      className={
        className ??
        "w-72 border-r border-zinc-800 bg-zinc-900/70 flex flex-col min-h-0 shrink-0"
      }
    >
      <PanelHeader
        title="Scene Hierarchy"
        subtitle={`${entities.length} entities`}
        actions={
          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAddMenuOpen((prev) => !prev)}
              title="Add Primitive Entity"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
            {selectedEntityId ? (
              <button
                type="button"
                onClick={() => onDeleteEntity(selectedEntityId)}
                title="Delete Selected Entity"
                aria-label="Delete Selected Entity"
                className="p-1 rounded border border-zinc-800 text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            ) : null}

            {addMenuOpen ? (
              <div
                onMouseLeave={() => setAddMenuOpen(false)}
                className="absolute right-0 top-full mt-1 w-40 bg-zinc-900 border border-zinc-700 rounded shadow-xl py-1 z-40"
              >
                {(["cube", "sphere", "cylinder", "plane"] as PrimitiveShape[]).map(
                  (shape) => (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => {
                        onAddPrimitive(shape);
                        setAddMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 capitalize"
                    >
                      Primitive: {shape}
                    </button>
                  )
                )}
              </div>
            ) : null}
          </div>
        }
      />

      {/* Search filter */}
      <div className="p-2 border-b border-zinc-800/80">
        <div className="flex items-center gap-2 px-2 py-1 bg-zinc-950 border border-zinc-800 rounded focus-within:border-amber-500/70">
          <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter scene entities..."
            aria-label="Filter scene entities"
            className="w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Tree list */}
      <div className="flex-1 overflow-y-auto py-1">
        <button
          type="button"
          onClick={() => setSceneExpanded((prev) => !prev)}
          className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800/60"
        >
          {sceneExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
          )}
          <span className="truncate">{sceneName}</span>
        </button>

        {sceneExpanded ? (
          filteredEntities.length === 0 ? (
            <div className="px-4 py-6 text-xs text-zinc-500 text-center">
              No entities match "{query}".
            </div>
          ) : (
            <ul className="space-y-0.5 px-1.5 pb-2">
              {filteredEntities.map((entity) => {
                const isSelected = entity.id === selectedEntityId;
                return (
                  <li
                    key={entity.id}
                    className={`group flex items-center justify-between gap-1 rounded px-2 py-1 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-amber-500/15 text-amber-200 border border-amber-500/35"
                        : "text-zinc-300 hover:bg-zinc-800/70 border border-transparent"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectEntity(entity.id)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      {renderKindIcon(entity.kind)}
                      <span className="truncate">{entity.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVisibility(entity.id);
                      }}
                      title={entity.visible ? "Hide entity" : "Show entity"}
                      aria-label={entity.visible ? "Hide entity" : "Show entity"}
                      className="p-0.5 text-zinc-500 hover:text-zinc-200 opacity-70 group-hover:opacity-100"
                    >
                      {entity.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}
      </div>
    </aside>
  );
}
