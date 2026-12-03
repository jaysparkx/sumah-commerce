import { createSignal, Show, type JSX, type ParentProps } from "solid-js";
import { t } from "~/i18n";
import { IconChevronDown, IconX } from "./icons";

interface RuleCardProps {
  /** Field name, e.g. "Minimum subtotal". */
  field: string;
  /** Fixed operator for the field, e.g. "is at least". */
  operator: string;
  /** One-line value shown while collapsed. */
  summary: string;
  onRemove?: () => void;
}

/** Condition card in the rule-builder style: field header, operator segment, value editor. */
export function RuleCard(props: ParentProps<RuleCardProps>) {
  const [open, setOpen] = createSignal(true);
  return (
    <div class="flex items-stretch gap-1 rounded-[18px] bg-surface-2 p-1">
      <span class="grid w-5 shrink-0 place-items-center text-muted/60" aria-hidden="true">
        <svg viewBox="0 0 6 14" class="h-3.5 w-1.5 fill-current">
          <circle cx="1" cy="1" r="1" /><circle cx="5" cy="1" r="1" /><circle cx="1" cy="7" r="1" />
          <circle cx="5" cy="7" r="1" /><circle cx="1" cy="13" r="1" /><circle cx="5" cy="13" r="1" />
        </svg>
      </span>
      <div class="min-w-0 flex-1 overflow-hidden rounded-[14px] bg-surface shadow-card">
        <div class="flex items-center gap-2 px-4 py-2.5">
          <p class="min-w-0 flex-1 truncate text-sm font-medium">
            {props.field}
            <Show when={!open()}>
              <span class="ms-2 text-muted">
                {props.operator} · {props.summary}
              </span>
            </Show>
          </p>
          <button
            type="button"
            class="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-2"
            aria-expanded={open()}
            aria-label={open() ? t("common.collapse") : t("common.expand")}
            onClick={() => setOpen((v) => !v)}
          >
            <IconChevronDown class={`size-4 transition-transform ${open() ? "" : "rtl:rotate-90 ltr:-rotate-90"}`} />
          </button>
          <Show when={props.onRemove}>
            <button type="button" class="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger" aria-label={t("common.remove")} onClick={() => props.onRemove?.()}>
              <IconX class="size-4" />
            </button>
          </Show>
        </div>
        <Show when={open()}>
          <div class="flex flex-col border-t border-border sm:flex-row">
            <div class="flex items-center justify-between gap-2 border-border px-4 py-2.5 text-sm text-muted sm:w-44 sm:shrink-0 sm:border-e">
              {props.operator}
              <IconChevronDown class="size-4 opacity-50" aria-hidden="true" />
            </div>
            <div class="min-w-0 flex-1 px-3 py-2.5 max-sm:border-t max-sm:border-border">{props.children}</div>
          </div>
        </Show>
      </div>
    </div>
  );
}

/** Container with the vertical rail that joins stacked rule cards. */
export function RuleGroup(props: ParentProps<{ footer?: JSX.Element }>) {
  return (
    <div class="relative">
      <span class="absolute inset-y-5 start-[10px] w-px bg-border-strong" aria-hidden="true" />
      <div class="relative">{props.children}</div>
      <Show when={props.footer}>
        <div class="mt-3">{props.footer}</div>
      </Show>
    </div>
  );
}

/** "And" badge sitting on the rail between two rule cards. */
export function AndConnector() {
  return (
    <div class="flex h-9 items-center" aria-hidden="true">
      <span class="-ms-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-muted ring-1 ring-border">{t("promotions.and")}</span>
    </div>
  );
}
