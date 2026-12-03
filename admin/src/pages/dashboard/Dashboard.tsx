import { A, useNavigate } from "@solidjs/router";
import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import { ORDER_STATUSES, type Dashboard as DashboardData, type DashboardRange } from "~/api/types";
import { createQuery } from "~/lib/query";
import { formatCompact, formatMoney } from "~/lib/money";
import { formatDay, formatNumber, formatRelative } from "~/lib/format";
import { me } from "~/lib/session";
import { t } from "~/i18n";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { ErrorState } from "~/components/ui/EmptyState";
import { StatusBadge, STATUS_TONE } from "~/components/ui/StatusBadge";
import { Badge } from "~/components/ui/Badge";
import { TabStrip } from "~/components/ui/Tabs";
import { Thumb } from "~/components/ui/Table";
import { TrendChart } from "~/components/charts/TrendChart";
import { KpiCard, KpiSkeletonGrid } from "./KpiCard";

const RANGES: DashboardRange[] = ["today", "7d", "30d", "month"];

export default function Dashboard() {
  const navigate = useNavigate();
  const [range, setRange] = createSignal<DashboardRange>("7d");
  const query = createQuery(range, (r) => api.dashboard(r));

  return (
    <>
      <PageHeader
        title={t("dash.greeting", { name: me()?.user.name ?? "" })}
        description={t("dash.revenueNote")}
        actions={
          <TabStrip
            variant="pill"
            aria-label={t("dash.title")}
            value={range()}
            onChange={(v) => setRange(v as DashboardRange)}
            items={RANGES.map((r) => ({ value: r, label: t(`range.${r}`) }))}
          />
        }
      />
      <Show when={!query.error()} fallback={<ErrorState message={query.error()?.message} onRetry={query.refetch} />}>
        <Show when={query.data()} fallback={<KpiSkeletonGrid />}>
          {(d) => <DashboardBody data={d()} onOrder={(id) => navigate(`/orders?id=${id}`)} />}
        </Show>
      </Show>
    </>
  );
}

function DashboardBody(props: { data: DashboardData; onOrder: (id: string) => void }) {
  const money = (v: number) => formatMoney(v, props.data.currency);
  const k = () => props.data.kpis;
  return (
    <div class="space-y-5">
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={t("kpi.revenue")} value={money(k().revenue)} />
        <KpiCard label={t("kpi.orders")} value={formatNumber(k().orders)} />
        <KpiCard label={t("kpi.avgOrderValue")} value={money(k().avgOrderValue)} />
        <KpiCard label={t("kpi.grossProfit")} value={money(k().grossProfit)} />
        <KpiCard label={t("kpi.expenses")} value={money(k().expenses)} />
        <KpiCard label={t("kpi.netProfit")} value={money(k().netProfit)} tone={k().netProfit < 0 ? "negative" : "positive"} />
        <KpiCard label={t("kpi.newCustomers")} value={formatNumber(k().newCustomers)} />
        <KpiCard label={t("kpi.pendingOrders")} value={formatNumber(k().pendingOrders)} tone={k().pendingOrders > 0 ? "negative" : "default"} />
      </div>

      <div class="grid gap-5 xl:grid-cols-3">
        <Card class="xl:col-span-2">
          <CardHeader title={t("dash.trend")} />
          <Show when={props.data.series.length > 0} fallback={<p class="py-16 text-center text-sm text-muted">{t("dash.noData")}</p>}>
            <TrendChart
              points={props.data.series.map((s) => ({ label: formatDay(s.date), line: s.revenue, bar: s.orders }))}
              lineLabel={t("common.revenue")}
              barLabel={t("common.orders")}
              formatLine={money}
              formatLineAxis={(v) => formatCompact(v, props.data.currency)}
            />
          </Show>
        </Card>
        <Card>
          <CardHeader title={t("dash.statusCounts")} />
          <ul class="space-y-2">
            <For each={ORDER_STATUSES}>
              {(status) => (
                <li>
                  <A href={`/orders?status=${status}`} class="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-2">
                    <StatusBadge status={status} />
                    <Badge tone={STATUS_TONE[status]} class="tabular-nums">{formatNumber(props.data.statusCounts[status] ?? 0)}</Badge>
                  </A>
                </li>
              )}
            </For>
          </ul>
        </Card>
      </div>

      <div class="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card class="xl:col-span-1">
          <CardHeader title={t("dash.recentOrders")} action={<A href="/orders" class="text-sm font-medium text-link hover:underline">{t("common.viewAll")}</A>} />
          <ul class="-mx-2 divide-y divide-border">
            <For each={props.data.recentOrders} fallback={<li class="py-8 text-center text-sm text-muted">{t("orders.empty")}</li>}>
              {(o) => (
                <li>
                  <button type="button" class="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-start hover:bg-surface-2" onClick={() => props.onOrder(o.id)}>
                    <div class="min-w-0 flex-1">
                      <p class="truncate text-sm font-medium">#{o.number} · {o.customerName}</p>
                      <p class="text-xs text-muted">{formatRelative(o.createdAt)} · {o.governorate}</p>
                    </div>
                    <div class="flex flex-col items-end gap-1">
                      <span class="text-sm font-medium tabular-nums">{formatMoney(o.total, o.currency)}</span>
                      <StatusBadge status={o.status} />
                    </div>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("dash.topProducts")} />
          <ul class="space-y-3">
            <For each={props.data.topProducts} fallback={<li class="py-8 text-center text-sm text-muted">{t("dash.noData")}</li>}>
              {(p, i) => (
                <li class="flex items-center gap-3">
                  <span class="w-4 text-xs text-muted tabular-nums">{i() + 1}</span>
                  <Thumb src={p.image} />
                  <A href={`/products/${p.productId}`} class="min-w-0 flex-1 truncate text-sm hover:underline">{p.title}</A>
                  <div class="text-end">
                    <p class="text-sm font-medium tabular-nums">{money(p.revenue)}</p>
                    <p class="text-xs text-muted">{t("orders.items", { n: formatNumber(p.quantity) })}</p>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("dash.lowStock")} action={<A href="/inventory?low=1" class="text-sm font-medium text-link hover:underline">{t("common.viewAll")}</A>} />
          <ul class="divide-y divide-border">
            <For each={props.data.lowStock} fallback={<li class="py-8 text-center text-sm text-muted">{t("inventory.empty")}</li>}>
              {(item) => (
                <li class="flex items-center justify-between gap-3 py-2.5">
                  <div class="min-w-0">
                    <p class="truncate text-sm">{item.productTitle}</p>
                    <p class="truncate text-xs text-muted">{item.variantTitle}</p>
                  </div>
                  <Badge tone={item.available <= 0 ? "danger" : "warning"}>{t("dash.left", { n: formatNumber(item.available) })}</Badge>
                </li>
              )}
            </For>
          </ul>
        </Card>
      </div>
    </div>
  );
}
