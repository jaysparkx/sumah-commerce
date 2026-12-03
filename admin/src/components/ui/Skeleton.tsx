import { For } from "solid-js";

export function Skeleton(props: { class?: string }) {
  return <div class={`skeleton rounded-lg bg-surface-2 ${props.class ?? "h-4 w-full"}`} aria-hidden="true" />;
}

/** Placeholder rows for list pages while loading. */
export function SkeletonRows(props: { rows?: number }) {
  return (
    <div class="divide-y divide-border" role="status" aria-busy="true">
      <For each={Array.from({ length: props.rows ?? 6 })}>
        {() => (
          <div class="flex items-center gap-4 px-4 py-3.5">
            <Skeleton class="size-10 shrink-0 rounded-lg" />
            <div class="flex-1 space-y-2">
              <Skeleton class="h-3.5 w-2/5" />
              <Skeleton class="h-3 w-1/4" />
            </div>
            <Skeleton class="hidden h-6 w-20 rounded-full sm:block" />
          </div>
        )}
      </For>
    </div>
  );
}
