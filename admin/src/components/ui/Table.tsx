import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { createMemo, createSignal, For, Show, type JSX } from "solid-js";
import { t } from "~/i18n";
import { IconKebab, IconSort } from "./icons";

export interface Column<T> {
  header: string;
  cell: (row: T) => JSX.Element;
  class?: string;
  /** Align numbers to the inline end. */
  numeric?: boolean;
  /** Makes the column sortable (within the rows currently shown). */
  sortValue?: (row: T) => string | number;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  /** Card renderer below lg; the table is shown from lg and up. */
  card: (row: T) => JSX.Element;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
}

/**
 * Table in the house style: rounded grey header row, airy rows, optional sort carets.
 * Below lg it renders a list of cards instead.
 */
export function DataTable<T>(props: DataTableProps<T>) {
  const [sort, setSort] = createSignal<{ index: number; dir: 1 | -1 } | null>(null);
  const rows = createMemo(() => {
    const s = sort();
    const col = s ? props.columns[s.index] : undefined;
    if (!s || !col?.sortValue) return props.rows;
    const key = col.sortValue;
    return [...props.rows].sort((a, b) => {
      const x = key(a);
      const y = key(b);
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * s.dir;
    });
  });
  const toggleSort = (index: number) =>
    setSort((s) => (s?.index === index ? (s.dir === 1 ? { index, dir: -1 } : null) : { index, dir: 1 }));
  const ariaSort = (index: number) => {
    const s = sort();
    return s?.index === index ? (s.dir === 1 ? "ascending" : "descending") : undefined;
  };
  const activate = (row: T, e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      props.onRowClick?.(row);
    }
  };

  return (
    <>
      <div class="hidden overflow-x-auto px-3 pb-2 lg:block">
        <table class="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr class="text-xs text-muted">
              <For each={props.columns}>
                {(col, i) => (
                  <th
                    scope="col"
                    aria-sort={ariaSort(i())}
                    class={`bg-surface-2 px-4 py-3 font-medium whitespace-nowrap first:rounded-s-xl last:rounded-e-xl ${col.numeric ? "text-end" : "text-start"} ${col.class ?? ""}`}
                  >
                    <Show when={col.sortValue} fallback={col.header}>
                      <button type="button" class="inline-flex items-center gap-1 hover:text-text" onClick={() => toggleSort(i())}>
                        {col.header}
                        <IconSort class="size-3.5 opacity-70" aria-hidden="true" />
                      </button>
                    </Show>
                  </th>
                )}
              </For>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {(row) => (
                <tr
                  class={`group ${props.onRowClick ? "cursor-pointer" : ""}`}
                  tabIndex={props.onRowClick ? 0 : undefined}
                  aria-label={props.rowLabel?.(row)}
                  onClick={() => props.onRowClick?.(row)}
                  onKeyDown={(e) => activate(row, e)}
                >
                  <For each={props.columns}>
                    {(col) => (
                      <td
                        class={`border-b border-border px-4 py-3.5 align-middle whitespace-nowrap transition-colors group-last:border-0 ${props.onRowClick ? "group-hover:bg-surface-2/60" : ""} ${col.numeric ? "text-end tabular-nums" : ""} ${col.class ?? ""}`}
                      >
                        {col.cell(row)}
                      </td>
                    )}
                  </For>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
      <ul class="divide-y divide-border lg:hidden">
        <For each={rows()}>
          {(row) => (
            <li>
              <Show when={props.onRowClick} fallback={<div class="px-4 py-3.5">{props.card(row)}</div>}>
                <button
                  type="button"
                  class="block w-full px-4 py-3.5 text-start transition-colors active:bg-surface-2"
                  aria-label={props.rowLabel?.(row)}
                  onClick={() => props.onRowClick?.(row)}
                >
                  {props.card(row)}
                </button>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </>
  );
}

export interface RowAction {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

/** Kebab (⋮) menu for a table row; stops the click from opening the row. */
export function RowMenu(props: { actions: RowAction[]; label?: string }) {
  return (
    <div class="flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <DropdownMenu gutter={4} placement="bottom-end">
        <DropdownMenu.Trigger
          class="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
          aria-label={props.label ?? t("common.actions")}
        >
          <IconKebab class="size-4" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="anim-pop z-50 min-w-44 rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-border outline-none">
            <For each={props.actions}>
              {(action) => (
                <DropdownMenu.Item
                  onSelect={action.onSelect}
                  class={`cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2 ${action.danger ? "text-danger" : "text-text"}`}
                >
                  {action.label}
                </DropdownMenu.Item>
              )}
            </For>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </div>
  );
}

/** Small square thumbnail with a neutral fallback. */
export function Thumb(props: { src: string | null | undefined; alt?: string; class?: string }) {
  return (
    <Show
      when={props.src}
      fallback={<div class={`shrink-0 rounded-xl bg-surface-2 ${props.class ?? "size-10"}`} aria-hidden="true" />}
    >
      {(src) => (
        <img
          src={src()}
          alt={props.alt ?? ""}
          loading="lazy"
          class={`shrink-0 rounded-xl bg-surface-2 object-cover ${props.class ?? "size-10"}`}
        />
      )}
    </Show>
  );
}
