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
            class="h-8 rounded-full border border-border bg-surface px-3 text-sm text-muted transition-colors hover:text-text aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-fg"
          >
            {opt.label}
          </button>
        )}
      </For>
    </div>
  );
}
