/** Scoped pointer reordering. Reparenting remains an explicit template command. */
import type { PointerEvent as DocumentReactPointerEvent } from "react";

export type DocumentDropPosition = "before" | "after";
export type DocumentDragRef = { current: (() => void) | null };
export type DocumentDragRect = {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export type DocumentDragTarget = { id: string; label: string; element: HTMLElement };

/** Only the supplied sibling scope can receive a drop; descendants never become implicit targets. */
export function documentDropAtPoint(
  sourceId: string,
  targets: DocumentDragRect[],
  point: { x: number; y: number },
  horizontal = false,
) {
  if (!targets.length) return null;
  const left = Math.min(...targets.map((target) => target.left));
  const right = Math.max(...targets.map((target) => target.right));
  const top = Math.min(...targets.map((target) => target.top));
  const bottom = Math.max(...targets.map((target) => target.bottom));
  if (point.x < left - 24 || point.x > right + 24 || point.y < top - 16 || point.y > bottom + 16)
    return null;
  // Wrapped skills and links can share an x coordinate. Resolve the row first, including its edges.
  let row = targets;
  if (horizontal) {
    const distance = (item: DocumentDragRect) =>
      Math.max(item.top - point.y, point.y - item.bottom, 0);
    const nearest = Math.min(...targets.map(distance));
    row = targets.filter((item) => distance(item) === nearest);
  }
  const coordinate = horizontal ? point.x : point.y;
  const start = (target: DocumentDragRect) => (horizontal ? target.left : target.top);
  const end = (target: DocumentDragRect) => (horizontal ? target.right : target.bottom);
  const target = row.reduce((best, item) => {
    const distance = (rect: DocumentDragRect) =>
      Math.max(start(rect) - coordinate, coordinate - end(rect), 0);
    return distance(item) < distance(best) ? item : best;
  });
  if (target.id === sourceId) return null;
  const position: DocumentDropPosition =
    coordinate < (start(target) + end(target)) / 2 ? "before" : "after";
  const index = row.indexOf(target);
  const neighbor = row[index + (position === "before" ? -1 : 1)];
  const edge =
    position === "before"
      ? neighbor
        ? (end(neighbor) + start(target)) / 2
        : start(target) - 6
      : neighbor
        ? (end(target) + start(neighbor)) / 2
        : end(target) + 6;
  return {
    id: target.id,
    position,
    left: horizontal ? edge : target.left,
    top: horizontal ? target.top : edge,
    width: horizontal ? 3 : target.right - target.left,
    height: horizontal ? target.bottom - target.top : 3,
  };
}

export function documentStartDrag(
  event: DocumentReactPointerEvent<HTMLElement>,
  drag: DocumentDragRef,
  options: {
    sourceId: string;
    source: HTMLElement;
    label: string;
    hint: string;
    horizontal?: boolean;
    targets: () => DocumentDragTarget[];
    select: () => void;
    drop: (targetId: string, position: DocumentDropPosition) => void;
  },
) {
  if (event.button !== 0) return;
  // Claim this gesture before a nested node view or ProseMirror can change its meaning.
  event.preventDefault();
  event.stopPropagation();
  drag.current?.();
  const handle = event.currentTarget;
  const pointerId = event.pointerId;
  const start = { x: event.clientX, y: event.clientY };
  let point = start;
  let moved = false;
  let frame = 0;
  let layer: HTMLDivElement | null = null;
  let ghost: HTMLDivElement | null = null;
  let line: HTMLDivElement | null = null;
  let status: HTMLDivElement | null = null;
  let landing: ReturnType<typeof documentDropAtPoint> = null;
  let ghostWidth = 0;
  let targets: DocumentDragTarget[] = [];
  handle.setPointerCapture(pointerId);

  const render = () => {
    if (!ghost || !line || !status) return;
    landing = documentDropAtPoint(
      options.sourceId,
      targets.flatMap((target) => {
        const { left, right, top, bottom } = target.element.getBoundingClientRect();
        return bottom > top ? [{ id: target.id, left, right, top, bottom }] : [];
      }),
      point,
      options.horizontal,
    );
    const target = targets.find((item) => item.id === landing?.id);
    const message =
      landing && target
        ? `${landing.position === "before" ? "Before" : "After"} ${target.label} · Release to move`
        : options.hint;
    if (status.textContent !== message) status.textContent = message;
    const height = ghost.offsetHeight;
    const x =
      point.x + ghostWidth + 28 < window.innerWidth ? point.x + 20 : point.x - ghostWidth - 20;
    const y = point.y + height + 28 < window.innerHeight ? point.y + 20 : point.y - height - 20;
    ghost.style.left = `${Math.max(8, x)}px`;
    ghost.style.top = `${Math.max(8, y)}px`;
    line.hidden = !landing;
    if (landing)
      Object.assign(line.style, {
        left: `${landing.left}px`,
        top: `${landing.top}px`,
        width: `${landing.width}px`,
        height: `${landing.height}px`,
      });
  };
  const lift = () => {
    moved = true;
    const rect = options.source.getBoundingClientRect();
    targets = options.targets();
    ghostWidth = Math.max(224, Math.min(rect.width, 460));
    layer = document.createElement("div");
    layer.className = "document-drag-layer";
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    ghost = document.createElement("div");
    ghost.className = "document-visual-editor document-drag-ghost";
    ghost.style.width = `${ghostWidth}px`;
    const title = document.createElement("div");
    title.className = "document-drag-title";
    title.textContent = options.label;
    const preview = document.createElement("div");
    preview.className = "document-drag-preview";
    const clone = options.source.cloneNode(true);
    if (clone instanceof HTMLElement) {
      clone.querySelectorAll(".visual-node-tools").forEach((element) => {
        element.remove();
      });
      for (const element of [clone, ...clone.querySelectorAll<HTMLElement>("*")]) {
        element.removeAttribute("id");
        element.removeAttribute("contenteditable");
        element.removeAttribute("tabindex");
        element.classList.remove("visual-selected", "visual-active");
      }
      preview.appendChild(clone);
    }
    status = document.createElement("div");
    status.className = "document-drag-status";
    ghost.appendChild(title);
    ghost.appendChild(preview);
    ghost.appendChild(status);
    line = document.createElement("div");
    line.className = `document-drop-line ${options.horizontal ? "document-drop-line-vertical" : ""}`;
    line.hidden = true;
    layer.appendChild(ghost);
    layer.appendChild(line);
    document.body.appendChild(layer);
    options.source.dataset.documentDragging = "true";
    document.documentElement.classList.add("document-is-dragging");
    options.select();
    render();
    // Briefly crossing the edge to reach the first item should not move the target under the pointer.
    let edgeStart = 0;
    const autoScroll = (time: number) => {
      const hovered = document.elementFromPoint(point.x, point.y);
      const panel = hovered?.closest<HTMLElement>(
        ".visual-tree, .visual-inspector, .editor-outline-scroll, .visual-stage",
      );
      if (panel) {
        const { top, bottom, left, right } = panel.getBoundingClientRect();
        const dy = point.y < top + 42 ? -10 : point.y > bottom - 42 ? 10 : 0;
        const dx = point.x < left + 22 ? -8 : point.x > right - 22 ? 8 : 0;
        if (!dx && !dy) edgeStart = 0;
        else if (!edgeStart) edgeStart = time;
        else if (time - edgeStart > 240) panel.scrollBy(dx, dy);
      } else edgeStart = 0;
      frame = requestAnimationFrame(autoScroll);
    };
    frame = requestAnimationFrame(autoScroll);
  };
  const cleanup = () => {
    cancelAnimationFrame(frame);
    layer?.remove();
    options.source.removeAttribute("data-document-dragging");
    document.documentElement.classList.remove("document-is-dragging");
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("scroll", render, true);
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    drag.current = null;
  };
  const onMove = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId) return;
    point = { x: pointer.clientX, y: pointer.clientY };
    if (!moved && Math.hypot(point.x - start.x, point.y - start.y) > 6) lift();
    if (moved) {
      pointer.preventDefault();
      render();
    }
  };
  const finish = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId) return;
    point = { x: pointer.clientX, y: pointer.clientY };
    if (moved) render();
    const drop = landing;
    cleanup();
    if (!moved) handle.focus({ preventScroll: true });
    if (moved) {
      // Suppress the click synthesized after pointerup, which could select a child under the drop.
      const suppress = (click: MouseEvent) => {
        click.preventDefault();
        click.stopImmediatePropagation();
      };
      window.addEventListener("click", suppress, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", suppress, true), 0);
      if (drop) options.drop(drop.id, drop.position);
    }
  };
  const cancel = () => cleanup();
  const onKey = (key: KeyboardEvent) => {
    if (key.key === "Escape") {
      key.preventDefault();
      key.stopPropagation();
      cleanup();
    }
  };
  drag.current = cleanup;
  window.addEventListener("pointermove", onMove, { passive: false });
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", cancel);
  window.addEventListener("scroll", render, true);
}
