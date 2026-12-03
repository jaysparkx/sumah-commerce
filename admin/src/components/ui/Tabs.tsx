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
            ? "inline-flex gap-1 rounded-full bg-surface-2 p-1"
            : "flex gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]"
        }
      >
        <For each={props.items}>
          {(item) => (
            <KTabs.Trigger
              value={item.value}
              class={
                pill()
                  ? "h-8 rounded-full px-3.5 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-text data-[selected]:bg-surface data-[selected]:text-text data-[selected]:shadow-card"
                  : "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium whitespace-nowrap text-muted ring-1 ring-border transition-colors hover:text-text data-[selected]:bg-ink data-[selected]:ring-transparent"
              }
            >
              {item.label}
              <Show when={item.count !== undefined}>
                <span class="rounded-full bg-current/10 px-1.5 text-xs tabular-nums opacity-80">{item.count}</span>
              </Show>
            </KTabs.Trigger>
          )}
        </For>
      </KTabs.List>
    </KTabs>
  );
}
