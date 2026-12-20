import { type FieldValue, formatDate } from "@river/domain/workspace";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { inputClass, ValueInput } from "~/components/workspace/value-input";
import { type Exit, FieldFrame, type FieldProps } from "./field-frame";
import { editorDate, linkAddress } from "./field-input";

type StructuredValue = Extract<FieldValue, { kind: "date" | "link" | "number" | "boolean" }>;

/** Keep partial dates and URLs out of autosave until the user finishes the field. */
export function StructuredField({
  value,
  label,
  horizontal,
  fieldKey,
  exit,
  notify,
  onChange,
}: FieldProps & { value: StructuredValue }) {
  const [draft, setDraft] = useState<FieldValue>(value);
  const initialDate = value.kind === "date" && value.value ? formatDate(value.value) : "";
  const [date, setDate] = useState(initialDate);
  const [error, setError] = useState("");
  const email =
    fieldKey.toLowerCase() === "email" &&
    value.kind === "link" &&
    (!value.value ||
      (value.value.href.startsWith("mailto:") &&
        !value.value.href.includes("?") &&
        (!value.value.label || value.value.label === value.value.href.slice(7))));
  const finish = (reason: Exit) => {
    const invalid = (message: string) => {
      if (reason === "outside" || reason === "escape") {
        notify(`${label} wasn’t changed. ${message}`);
        exit(reason);
      } else setError(message);
    };
    if (draft === value && date === initialDate) return exit(reason);
    let next = draft;
    if (draft.kind === "date") {
      try {
        next = { kind: "date", value: editorDate(date) };
      } catch {
        return invalid("Enter a year, month, full date, or Present.");
      }
    }
    if (draft.kind === "link" && draft.value) {
      const href = draft.value.href.trim();
      const text = draft.value.label.trim();
      if (email) {
        const address = href.replace(/^mailto:/i, "").trim();
        if (address && (!/^[^\s@?#]+@[^\s@?#]+\.[^\s@?#]+$/.test(address) || address.length > 500))
          return invalid("Enter a complete email address.");
        next = {
          kind: "link",
          value: address ? { href: `mailto:${address}`, label: address } : null,
        };
      } else if (!href && !text) next = { kind: "link", value: null };
      else {
        const address = linkAddress(href);
        if (!address) return invalid("Enter a website, mailto, or tel link.");
        next = { kind: "link", value: { href: address, label: text } };
      }
    }
    if (next !== value) onChange(next);
    exit(reason);
  };
  return (
    <FieldFrame
      horizontal={horizontal}
      label={label}
      exit={finish}
      tools={
        <div className="w-64 space-y-2 px-2 py-1.5">
          <p className="text-xs font-semibold">{label}</p>
          {draft.kind === "date" ? (
            <>
              <input
                aria-label={label}
                className={inputClass}
                placeholder="Apr 2025"
                value={date}
                aria-invalid={!!error}
                onChange={(e) => {
                  setDate(e.target.value);
                  setError("");
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Year, month, or YYYY-MM-DD</p>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  aria-pressed={date.toLowerCase() === "present"}
                  onClick={() => {
                    onChange({ kind: "date", value: { precision: "present" } });
                    exit("done");
                  }}
                >
                  Present
                </Button>
              </div>
            </>
          ) : draft.kind === "link" && email ? (
            <input
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              aria-label={label}
              className={inputClass}
              value={draft.value?.href.replace(/^mailto:/i, "") ?? ""}
              maxLength={500}
              aria-invalid={!!error}
              onChange={(event) => {
                setDraft({ kind: "link", value: { href: event.target.value, label: "" } });
                setError("");
              }}
            />
          ) : draft.kind === "link" ? (
            <>
              <input
                className={inputClass}
                inputMode="url"
                aria-label={`${label} URL`}
                placeholder="example.com"
                value={draft.value?.href ?? ""}
                maxLength={2048}
                aria-invalid={!!error}
                onChange={(event) => {
                  setDraft({
                    kind: "link",
                    value: { label: draft.value?.label ?? "", href: event.target.value },
                  });
                  setError("");
                }}
              />
              <input
                className={inputClass}
                aria-label={`${label} label`}
                placeholder="Display text (optional)"
                value={draft.value?.label ?? ""}
                maxLength={500}
                onChange={(event) => {
                  setDraft({
                    kind: "link",
                    value: { href: draft.value?.href ?? "", label: event.target.value },
                  });
                  setError("");
                }}
              />
            </>
          ) : (
            <ValueInput
              label={label}
              value={draft}
              onChange={(next) => {
                setDraft(next);
                setError("");
              }}
            />
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      }
    />
  );
}
