import type { ReactNode } from "react";

export interface PanelHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function PanelHeader({ title, subtitle, actions }: PanelHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800 bg-zinc-900/90 shrink-0">
      <div className="flex items-baseline gap-2 min-w-0">
        <h2 className="text-xs font-semibold tracking-wide text-zinc-200 whitespace-nowrap">
          {title}
        </h2>
        {subtitle ? (
          <span className="text-[11px] text-zinc-500 truncate">{subtitle}</span>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-1 shrink-0">{actions}</div> : null}
    </div>
  );
}

export interface CompactNumberInputProps {
  label: string;
  axisColor?: "x" | "y" | "z" | "neutral";
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (nextValue: number) => void;
  disabled?: boolean;
}

const AXIS_TEXT: Record<NonNullable<CompactNumberInputProps["axisColor"]>, string> = {
  x: "text-rose-400",
  y: "text-emerald-400",
  z: "text-sky-400",
  neutral: "text-zinc-400",
};

export function CompactNumberInput({
  label,
  axisColor = "neutral",
  value,
  step = 0.1,
  min,
  max,
  onChange,
  disabled = false,
}: CompactNumberInputProps) {
  return (
    <label className="flex items-center bg-zinc-950 border border-zinc-800 rounded focus-within:border-amber-500/80 transition-colors overflow-hidden">
      <span
        className={`px-1.5 py-1 text-[11px] font-mono font-semibold select-none border-r border-zinc-800/80 bg-zinc-900/70 ${AXIS_TEXT[axisColor]}`}
      >
        {label}
      </span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0}
        onChange={(e) => {
          const parsed = Number.parseFloat(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(parsed);
          }
        }}
        className="w-full min-w-0 bg-transparent px-2 py-1 text-xs font-mono tabular-nums text-zinc-100 focus:outline-none disabled:opacity-50"
      />
    </label>
  );
}
