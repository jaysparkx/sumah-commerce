import { For, Show, type ParentProps } from "solid-js";
import { api } from "~/api/client";
import type { Order } from "~/api/types";
import { createQuery } from "~/lib/query";
import { formatMoney } from "~/lib/money";
import { formatDateTime, formatNumber } from "~/lib/format";
import { notify } from "~/components/ui/Toast";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { buttonClass, Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/EmptyState";
import { Sheet } from "~/components/ui/Sheet";
import { Skeleton } from "~/components/ui/Skeleton";
import { PaymentPill, StatusPill } from "~/components/ui/StatusPill";
import { Thumb } from "~/components/ui/Table";
import { IconCopy, IconPrinter, IconWhatsapp } from "~/components/ui/icons";
import { FulfillmentTracker } from "./FulfillmentTracker";
import { OrderActions } from "./OrderActions";
import { OrderEditForm } from "./OrderEditForm";
import { OrderTimeline } from "./OrderTimeline";

function Section(props: ParentProps<{ title: string }>) {
  return (
    <section class="border-b border-border py-5 first:pt-0 last:border-0">
      <h3 class="mb-3 text-sm font-bold text-text">{props.title}</h3>
      {props.children}
    </section>
  );
}

export function OrderDrawer(props: { orderId: string; onClose: () => void; onChanged: () => void }) {
  const query = createQuery(() => props.orderId || false, (id) => api.orders.get(id));
  const updated = (order: Order) => {
    query.mutate(order);
    props.onChanged();
  };
  const title = () => (query.data() ? `#${query.data()!.number}` : t("orders.number"));

  return (
    <Sheet open={!!props.orderId} onOpenChange={(open) => !open && props.onClose()} title={title()} size="lg">
      <Show when={!query.error()} fallback={<ErrorState message={query.error()?.message} onRetry={query.refetch} />}>
        <Show
          when={query.data()?.id === props.orderId ? query.data() : undefined}
          fallback={
            <div class="space-y-3">
              <Skeleton class="h-6 w-1/3" />
              <Skeleton class="h-24 w-full" />
              <Skeleton class="h-40 w-full" />
            </div>
          }
        >
          {(order) => (
            <OrderBody order={order()} onUpdated={updated} onConflict={query.refetch} />
          )}
        </Show>
      </Show>
    </Sheet>
  );
}

function OrderBody(props: { order: Order; onUpdated: (o: Order) => void; onConflict: () => void }) {
  const o = () => props.order;
  const money = (v: number) => formatMoney(v, o().currency);
  const copyTracking = async () => {
    try {
      await navigator.clipboard.writeText(o().trackingUrl);
      notify.success(t("common.copy"));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      <div class="mb-4 flex flex-wrap items-center gap-2">
        <StatusPill status={o().status} />
        <PaymentPill status={o().paymentStatus} />
        <span class="text-sm text-muted">{formatDateTime(o().createdAt)}</span>
      </div>
      <div class="mb-2">
        <FulfillmentTracker order={o()} />
      </div>

      <Section title={t("orders.actions")}>
        <OrderActions order={o()} onUpdated={props.onUpdated} onConflict={props.onConflict} />
      </Section>

      <Section title={t("orders.customer")}>
        <p class="font-medium">{o().customerName}</p>
        <a href={`tel:${o().phone}`} class="text-sm text-link" dir="ltr">{o().phone}</a>
        <p class="mt-1 text-sm text-muted">
          {o().governorate} — {o().address}
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <a href={o().whatsapp.customer} target="_blank" rel="noopener" class={buttonClass("secondary", "sm")}>
            <IconWhatsapp class="size-4 text-success" aria-hidden="true" />
            {t("orders.whatsappCustomer")}
          </a>
          <a href={o().whatsapp.courier} target="_blank" rel="noopener" class={buttonClass("secondary", "sm")}>
            <IconWhatsapp class="size-4 text-teal" aria-hidden="true" />
            {t("orders.whatsappCourier")}
          </a>
          <a href={api.orders.receiptUrl(o().id)} target="_blank" rel="noopener" class={buttonClass("secondary", "sm")}>
            <IconPrinter class="size-4" aria-hidden="true" />
            {t("orders.receipt")}
          </a>
          <Button size="sm" variant="ghost" onClick={() => void copyTracking()}>
            <IconCopy class="size-4" aria-hidden="true" />
            {t("orders.tracking")}
          </Button>
        </div>
      </Section>

      <Section title={t("orders.lines")}>
        <ul class="divide-y divide-border">
          <For each={o().lines}>
            {(line) => (
              <li class="flex items-center gap-3 py-2.5">
                <Thumb src={line.image} class="size-12" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{line.productTitle}</p>
                  <p class="truncate text-xs text-muted">
                    {line.variantTitle} {line.sku && `· ${line.sku}`}
                  </p>
                  <p class="text-xs text-muted tabular-nums">
                    {formatNumber(line.quantity)} × {money(line.unitPrice)}
                  </p>
                </div>
                <span class="text-sm font-medium tabular-nums">{money(line.lineTotal)}</span>
              </li>
            )}
          </For>
        </ul>
        <dl class="mt-3 space-y-1.5 rounded-2xl bg-surface-2 p-4 text-sm">
          <div class="flex justify-between"><dt class="text-muted">{t("orders.subtotal")}</dt><dd class="tabular-nums">{money(o().subtotal)}</dd></div>
          <Show when={o().discount > 0}>
            <div class="flex justify-between">
              <dt class="text-muted">
                {t("orders.discount")} <Show when={o().promoCode}><Badge tone="accent">{o().promoCode}</Badge></Show>
              </dt>
              <dd class="text-success tabular-nums">-{money(o().discount)}</dd>
            </div>
          </Show>
          <div class="flex justify-between"><dt class="text-muted">{t("orders.deliveryFee")}</dt><dd class="tabular-nums">{money(o().deliveryFee)}</dd></div>
          <div class="flex justify-between border-t border-border pt-1.5 font-bold"><dt>{t("common.total")}</dt><dd class="tabular-nums">{money(o().total)}</dd></div>
        </dl>
      </Section>

      <Section title={`${t("orders.details")} · ${t("orders.costs")}`}>
        <OrderEditForm order={o()} onUpdated={props.onUpdated} onConflict={props.onConflict} />
      </Section>

      <Section title={t("orders.timeline")}>
        <OrderTimeline events={o().events} />
      </Section>
    </div>
  );
}
