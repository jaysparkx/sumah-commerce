import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { Report } from "~/api/types";
import { useListParams } from "~/lib/params";
import { createQuery } from "~/lib/query";
import { formatCompact, formatMoney } from "~/lib/money";
import { formatDay, formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { buttonClass } from "~/components/ui/Button";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { DateRange, presetRange } from "~/components/ui/DateRange";
import { ErrorState } from "~/components/ui/EmptyState";
import { TabStrip } from "~/components/ui/Tabs";
import { IconDownload } from "~/components/ui/icons";
import { BarList } from "~/components/charts/BarList";
import { TrendChart } from "~/components/charts/TrendChart";
import { KpiCard, KpiSkeletonGrid } from "../dashboard/KpiCard";

type Metric = "revenue" | "profit";

export default function Reports() {
  const params = useListParams();
  const defaults = presetRange("30d");
  const range = () => ({ from: params.get("from") || defaults.from, to: params.get("to") || defaults.to });
  const query = createQuery(range, (r) => api.reports.get(r));

  return (
    <>
      <PageHeader
        title={t("reports.title")}
        actions={
          <a href={api.reports.csvUrl(range())} download="" class={buttonClass("secondary")}>
            <IconDownload class="size-4" aria-hidden="true" />
            {t("reports.csv")}
          </a>
        }
      />
      <div class="mb-5">
        <DateRange value={range()} onChange={(r) => params.set({ from: r.from, to: r.to })} presets={["7d", "30d", "month", "lastMonth", "90d", "year"]} />
      </div>
      <Show when={!query.error()} fallback={<ErrorState message={query.error()?.message} onRetry={query.refetch} />}>
        <Show when={query.data()} fallback={<KpiSkeletonGrid count={12} />}>
          {(r) => <ReportBody report={r()} />}
        </Show>
      </Show>
    </>
  );
}

function ReportBody(props: { report: Report }) {
  const [metric, setMetric] = createSignal<Metric>("revenue");
  const r = () => props.report;
  const money = (v: number) => formatMoney(v, r().currency);
  const n = formatNumber;

  return (
    <div class="space-y-5">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <KpiCard label={t("kpi.revenue")} value={money(r().revenue)} />
        <KpiCard label={t("kpi.orders")} value={n(r().orders)} />
        <KpiCard label={t("kpi.avgOrderValue")} value={money(r().avgOrderValue)} />
        <KpiCard label={t("kpi.delivered")} value={n(r().delivered)} />
        <KpiCard label={t("kpi.cogs")} value={money(r().cogs)} />
        <KpiCard label={t("kpi.deliveryCosts")} value={money(r().deliveryCosts)} />
        <KpiCard label={t("kpi.extraCosts")} value={money(r().extraCosts)} />
        <KpiCard label={t("kpi.grossProfit")} value={money(r().grossProfit)} tone={r().grossProfit < 0 ? "negative" : "positive"} />
        <KpiCard label={t("kpi.expenses")} value={money(r().expenses)} />
        <KpiCard label={t("kpi.netProfit")} value={money(r().netProfit)} tone={r().netProfit < 0 ? "negative" : "positive"} />
        <KpiCard label={t("kpi.cancelled")} value={n(r().cancelled)} />
        <KpiCard label={t("kpi.returned")} value={n(r().returned)} />
      </div>

      <Card>
        <CardHeader
          title={t("reports.series")}
          action={
            <TabStrip
              variant="pill"
              aria-label={t("reports.series")}
              value={metric()}
              onChange={(v) => setMetric(v as Metric)}
              items={[
                { value: "revenue", label: t("kpi.revenue") },
                { value: "profit", label: t("kpi.profit") },
              ]}
            />
          }
        />
        <Show when={r().series.length > 0} fallback={<p class="py-16 text-center text-sm text-muted">{t("dash.noData")}</p>}>
          <TrendChart
            points={r().series.map((s) => ({ label: formatDay(s.date), line: s[metric()], bar: s.orders }))}
            lineLabel={metric() === "revenue" ? t("kpi.revenue") : t("kpi.profit")}
            barLabel={t("common.orders")}
            formatLine={money}
            formatLineAxis={(v) => formatCompact(v, r().currency)}
          />
        </Show>
      </Card>

      <div class="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("reports.byCategory")} />
          <BarList empty={t("dash.noData")} items={r().byCategory.map((c) => ({ label: c.name, value: c.revenue, display: money(c.revenue), sub: t("orders.items", { n: n(c.quantity) }) }))} />
        </Card>
        <Card>
          <CardHeader title={t("reports.byGovernorate")} />
          <BarList empty={t("dash.noData")} items={r().byGovernorate.map((g) => ({ label: g.governorate, value: g.revenue, display: money(g.revenue), sub: `${t("kpi.orders")}: ${n(g.orders)}` }))} />
        </Card>
        <Card>
          <CardHeader title={t("reports.topProducts")} />
          <RankTable rows={r().topProducts.map((p) => ({ key: p.productId, label: p.title, sub: t("orders.items", { n: n(p.quantity) }), value: money(p.revenue) }))} />
        </Card>
        <Card>
          <CardHeader title={t("reports.topCustomers")} />
          <RankTable rows={r().topCustomers.map((c) => ({ key: c.customerId, label: c.name, sub: `${c.phone} · ${t("kpi.orders")}: ${n(c.orders)}`, value: money(c.total) }))} />
        </Card>
        <Card class="lg:col-span-2">
          <CardHeader title={t("reports.byChannel")} />
          <div class="grid gap-3 sm:grid-cols-2">
            <For each={r().byChannel} fallback={<p class="text-sm text-muted">{t("dash.noData")}</p>}>
              {(c) => (
                <div class="rounded-xl bg-surface-2 p-4">
                  <p class="text-sm text-muted">{t(`channel.${c.channel}`)}</p>
                  <p class="mt-1 text-lg font-bold tabular-nums">{money(c.revenue)}</p>
                  <p class="text-xs text-muted">{t("kpi.orders")}: {n(c.orders)}</p>
                </div>
              )}
            </For>
          </div>
        </Card>
      </div>
    </div>
  );
}

function RankTable(props: { rows: { key: string; label: string; sub: string; value: string }[] }) {
  return (
    <ol class="divide-y divide-border">
      <For each={props.rows} fallback={<li class="py-6 text-center text-sm text-muted">{t("dash.noData")}</li>}>
        {(row, i) => (
          <li class="flex items-center gap-3 py-2.5">
            <span class="w-5 text-xs text-muted tabular-nums">{i() + 1}</span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{row.label}</p>
              <p class="truncate text-xs text-muted">{row.sub}</p>
            </div>
            <span class="text-sm font-medium tabular-nums">{row.value}</span>
          </li>
        )}
      </For>
    </ol>
  );
}
