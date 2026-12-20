import { Button } from "~/components/ui/button";

// Filtered actions leave selections outside the visible results alone.
export function SelectFacts({
  visible,
  selected,
  onChange,
  limit,
}: {
  visible: string[];
  selected: Set<string>;
  onChange: (ids: string[]) => void;
  limit: number;
}) {
  if (visible.length < 2) return null;
  const all = visible.every((id) => selected.has(id));
  const next = new Set(selected);
  for (const id of visible) {
    if (all) next.delete(id);
    else next.add(id);
  }
  return next.size > limit ? (
    <span className="text-xs text-muted-foreground">
      Narrow your search to select up to {limit} facts.
    </span>
  ) : (
    <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...next])}>
      {all ? "Deselect" : "Select"} all {visible.length}
    </Button>
  );
}
