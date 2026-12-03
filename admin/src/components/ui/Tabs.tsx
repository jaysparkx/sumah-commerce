import { Tabs as KTabs } from "@kobalte/core/tabs";
import { For, Show } from "solid-js";

export interface TabItem {
  value: string;
  label: string;
  count?: number;
}

/** Horizontal, scrollable tab strip (status tabs, range switchers). */
export function TabStrip(props: {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
  "aria-label": string;
  variant?: "underline" | "pill";
}) {
  const pill = () => props.variant === "pill";
  return (
    <KTabs value={props.value} onChange={props.onChange} activationMode="manual">
      <KTabs.List
        aria-label={props["aria-label"]}
        class={
          pill()
            ? "inline-flex gap-1 rounded-control bg-surface-2 p-1"
            : "flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]"
        }
      >
        <For each={props.items}>
          {(item) => (
            <KTabs.Trigger
              value={item.value}
              class={
                pill()
                  ? "h-8 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-text data-[selected]:bg-surface data-[selected]:text-text data-[selected]:shadow-card"
                  : "-mb-px inline-flex h-10 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-text data-[selected]:border-primary data-[selected]:text-text"
              }
            >
              {item.label}
              <Show when={item.count !== undefined}>
                <span class="rounded-full bg-surface-2 px-1.5 text-xs text-muted tabular-nums">{item.count}</span>
              </Show>
            </KTabs.Trigger>
          )}
        </For>
      </KTabs.List>
    </KTabs>
  );
}
