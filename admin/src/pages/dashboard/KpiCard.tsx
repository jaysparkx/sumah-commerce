import { Show, type JSX } from "solid-js";

export function KpiCard(props: { label: string; value: string; hint?: string; tone?: "default" | "positive" | "negative"; icon?: JSX.Element }) {
  const valueClass = () =>
    props.tone === "negative" ? "text-danger" : props.tone === "positive" ? "text-success" : "text-text";
  return (
    <div class="rounded-card border border-border bg-surface p-4 shadow-card">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm text-muted">{props.label}</p>
        {props.icon}
      </div>
      <p class={`mt-2 truncate text-lg font-bold whitespace-nowrap tabular-nums md:text-xl ${valueClass()}`} title={props.value}>{props.value}</p>
      <Show when={props.hint}>
        <p class="mt-1 text-xs text-muted">{props.hint}</p>
      </Show>
    </div>
  );
}

export function KpiSkeletonGrid(props: { count?: number }) {
  return (
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: props.count ?? 8 }).map(() => (
        <div class="skeleton h-[104px] rounded-card border border-border bg-surface" />
      ))}
    </div>
  );
}
