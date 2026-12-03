import { For } from "solid-js";

export interface BarListItem {
  label: string;
  value: number;
  display: string;
  sub?: string;
}

/** Ranked horizontal bars (CSS only). Widths are display ratios, not money math. */
export function BarList(props: { items: BarListItem[]; empty: string }) {
  const max = () => Math.max(1, ...props.items.map((i) => i.value));
  return (
    <ul class="space-y-3">
      <For each={props.items} fallback={<li class="py-6 text-center text-sm text-muted">{props.empty}</li>}>
        {(item) => (
          <li>
            <div class="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span class="truncate text-text">{item.label}</span>
              <span class="shrink-0 font-medium tabular-nums">{item.display}</span>
            </div>
            <div class="h-2 overflow-hidden rounded-full bg-surface-2">
              <div class="h-full rounded-full bg-link/70" style={{ width: `${Math.max(2, (item.value / max()) * 100)}%` }} />
            </div>
            {item.sub && <p class="mt-0.5 text-xs text-muted">{item.sub}</p>}
          </li>
        )}
      </For>
    </ul>
  );
}
