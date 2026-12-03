import { createUniqueId, For } from "solid-js";
import { addDays, todayYmd } from "~/lib/format";
import { t, type DictKey } from "~/i18n";
import { controlClass } from "./Input";

export interface DateRangeValue {
  from: string;
  to: string;
}

export type RangePreset = "today" | "7d" | "30d" | "month" | "lastMonth" | "90d" | "year";

/** Inclusive YYYY-MM-DD range for a preset, computed in Baghdad time. */
export function presetRange(preset: RangePreset): DateRangeValue {
  const today = todayYmd();
  const monthStart = `${today.slice(0, 8)}01`;
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "month":
      return { from: monthStart, to: today };
    case "lastMonth": {
      const lastDay = addDays(monthStart, -1);
      return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
    }
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

interface DateRangeProps {
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  presets?: RangePreset[];
  allowClear?: boolean;
}

/** Two native date inputs plus optional preset buttons. Empty strings mean "no bound". */
export function DateRange(props: DateRangeProps) {
  const id = createUniqueId();
  const isPreset = (p: RangePreset) => {
    const r = presetRange(p);
    return r.from === props.value.from && r.to === props.value.to;
  };
  return (
    <div class="flex flex-wrap items-center gap-2">
      <For each={props.presets ?? []}>
        {(p) => (
          <button
            type="button"
            aria-pressed={isPreset(p)}
            onClick={() => props.onChange(presetRange(p))}
            class="h-9 rounded-full bg-surface px-3.5 text-sm font-medium text-muted ring-1 ring-border hover:text-text aria-pressed:bg-ink aria-pressed:ring-transparent"
          >
            {t(`range.${p}` as DictKey)}
          </button>
        )}
      </For>
      {props.allowClear && (
        <button
          type="button"
          aria-pressed={!props.value.from && !props.value.to}
          onClick={() => props.onChange({ from: "", to: "" })}
          class="h-9 rounded-full bg-surface px-3.5 text-sm font-medium text-muted ring-1 ring-border hover:text-text aria-pressed:bg-ink aria-pressed:ring-transparent"
        >
          {t("range.any")}
        </button>
      )}
      <div class="flex items-center gap-1.5">
        <label for={`${id}-from`} class="sr-only">
          {t("common.from")}
        </label>
        <input
          id={`${id}-from`}
          type="date"
          class={`${controlClass} h-9 w-auto rounded-full`}
          value={props.value.from}
          max={props.value.to || undefined}
          onChange={(e) => props.onChange({ ...props.value, from: e.currentTarget.value })}
        />
        <span class="text-muted" aria-hidden="true">–</span>
        <label for={`${id}-to`} class="sr-only">
          {t("common.to")}
        </label>
        <input
          id={`${id}-to`}
          type="date"
          class={`${controlClass} h-9 w-auto rounded-full`}
          value={props.value.to}
          min={props.value.from || undefined}
          onChange={(e) => props.onChange({ ...props.value, to: e.currentTarget.value })}
        />
      </div>
    </div>
  );
}
