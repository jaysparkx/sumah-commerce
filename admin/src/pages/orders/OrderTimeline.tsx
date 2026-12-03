import { For, Show } from "solid-js";
import type { OrderEvent } from "~/api/types";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { StatusBadge } from "~/components/ui/StatusBadge";

export function OrderTimeline(props: { events: OrderEvent[] }) {
  const sorted = () => [...props.events].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <ol class="relative space-y-4 border-s border-border ps-5">
      <For each={sorted()}>
        {(event) => (
          <li class="relative">
            <span class="absolute -start-[25px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-link" aria-hidden="true" />
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <span class="font-medium">{t(`event.${event.kind}`)}</span>
              <Show when={event.kind === "status" && event.toStatus}>
                {(to) => (
                  <>
                    <Show when={event.fromStatus}>{(from) => <StatusBadge status={from()} />}</Show>
                    <span class="text-muted rtl:rotate-180" aria-hidden="true">→</span>
                    <StatusBadge status={to()} />
                  </>
                )}
              </Show>
            </div>
            <Show when={event.note}>
              <p class="mt-1 rounded-lg bg-surface-2 px-3 py-2 text-sm">{event.note}</p>
            </Show>
            <p class="mt-1 text-xs text-muted">
              {formatDateTime(event.createdAt)}
              <Show when={event.actorName}> · {t("event.by", { name: event.actorName })}</Show>
            </p>
          </li>
        )}
      </For>
    </ol>
  );
}
