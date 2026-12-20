import type { VisualStyle } from "@river/domain/workspace";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "~/components/ui/button";

export const settingClass =
  "mt-1 block h-9 w-full min-w-0 rounded-md border bg-background px-2 text-[13px] outline-none focus:border-primary focus:ring-1 focus:ring-primary";

/** Allow an intermediate value like "1" while typing "12" without publishing invalid template sizes. */
export function Measurement({
  label,
  value,
  min,
  max,
  onChange,
  required = false,
  placeholder = "Auto",
}: {
  label: string;
  value?: number;
  min: number;
  max: number;
  onChange: (value: number | undefined) => void;
  required?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string>();
  const invalid =
    draft !== undefined && (draft === "" ? required : Number(draft) < min || Number(draft) > max);
  return (
    <label className="block min-w-0 text-xs">
      {label}
      <input
        type="number"
        step="any"
        min={min}
        max={max}
        className={`${settingClass} aria-invalid:border-destructive`}
        value={draft ?? value ?? ""}
        placeholder={placeholder}
        aria-invalid={invalid}
        onChange={(event) => {
          const input = event.currentTarget;
          setDraft(input.value);
          if (input.value === "" && !required && !input.validity.badInput) onChange(undefined);
          else if (input.validity.valid && input.value !== "") onChange(input.valueAsNumber);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
        }}
        onBlur={() => setDraft(undefined)}
      />
      {invalid && (
        <span role="status" className="mt-1 block text-destructive">
          Use {min}–{max}.
        </span>
      )}
    </label>
  );
}

const alignments = [
  ["left", AlignLeft],
  ["center", AlignCenter],
  ["right", AlignRight],
] as const;

export function TemplateStyle({
  values,
  container,
  onChange,
  onReset,
}: {
  values: VisualStyle[];
  container: boolean;
  onChange: (patch: VisualStyle) => void;
  onReset: () => void;
}) {
  const common = <K extends keyof VisualStyle>(key: K) => {
    const first = values[0]?.[key];
    return values.every((value) => value[key] === first) ? first : undefined;
  };
  const measurement = (
    key: "fontSize" | "gap" | "padding" | "grow" | "width",
    label: string,
    min = 0,
    max = 72,
  ) => (
    <Measurement
      label={label}
      value={common(key)}
      min={min}
      max={max}
      placeholder={
        values.some((value) => value[key] !== common(key))
          ? "Mixed"
          : key === "fontSize"
            ? "Inherit"
            : "Auto"
      }
      onChange={(value) => onChange({ [key]: value })}
    />
  );
  return (
    <>
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Typography</h3>
          <Button
            size="xs"
            variant="ghost"
            className="-mr-2 text-muted-foreground"
            onClick={onReset}
            disabled={values.every(
              (value) => !Object.values(value).some((item) => item !== undefined),
            )}
            title="Reset all style overrides for the selection"
          >
            <RotateCcw /> Reset style
          </Button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_76px] gap-2">
          <label className="min-w-0 text-xs">
            Font
            <select
              className={settingClass}
              value={common("fontFamily") ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                onChange({ fontFamily: value === "serif" || value === "sans" ? value : undefined });
              }}
            >
              <option value="">Inherit</option>
              <option value="sans">Instrument Sans</option>
              <option value="serif">Newsreader</option>
            </select>
          </label>
          {measurement("fontSize", "Size (pt)", 6)}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              title="Bold"
              aria-label="Bold"
              aria-pressed={common("weight") === "bold"}
              onClick={() => onChange({ weight: common("weight") === "bold" ? "normal" : "bold" })}
            >
              <Bold />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="Italic"
              aria-label="Italic"
              aria-pressed={common("italic") ?? false}
              onClick={() => onChange({ italic: !common("italic") })}
            >
              <Italic />
            </Button>
          </div>
          <span className="h-5 w-px bg-border" />
          <div className="flex gap-0.5">
            {alignments.map(([align, Icon]) => (
              <Button
                key={align}
                variant="ghost"
                size="icon-sm"
                title={`Align ${align}`}
                aria-label={`Align ${align}`}
                aria-pressed={common("align") === align}
                onClick={() => onChange({ align: common("align") === align ? undefined : align })}
              >
                <Icon />
              </Button>
            ))}
          </div>
          <input
            type="color"
            aria-label="Text color"
            title="Text color"
            className="h-8 w-8 cursor-pointer rounded border bg-background px-1"
            value={common("color") ?? "#17191f"}
            onChange={(event) => onChange({ color: event.target.value })}
          />
        </div>
      </section>
      <section className="space-y-3 border-t pt-4">
        <h3 className="text-[13px] font-semibold">Layout</h3>
        <div className="grid grid-cols-2 gap-2">
          {measurement("padding", "Padding (pt)")}
          {container && measurement("gap", "Gap (pt)")}
          {measurement("width", "Width (pt)", 1, 600)}
          {measurement("grow", "Width weight", 0, 20)}
        </div>
        {(["borderBottom", "keepTogether"] as const).map((key) => (
          <label key={key} className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              className="accent-primary"
              checked={common(key) ?? false}
              onChange={(event) => onChange({ [key]: event.target.checked })}
            />
            {key === "borderBottom" ? "Bottom rule" : "Keep together on PDF page"}
          </label>
        ))}
      </section>
    </>
  );
}
