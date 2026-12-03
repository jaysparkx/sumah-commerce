import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { InventoryItem } from "~/api/types";
import { createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { Modal } from "~/components/ui/Dialog";
import { EmptyState, ErrorState } from "~/components/ui/EmptyState";
import { Input } from "~/components/ui/Input";
import { SkeletonRows } from "~/components/ui/Skeleton";
import { Thumb } from "~/components/ui/Table";

/** Variant-level search over the inventory endpoint (it returns stock per variant). */
export function VariantPicker(props: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (item: InventoryItem) => void }) {
  const [q, setQ] = createSignal("");
  const [debounced, setDebounced] = createSignal("");
  const push = debounce(setDebounced, 250);
  const query = createQuery(() => (props.open ? debounced() : false), (term) => api.inventory.list({ q: term, pageSize: 20 }));

  return (
    <Modal open={props.open} onOpenChange={props.onOpenChange} title={t("newOrder.addProduct")} size="lg">
      <Input
        type="search"
        autofocus
        placeholder={t("newOrder.pickerSearch")}
        aria-label={t("common.search")}
        value={q()}
        onInput={(e) => {
          setQ(e.currentTarget.value);
          push(e.currentTarget.value);
        }}
      />
      <div class="mt-3 min-h-64">
        <Show when={!query.error()} fallback={<ErrorState message={query.error()?.message} onRetry={query.refetch} />}>
          <Show when={query.data()} fallback={<SkeletonRows rows={5} />}>
            {(data) => (
              <ul class="divide-y divide-border">
                <For each={data().items} fallback={<EmptyState title={t("top.noResults")} />}>
                  {(item) => (
                    <li>
                      <button
                        type="button"
                        disabled={item.available <= 0}
                        class="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-start hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => props.onPick(item)}
                      >
                        <Thumb src={item.image} />
                        <div class="min-w-0 flex-1">
                          <p class="truncate text-sm font-medium">{item.productTitle}</p>
                          <p class="truncate text-xs text-muted">
                            {item.variantTitle} {item.sku && `· ${item.sku}`}
                          </p>
                        </div>
                        <span class={`text-xs tabular-nums ${item.available <= item.lowStockThreshold ? "text-danger" : "text-muted"}`}>
                          {t("newOrder.available", { n: formatNumber(item.available) })}
                        </span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            )}
          </Show>
        </Show>
      </div>
    </Modal>
  );
}
