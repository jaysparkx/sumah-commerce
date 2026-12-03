import { For, Show, type Component } from "solid-js";
import type { Order, OrderStatus } from "~/api/types";
import { formatDate } from "~/lib/format";
import { t } from "~/i18n";
import { IconCheck, IconClock, IconExternal, IconHome, IconPackageCheck, IconProducts, IconTruck } from "~/components/ui/icons";
import { PROGRESS } from "../dashboard/metrics";

const STEP_ICON: Record<string, Component<{ class?: string }>> = {
  pending: IconClock,
  confirmed: IconCheck,
  preparing: IconProducts,
  ready: IconPackageCheck,
  out_for_delivery: IconTruck,
  delivered: IconHome,
};

const TERMINAL: OrderStatus[] = ["cancelled", "rejected", "returned"];

/** Last forward step the order reached (for terminal orders, the step it left from). */
function reachedStep(order: Order): number {
  const direct = PROGRESS.indexOf(order.status);
  if (direct >= 0) return direct;
  const exit = [...order.events].reverse().find((e) => e.kind === "status" && e.toStatus === order.status);
  const from = exit?.fromStatus ? PROGRESS.indexOf(exit.fromStatus) : -1;
  return Math.max(0, from);
}

/** Lynk-style fulfillment card: status headline, progress line with icon nodes, meta row. */
export function FulfillmentTracker(props: { order: Order }) {
  const terminal = () => TERMINAL.includes(props.order.status);
  const step = () => reachedStep(props.order);
  const tone = () => (terminal() ? "text-rose-600 dark:text-rose-300" : "text-emerald-600 dark:text-emerald-300");
  const fill = () => (terminal() ? "bg-rose" : "bg-emerald");

  return (
    <section class="rounded-[20px] bg-surface-2 p-4 md:p-5" aria-label={t("tracker.title")}>
      <div class="flex items-center gap-3">
        <span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface shadow-card">
          <IconTruck class={`size-5 ${tone()}`} />
        </span>
        <div class="min-w-0">
          <p class={`text-xs font-bold ${tone()}`}>{t(`status.${props.order.status}`)}</p>
          <p class="truncate text-[15px] font-bold">{t(`tracker.${props.order.status}`)}</p>
        </div>
      </div>

      <ol class="mt-5 flex items-center" aria-label={t("tracker.title")}>
        <For each={PROGRESS}>
          {(s, i) => {
            const Icon = STEP_ICON[s];
            const done = () => i() <= step();
            return (
              <>
                <Show when={i() > 0}>
                  <li aria-hidden="true" class="h-1 flex-1 overflow-hidden rounded-full bg-border">
                    <div class={`h-full rounded-full ${fill()} transition-all`} style={{ width: i() <= step() ? "100%" : "0%" }} />
                  </li>
                </Show>
                <li
                  class={`grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-surface-2 ${done() ? `${fill()} text-white` : "bg-surface text-muted"}`}
                  title={t(`status.${s}`)}
                  aria-current={i() === step() ? "step" : undefined}
                >
                  <Icon class="size-4" />
                  <span class="sr-only">{t(`status.${s}`)}</span>
                </li>
              </>
            );
          }}
        </For>
      </ol>

      <dl class="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt class="text-xs text-muted">{t("orders.governorate")}</dt>
          <dd class="font-medium">{props.order.governorate}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">{t("orders.channel")}</dt>
          <dd class="font-medium">{t(`channel.${props.order.channel}`)}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">{t("orders.date")}</dt>
          <dd class="font-medium">{formatDate(props.order.createdAt)}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">{t("orders.tracking")}</dt>
          <dd>
            <a href={props.order.trackingUrl} target="_blank" rel="noopener" class="inline-flex items-center gap-1 font-medium text-link hover:underline" dir="ltr">
              {props.order.publicId}
              <IconExternal class="size-3.5" aria-hidden="true" />
            </a>
          </dd>
        </div>
      </dl>
    </section>
  );
}
