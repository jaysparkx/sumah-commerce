import { For, Show } from "solid-js";
import { api } from "~/api/client";
import type { InventoryItem } from "~/api/types";
import { createQuery } from "~/lib/query";
import { formatDateTime, formatNumber } from "~/lib/format";
import { t, type DictKey } from "~/i18n";
import { EmptyState } from "~/components/ui/EmptyState";
import { QueryView } from "~/components/ui/QueryView";
import { Sheet } from "~/components/ui/Sheet";

const reasonLabel = (reason: string) => {
  const key = `inventory.reason.${reason}` as DictKey;
  const text = t(key);
  return text === key ? reason : text;
};

export function MovementsSheet(props: { item: InventoryItem | null; onClose: () => void }) {
  const query = createQuery(() => props.item?.variantId ?? false, (id) => api.inventory.movements(id));
  return (
    <Sheet
      open={props.item !== null}
      onOpenChange={(open) => !open && props.onClose()}
      title={t("inventory.movements")}
      description={props.item ? `${props.item.productTitle} · ${props.item.variantTitle}` : undefined}
    >
      <QueryView query={query}>
        {(moves) => (
          <Show when={moves.length > 0} fallback={<EmptyState title={t("inventory.noMovements")} />}>
            <ul class="divide-y divide-border">
              <For each={moves}>
                {(m) => (
                  <li class="flex items-center justify-between gap-3 py-3">
                    <div class="min-w-0">
                      <p class="text-sm font-medium">
                        {reasonLabel(m.reason)}
                        <Show when={m.orderNumber !== null}>
                          <span class="text-muted"> · {t("inventory.orderRef", { n: m.orderNumber! })}</span>
                        </Show>
                      </p>
                      <p class="text-xs text-muted">
                        {formatDateTime(m.createdAt)} · {m.actorName}
                      </p>
                    </div>
                    <span class={`font-bold tabular-nums ${m.delta < 0 ? "text-danger" : "text-success"}`} dir="ltr">
                      {m.delta > 0 ? "+" : ""}
                      {formatNumber(m.delta)}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        )}
      </QueryView>
    </Sheet>
  );
}
