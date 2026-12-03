import { For } from "solid-js";

export interface ChipOption {
  value: string;
  label: string;
}

/** Toggle chips for quick filters. */
export function Chips(props: { options: ChipOption[]; value: string; onChange: (value: string) => void; "aria-label": string }) {
  return (
    <div class="flex flex-wrap gap-2" role="group" aria-label={props["aria-label"]}>
      <For each={props.options}>
        {(opt) => (
          <button
            type="button"
            aria-pressed={props.value === opt.value}
            onClick={() => props.onChange(opt.value)}
            class="h-9 rounded-full bg-surface px-3.5 text-sm font-medium text-muted ring-1 ring-border transition-colors hover:text-text aria-pressed:bg-ink aria-pressed:ring-transparent"
          >
            {opt.label}
          </button>
        )}
      </For>
    </div>
  );
}
