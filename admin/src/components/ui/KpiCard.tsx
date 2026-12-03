import { A } from "@solidjs/router";
import { Show, type Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "~/i18n";
import { IconExpand, IconTrendDown, IconTrendUp } from "./icons";

export type KpiTone = "emerald" | "rose" | "amber" | "sky" | "violet";

const TILE: Record<KpiTone, string> = {
  emerald: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
  rose: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  amber: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  sky: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
  violet: "bg-violet-500/12 text-violet-600 dark:text-violet-300",
};

/** Percent change pill (green up / rose down). `value` is a whole percent. */
export function DeltaPill(props: { value: number }) {
  const up = () => props.value >= 0;
  return (
    <span
      class={`inline-flex h-6 items-center gap-0.5 rounded-full px-2 text-xs font-bold tabular-nums ${
        up() ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/12 text-rose-700 dark:text-rose-300"
      }`}
      dir="ltr"
    >
      {up() ? <IconTrendUp class="size-3.5" aria-hidden="true" /> : <IconTrendDown class="size-3.5" aria-hidden="true" />}
      {up() ? "+" : ""}
      {props.value}%
    </span>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  icon?: Component<{ class?: string }>;
  tone?: KpiTone;
  /** Round ↗ button linking to the detailed page. */
  href?: string;
  footer?: string;
  delta?: number | null;
  deltaHint?: string;
  valueTone?: "default" | "positive" | "negative";
}

/** Compact KPI card: soft icon tile, title, expand link, big tabular value, footer line. */
export function KpiCard(props: KpiCardProps) {
  const valueClass = () =>
    props.valueTone === "negative" ? "text-danger" : props.valueTone === "positive" ? "text-emerald-600 dark:text-emerald-300" : "text-text";
  return (
    <div class="surface-card flex min-w-0 flex-col p-4 md:p-5">
      <div class="flex items-center gap-2.5">
        <Show when={props.icon}>
          <span class={`grid size-8 shrink-0 place-items-center rounded-[10px] ${TILE[props.tone ?? "emerald"]}`}>
            <Dynamic component={props.icon} class="size-4" />
          </span>
        </Show>
        <p class="min-w-0 flex-1 text-sm leading-snug line-clamp-2 text-text md:text-[15px]">{props.label}</p>
        <Show when={props.href}>
          {(href) => (
            <A
              href={href()}
              class="grid size-7 shrink-0 place-items-center rounded-full text-muted ring-1 ring-border md:size-8 transition-colors hover:bg-surface-2 hover:text-text"
              aria-label={`${t("dash.open")}: ${props.label}`}
            >
              <IconExpand class="size-4 rtl:-scale-x-100" />
            </A>
          )}
        </Show>
      </div>
      <p class={`mt-3 truncate md:mt-4 text-[clamp(1.05rem,4.4vw,1.5rem)] md:text-[clamp(1.4rem,2.1vw,2rem)] leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums ${valueClass()}`} title={props.value}>
        {props.value}
      </p>
      <div class="mt-2 flex min-h-6 flex-wrap items-center gap-2 text-xs text-muted">
        <Show when={props.delta !== null && props.delta !== undefined}>
          <DeltaPill value={props.delta!} />
        </Show>
        <span class="truncate">{props.delta !== null && props.delta !== undefined ? props.deltaHint : props.footer}</span>
      </div>
    </div>
  );
}

export function KpiSkeletonGrid(props: { count?: number }) {
  return (
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: props.count ?? 4 }).map(() => (
        <div class="skeleton surface-card h-[148px]" />
      ))}
    </div>
  );
}
