import {
  closestCenter,
  createSortable,
  DragDropProvider,
  DragDropSensors,
  SortableProvider,
  transformStyle,
  type DragEvent,
} from "@thisbeyond/solid-dnd";
import { For, type JSX } from "solid-js";
import { t } from "~/i18n";
import { IconGrip } from "./icons";

/** Moves `id` by `delta` positions; returns the new id order (for keyboard reorder buttons). */
export function moveId(ids: string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

function Item(props: { id: string; class?: string; disabled?: boolean; render: (handle: JSX.Element) => JSX.Element }) {
  const sortable = createSortable(props.id);
  const handle = (
    <button
      type="button"
      {...sortable.dragActivators}
      disabled={props.disabled}
      class="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted hover:bg-surface-2 active:cursor-grabbing disabled:hidden"
      aria-label={t("categories.dragHint")}
    >
      <IconGrip class="size-4" />
    </button>
  );
  return (
    <li
      ref={sortable.ref}
      style={transformStyle(sortable.transform)}
      class={`${props.class ?? ""} ${sortable.isActiveDraggable ? "relative z-10 shadow-pop" : ""}`}
    >
      {props.render(handle)}
    </li>
  );
}

/** Vertical drag-and-drop list (pointer). Pair with moveId-based buttons for keyboard users. */
export function SortableList<T>(props: {
  items: T[];
  getId: (item: T) => string;
  onReorder: (ids: string[]) => void;
  disabled?: boolean;
  class?: string;
  itemClass?: string;
  children: (item: T, handle: JSX.Element) => JSX.Element;
}) {
  const ids = () => props.items.map(props.getId);
  const onDragEnd = ({ draggable, droppable }: DragEvent) => {
    if (!draggable || !droppable || draggable.id === droppable.id) return;
    const order = ids();
    const next = [...order];
    const from = order.indexOf(String(draggable.id));
    const to = order.indexOf(String(droppable.id));
    next.splice(to, 0, next.splice(from, 1)[0]);
    props.onReorder(next);
  };
  return (
    <DragDropProvider onDragEnd={onDragEnd} collisionDetector={closestCenter}>
      <DragDropSensors />
      <SortableProvider ids={ids()}>
        <ul class={props.class}>
          <For each={props.items}>
            {(item) => <Item id={props.getId(item)} class={props.itemClass} disabled={props.disabled} render={(handle) => props.children(item, handle)} />}
          </For>
        </ul>
      </SortableProvider>
    </DragDropProvider>
  );
}
