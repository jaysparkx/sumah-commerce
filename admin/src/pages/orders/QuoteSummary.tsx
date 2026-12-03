import { For, Show } from "solid-js";
import type { Quote } from "~/api/types";
import { formatMoney } from "~/lib/money";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";

/** Server-computed totals for the staff order. The client never adds money up itself. */
export function QuoteSummary(props: { quote: Quote; feeOverride: number | null }) {
  const money = (v: number) => formatMoney(v, props.quote.currency);
  return (
    <div class="space-y-3 text-sm">
      <Show when={!props.quote.acceptingOrders}>
        <p class="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t("newOrder.notAccepting")}</p>
      </Show>
      <ul class="space-y-1.5">
        <For each={props.quote.lines}>
          {(line) => (
            <li class="flex justify-between gap-3">
              <span class="min-w-0 truncate">
                {line.quantity} × {line.productTitle}
                <Show when={!line.ok}>
                  <Badge tone="danger" class="ms-2">{t("newOrder.outOfStock")}</Badge>
                </Show>
              </span>
              <span class="tabular-nums">{money(line.lineTotal)}</span>
            </li>
          )}
        </For>
      </ul>
      <dl class="space-y-1.5 border-t border-border pt-3">
        <div class="flex justify-between"><dt class="text-muted">{t("orders.subtotal")}</dt><dd class="tabular-nums">{money(props.quote.subtotal)}</dd></div>
        <Show when={props.quote.discount > 0}>
          <div class="flex justify-between"><dt class="text-muted">{t("orders.discount")}</dt><dd class="text-success tabular-nums">-{money(props.quote.discount)}</dd></div>
        </Show>
        <div class="flex justify-between">
          <dt class="text-muted">{t("orders.deliveryFee")}</dt>
          <dd class="tabular-nums">{money(props.feeOverride ?? props.quote.deliveryFee)}</dd>
        </div>
        <Show
          when={props.feeOverride === null}
          fallback={<p class="pt-1 text-xs text-muted">{t("newOrder.totalOnCreate")}</p>}
        >
          <div class="flex justify-between border-t border-border pt-1.5 text-base font-bold"><dt>{t("common.total")}</dt><dd class="tabular-nums">{money(props.quote.total)}</dd></div>
        </Show>
      </dl>
      <Show when={props.quote.promo}>
        {(promo) => (
          <p class={`rounded-lg px-3 py-2 text-xs ${promo().applied ? "bg-emerald-50 text-[#066b39] dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-surface-2 text-muted"}`}>
            {promo().code}: {promo().message}
          </p>
        )}
      </Show>
    </div>
  );
}
