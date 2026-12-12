import type { SceneEntity, Vec3 } from "@vanguard/editor-protocol";
import { CompactNumberInput, PanelHeader } from "@vanguard/editor-ui";

export interface InspectorPanelProps {
  entity: SceneEntity | null;
  onRenameEntity: (entityId: string, nextName: string) => void;
  onUpdateTransform: (
    entityId: string,
    patch: Partial<{ position: Vec3; rotationEulerDeg: Vec3; scale: Vec3 }>
  ) => void;
  onUpdateMaterial: (
    entityId: string,
    patch: { baseColor: [number, number, number, number]; metallic: number; roughness: number }
  ) => void;
  onUpdateLight: (
    entityId: string,
    patch: { intensity: number; color: [number, number, number]; shadowsEnabled: boolean }
  ) => void;
  className?: string;
}

function rgbToHex(rgb: [number, number, number]): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(rgb[0])}${toByte(rgb[1])}${toByte(rgb[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [0.7, 0.7, 0.7];
  return [
    Number.parseInt(clean.slice(0, 2), 16) / 255,
    Number.parseInt(clean.slice(2, 4), 16) / 255,
    Number.parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export function InspectorPanel({
  entity,
  onRenameEntity,
  onUpdateTransform,
  onUpdateMaterial,
  onUpdateLight,
  className,
}: InspectorPanelProps) {
  const updateVec3Axis = (
    current: Vec3,
    axis: 0 | 1 | 2,
    nextVal: number,
    minVal?: number
  ): Vec3 => {
    const clamped = minVal !== undefined ? Math.max(minVal, nextVal) : nextVal;
    const copy: Vec3 = [current[0], current[1], current[2]];
    copy[axis] = clamped;
    return copy;
  };

  return (
    <aside
      className={
        className ??
        "w-80 border-l border-zinc-800 bg-zinc-900/70 flex flex-col min-h-0 shrink-0"
      }
    >
      <PanelHeader
        title="Inspector"
        subtitle={entity ? entity.kind : "No selection"}
      />

      {!entity ? (
        <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-zinc-500">
          Select an entity in the Scene Hierarchy to inspect or edit its transform and components.
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
          {/* Identity */}
          <section className="p-3 space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-zinc-400">Entity Name</span>
              <input
                type="text"
                value={entity.name}
                onChange={(e) => onRenameEntity(entity.id, e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded text-zinc-100 focus:outline-none focus:border-amber-500/80"
              />
            </label>
            <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-mono truncate">
              <span>{entity.kind}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{entity.id}</span>
            </div>
          </section>

          {/* Transform */}
          <section className="p-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-zinc-200">Transform</h3>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Position (m)</span>
              <div className="grid grid-cols-3 gap-1.5">
                <CompactNumberInput
                  label="X"
                  axisColor="x"
                  value={entity.transform.position[0]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      position: updateVec3Axis(entity.transform.position, 0, v),
                    })
                  }
                />
                <CompactNumberInput
                  label="Y"
                  axisColor="y"
                  value={entity.transform.position[1]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      position: updateVec3Axis(entity.transform.position, 1, v),
                    })
                  }
                />
                <CompactNumberInput
                  label="Z"
                  axisColor="z"
                  value={entity.transform.position[2]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      position: updateVec3Axis(entity.transform.position, 2, v),
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Rotation (deg)</span>
              <div className="grid grid-cols-3 gap-1.5">
                <CompactNumberInput
                  label="X"
                  axisColor="x"
                  step={1}
                  value={entity.transform.rotationEulerDeg[0]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      rotationEulerDeg: updateVec3Axis(
                        entity.transform.rotationEulerDeg,
                        0,
                        v
                      ),
                    })
                  }
                />
                <CompactNumberInput
                  label="Y"
                  axisColor="y"
                  step={1}
                  value={entity.transform.rotationEulerDeg[1]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      rotationEulerDeg: updateVec3Axis(
                        entity.transform.rotationEulerDeg,
                        1,
                        v
                      ),
                    })
                  }
                />
                <CompactNumberInput
                  label="Z"
                  axisColor="z"
                  step={1}
                  value={entity.transform.rotationEulerDeg[2]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      rotationEulerDeg: updateVec3Axis(
                        entity.transform.rotationEulerDeg,
                        2,
                        v
                      ),
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Scale</span>
              <div className="grid grid-cols-3 gap-1.5">
                <CompactNumberInput
                  label="X"
                  axisColor="x"
                  min={0.01}
                  value={entity.transform.scale[0]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      scale: updateVec3Axis(entity.transform.scale, 0, v, 0.01),
                    })
                  }
                />
                <CompactNumberInput
                  label="Y"
                  axisColor="y"
                  min={0.01}
                  value={entity.transform.scale[1]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      scale: updateVec3Axis(entity.transform.scale, 1, v, 0.01),
                    })
                  }
                />
                <CompactNumberInput
                  label="Z"
                  axisColor="z"
                  min={0.01}
                  value={entity.transform.scale[2]}
                  onChange={(v) =>
                    onUpdateTransform(entity.id, {
                      scale: updateVec3Axis(entity.transform.scale, 2, v, 0.01),
                    })
                  }
                />
              </div>
            </div>
          </section>

          {/* Mesh component summary */}
          {entity.mesh ? (
            <section className="p-3 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">Mesh</h3>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Geometry Source</span>
                <span className="font-mono text-zinc-200">
                  {entity.mesh.primitive ?? entity.mesh.meshAssetRef ?? "custom"}
                </span>
              </div>
            </section>
          ) : null}

          {/* Material component */}
          {entity.material ? (
            <section className="p-3 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">Standard PBR Material</h3>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-400">Base Albedo</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Material base color"
                    value={rgbToHex([
                      entity.material.baseColor[0],
                      entity.material.baseColor[1],
                      entity.material.baseColor[2],
                    ])}
                    onChange={(e) => {
                      const [r, g, b] = hexToRgb(e.target.value);
                      onUpdateMaterial(entity.id, {
                        baseColor: [r, g, b, entity.material!.baseColor[3]],
                        metallic: entity.material!.metallic,
                        roughness: entity.material!.roughness,
                      });
                    }}
                    className="w-7 h-6 rounded border border-zinc-700 bg-zinc-950 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-300">
                    {rgbToHex([
                      entity.material.baseColor[0],
                      entity.material.baseColor[1],
                      entity.material.baseColor[2],
                    ])}
                  </span>
                </div>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-400">Metallic</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {entity.material.metallic.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={entity.material.metallic}
                  onChange={(e) =>
                    onUpdateMaterial(entity.id, {
                      baseColor: entity.material!.baseColor,
                      metallic: Number.parseFloat(e.target.value),
                      roughness: entity.material!.roughness,
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-400">Roughness</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {entity.material.roughness.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={1}
                  step={0.01}
                  value={entity.material.roughness}
                  onChange={(e) =>
                    onUpdateMaterial(entity.id, {
                      baseColor: entity.material!.baseColor,
                      metallic: entity.material!.metallic,
                      roughness: Number.parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            </section>
          ) : null}

          {/* Light component */}
          {entity.light ? (
            <section className="p-3 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">Light</h3>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Type</span>
                <span className="font-mono text-zinc-200">{entity.light.lightType}</span>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-400">Illuminance (lux)</span>
                <CompactNumberInput
                  label="LUX"
                  min={0}
                  step={500}
                  value={entity.light.intensity}
                  onChange={(v) =>
                    onUpdateLight(entity.id, {
                      intensity: Math.max(0, v),
                      color: entity.light!.color,
                      shadowsEnabled: entity.light!.shadowsEnabled,
                    })
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-zinc-400">Light Color</span>
                <input
                  type="color"
                  aria-label="Light color"
                  value={rgbToHex(entity.light.color)}
                  onChange={(e) =>
                    onUpdateLight(entity.id, {
                      intensity: entity.light!.intensity,
                      color: hexToRgb(e.target.value),
                      shadowsEnabled: entity.light!.shadowsEnabled,
                    })
                  }
                  className="w-7 h-6 rounded border border-zinc-700 bg-zinc-950 cursor-pointer"
                />
              </div>
              <label className="flex items-center justify-between text-xs text-zinc-300 pt-1">
                <span>Shadow Maps</span>
                <input
                  type="checkbox"
                  checked={entity.light.shadowsEnabled}
                  onChange={(e) =>
                    onUpdateLight(entity.id, {
                      intensity: entity.light!.intensity,
                      color: entity.light!.color,
                      shadowsEnabled: e.target.checked,
                    })
                  }
                  className="accent-amber-500"
                />
              </label>
            </section>
          ) : null}

          {/* Camera component */}
          {entity.camera ? (
            <section className="p-3 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">Perspective Camera</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="text-zinc-400">Field of View</div>
                <div className="text-right font-mono tabular-nums text-zinc-200">
                  {entity.camera.fovDegrees.toFixed(1)} deg
                </div>
                <div className="text-zinc-400">Clip Range</div>
                <div className="text-right font-mono tabular-nums text-zinc-200">
                  {entity.camera.nearClip}m - {entity.camera.farClip}m
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </aside>
  );
}
