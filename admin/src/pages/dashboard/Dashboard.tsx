import { A, useNavigate } from "@solidjs/router";
import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { Dashboard as DashboardData, DashboardRange } from "~/api/types";
import { createQuery } from "~/lib/query";
import { formatCompact, formatMoney } from "~/lib/money";
import { formatDay, formatNumber } from "~/lib/format";
import { me } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { ErrorState } from "~/components/ui/EmptyState";
import { KpiCard, KpiSkeletonGrid } from "~/components/ui/KpiCard";
import { Select } from "~/components/ui/Select";
import { STATUS_COLOR } from "~/components/ui/StatusPill";
import { Thumb } from "~/components/ui/Table";
import { IconCustomers, IconOrders, IconReports, IconWallet } from "~/components/ui/icons";
import { AreaChart } from "~/components/charts/AreaChart";
import { FunnelChart } from "~/components/charts/FunnelChart";
import { GaugeCard } from "~/components/charts/GaugeCard";
import { completionRatio, funnel, halfDelta } from "./metrics";
import { RecentOrders } from "./RecentOrders";

const RANGES: DashboardRange[] = ["today", "7d", "30d", "month"];

export default function Dashboard() {
  const navigate = useNavigate();
  const [range, setRange] = createSignal<DashboardRange>("7d");
  const query = createQuery(range, (r) => api.dashboard(r));

  return (
    <>
      <PageHeader title={t("dash.greeting", { name: me()?.user.name ?? "" })} description={t("dash.revenueNote")} />
      <Show when={!query.error()} fallback={<ErrorState message={query.error()?.message} onRetry={query.refetch} />}>
        <Show when={query.data()} fallback={<KpiSkeletonGrid />}>
          {(d) => <DashboardBody data={d()} range={range()} onRange={setRange} onOrder={(id) => navigate(`/orders?id=${id}`)} />}
        </Show>
      </Show>
    </>
  );
}

function DashboardBody(props: { data: DashboardData; range: DashboardRange; onRange: (r: DashboardRange) => void; onOrder: (id: string) => void }) {
  const money = (v: number) => formatMoney(v, props.data.currency);
  const k = () => props.data.kpis;
  const over = () => t("dash.over", { range: t(`range.${props.range}`) });
  const c = () => props.data.statusCounts;
  const closedOut = () => (c().cancelled ?? 0) + (c().rejected ?? 0) + (c().returned ?? 0);

  return (
    <div class="space-y-5">
      <div class="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <KpiCard label={t("kpi.revenue")} value={money(k().revenue)} icon={IconReports} tone="emerald" href="/reports"
          delta={halfDelta(props.data.series, "revenue")} deltaHint={t("dash.vsFirstHalf")} footer={over()} />
        <KpiCard label={t("kpi.orders")} value={formatNumber(k().orders)} icon={IconOrders} tone="sky" href="/orders"
          delta={halfDelta(props.data.series, "orders")} deltaHint={t("dash.vsFirstHalf")} footer={over()} />
        <KpiCard label={t("kpi.netProfit")} value={money(k().netProfit)} icon={IconWallet} tone="amber" href="/reports"
          valueTone={k().netProfit < 0 ? "negative" : "default"} footer={over()} />
        <KpiCard label={t("kpi.pendingOrders")} value={formatNumber(k().pendingOrders)} icon={IconCustomers} tone="rose" href="/orders?status=pending"
          footer={over()} />
      </div>

      <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[17px] font-bold">{t("dash.overview")}</h2>
              <p class="mt-3 truncate text-[34px] leading-tight font-bold tracking-tight tabular-nums">{money(k().revenue)}</p>
            </div>
            <Select
              pill
              aria-label={t("dash.title")}
              value={props.range}
              onChange={(v) => props.onRange(v as DashboardRange)}
              options={RANGES.map((r) => ({ value: r, label: t(`range.${r}`) }))}
            />
          </div>
          <dl class="mt-3 mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <For
              each={[
                [t("kpi.avgOrderValue"), money(k().avgOrderValue)],
                [t("kpi.grossProfit"), money(k().grossProfit)],
                [t("kpi.expenses"), money(k().expenses)],
                [t("kpi.newCustomers"), formatNumber(k().newCustomers)],
              ]}
            >
              {([label, value]) => (
                <div>
                  <dt class="text-xs text-muted">{label}</dt>
                  <dd class="font-bold tabular-nums">{value}</dd>
                </div>
              )}
            </For>
          </dl>
          <Show when={props.data.series.length > 0} fallback={<p class="py-16 text-center text-sm text-muted">{t("dash.noData")}</p>}>
            <AreaChart
              ariaLabel={t("dash.trend")}
              points={props.data.series.map((s) => ({ label: formatDay(s.date), value: s.revenue, sub: `${t("kpi.orders")}: ${formatNumber(s.orders)}` }))}
              format={money}
              formatAxis={(v) => formatCompact(v, props.data.currency)}
            />
          </Show>
        </Card>
        <GaugeCard
          title={t("dash.completion")}
          label={t("dash.completionHint")}
          ratio={completionRatio(c())}
          tiles={[
            { label: t("status.delivered"), value: formatNumber(c().delivered ?? 0), color: STATUS_COLOR.delivered },
            { label: t("status.pending"), value: formatNumber(c().pending ?? 0), color: STATUS_COLOR.pending },
            { label: t("dash.closedOut"), value: formatNumber(closedOut()), color: STATUS_COLOR.cancelled },
          ]}
        />
      </div>

      <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader title={t("dash.funnel")} description={t("dash.funnelHint")} />
          <FunnelChart
            ariaLabel={t("dash.funnel")}
            stages={funnel(c()).map((s) => ({ label: t(`status.${s.step}`), count: formatNumber(s.reached), percent: s.percent }))}
          />
        </Card>
        <Card>
          <CardHeader title={t("dash.topProducts")} />
          <ul class="space-y-3.5">
            <For each={props.data.topProducts} fallback={<li class="py-8 text-center text-sm text-muted">{t("dash.noData")}</li>}>
              {(p, i) => (
                <li class="flex items-center gap-3">
                  <span class="w-4 text-xs text-muted tabular-nums">{i() + 1}</span>
                  <Thumb src={p.image} />
                  <A href={`/products/${p.productId}`} class="min-w-0 flex-1 truncate text-sm font-medium hover:underline">{p.title}</A>
                  <div class="text-end">
                    <p class="text-sm font-bold tabular-nums">{money(p.revenue)}</p>
                    <p class="text-xs text-muted">{t("orders.items", { n: formatNumber(p.quantity) })}</p>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Card>
      </div>

      <RecentOrders orders={props.data.recentOrders} onOrder={props.onOrder} />

      <Card>
        <CardHeader title={t("dash.lowStock")} action={<A href="/inventory?low=1" class="text-sm font-medium text-link hover:underline">{t("common.viewAll")}</A>} />
        <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <For each={props.data.lowStock} fallback={<li class="py-6 text-center text-sm text-muted sm:col-span-2 xl:col-span-3">{t("inventory.empty")}</li>}>
            {(item) => (
              <li class="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">{item.productTitle}</p>
                  <p class="truncate text-xs text-muted">{item.variantTitle}</p>
                </div>
                <Badge tone={item.available <= 0 ? "danger" : "warning"}>{t("dash.left", { n: formatNumber(item.available) })}</Badge>
              </li>
            )}
          </For>
        </ul>
      </Card>
    </div>
  );
}
