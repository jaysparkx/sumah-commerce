import { For, Show, type JSX } from "solid-js";

export interface Column<T> {
  header: string;
  cell: (row: T) => JSX.Element;
  class?: string;
  /** Align numbers to the inline end. */
  numeric?: boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  /** Card renderer below lg; the table is shown from lg and up. */
  card: (row: T) => JSX.Element;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
}

export function DataTable<T>(props: DataTableProps<T>) {
  const activate = (row: T, e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      props.onRowClick?.(row);
    }
  };
  return (
    <>
      <div class="hidden overflow-x-auto lg:block">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-border text-xs text-muted">
              <For each={props.columns}>
                {(col) => (
                  <th scope="col" class={`px-4 py-3 font-medium ${col.numeric ? "text-end" : "text-start"} ${col.class ?? ""}`}>
                    {col.header}
                  </th>
                )}
              </For>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <For each={props.rows}>
              {(row) => (
                <tr
                  class={props.onRowClick ? "cursor-pointer transition-colors hover:bg-surface-2 focus-visible:bg-surface-2" : ""}
                  tabIndex={props.onRowClick ? 0 : undefined}
                  aria-label={props.rowLabel?.(row)}
                  onClick={() => props.onRowClick?.(row)}
                  onKeyDown={(e) => activate(row, e)}
                >
                  <For each={props.columns}>
                    {(col) => (
                      <td class={`px-4 py-3 align-middle ${col.numeric ? "text-end tabular-nums" : ""} ${col.class ?? ""}`}>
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
        <For each={props.rows}>
          {(row) => (
            <li>
              <Show when={props.onRowClick} fallback={<div class="px-4 py-3">{props.card(row)}</div>}>
                <button
                  type="button"
                  class="block w-full px-4 py-3 text-start transition-colors active:bg-surface-2"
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

/** Small square thumbnail with a neutral fallback. */
export function Thumb(props: { src: string | null | undefined; alt?: string; class?: string }) {
  return (
    <Show
      when={props.src}
      fallback={<div class={`shrink-0 rounded-lg bg-surface-2 ${props.class ?? "size-10"}`} aria-hidden="true" />}
    >
      {(src) => (
        <img
          src={src()}
          alt={props.alt ?? ""}
          loading="lazy"
          class={`shrink-0 rounded-lg border border-border object-cover ${props.class ?? "size-10"}`}
        />
      )}
    </Show>
  );
}
