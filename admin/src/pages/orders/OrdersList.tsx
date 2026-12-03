import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import { ORDER_STATUSES, type Channel, type OrderStatus, type OrderSummary } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { formatMoney } from "~/lib/money";
import { formatDateTime, formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { LinkButton } from "~/components/ui/Button";
import { PersonCell } from "~/components/ui/Avatar";
import { Card, PageHeader } from "~/components/ui/Card";
import { DateRange } from "~/components/ui/DateRange";
import { EmptyState } from "~/components/ui/EmptyState";
import { Input } from "~/components/ui/Input";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { Select } from "~/components/ui/Select";
import { PaymentPill, StatusPill } from "~/components/ui/StatusPill";
import { DataTable, type Column } from "~/components/ui/Table";
import { TabStrip } from "~/components/ui/Tabs";
import { IconFilter, IconPlus } from "~/components/ui/icons";
import { A } from "@solidjs/router";
import { OrderDrawer } from "./OrderDrawer";

export default function OrdersList() {
  const params = useListParams();
  const [search, setSearch] = createSignal(params.get("q"));
  const pushSearch = debounce((q: string) => params.set({ q }), 300);

  const filters = () => ({
    status: (params.get("status") || undefined) as OrderStatus | undefined,
    q: params.get("q"),
    from: params.get("from"),
    to: params.get("to"),
    channel: (params.get("channel") || undefined) as Channel | undefined,
    page: params.page(),
    pageSize: PAGE_SIZE,
  });
  const query = createQuery(filters, (f) => api.orders.list(f));
  const activeFilters = () => [params.get("channel"), params.get("from") || params.get("to")].filter(Boolean).length;
  const [filtersOpen, setFiltersOpen] = createSignal(activeFilters() > 0);

  const counts = () => query.data()?.statusCounts;
  const allCount = () => {
    const c = counts();
    return c ? ORDER_STATUSES.reduce((sum, s) => sum + (c[s] ?? 0), 0) : undefined;
  };
  const tabs = () => [
    { value: "", label: t("common.all"), count: allCount() },
    ...ORDER_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`), count: counts()?.[s] })),
  ];

  const openOrder = (o: OrderSummary) => params.set({ id: o.id, page: params.page() });
  const closeOrder = () => params.set({ id: undefined, page: params.page() });

  const columns: Column<OrderSummary>[] = [
    { header: t("orders.number"), cell: (o) => <span class="font-medium tabular-nums">#{o.number}</span> },
    { header: t("orders.customer"), cell: (o) => <PersonCell name={o.customerName} sub={o.phone} subDir="ltr" /> },
    { header: t("orders.governorate"), cell: (o) => o.governorate },
    { header: t("common.date"), cell: (o) => <span class="text-muted">{formatDateTime(o.createdAt)}</span> },
    { header: t("common.status"), cell: (o) => <StatusPill status={o.status} /> },
    { header: t("orders.payment"), cell: (o) => <PaymentPill status={o.paymentStatus} /> },
    { header: t("orders.channel"), cell: (o) => <span class="text-muted">{t(`channel.${o.channel}`)}</span> },
    { header: t("common.total"), numeric: true, cell: (o) => <span class="font-bold">{formatMoney(o.total, o.currency)}</span> },
  ];

  const card = (o: OrderSummary) => (
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="font-medium">
          #{o.number} · {o.customerName}
        </p>
        <p class="mt-0.5 text-xs text-muted">
          {o.governorate} · {t("orders.items", { n: formatNumber(o.itemCount) })} · {formatDateTime(o.createdAt)}
        </p>
      </div>
      <div class="flex shrink-0 flex-col items-end gap-1.5">
        <span class="font-medium tabular-nums">{formatMoney(o.total, o.currency)}</span>
        <StatusPill status={o.status} />
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("orders.title")}
        actions={
          <LinkButton href="/orders/new" variant="primary">
            <IconPlus class="size-4" aria-hidden="true" />
            {t("orders.new")}
          </LinkButton>
        }
      />
      <Card padded={false}>
        <div class="flex items-center gap-2 px-4 pt-4 md:px-6 md:pt-5">
          <div class="min-w-0 flex-1">
            <TabStrip aria-label={t("common.status")} items={tabs()} value={params.get("status")} onChange={(status) => params.set({ status })} />
          </div>
          <A href="/orders/new" class="grid size-9 shrink-0 place-items-center rounded-full text-muted ring-1 ring-border hover:bg-surface-2 hover:text-text" aria-label={t("orders.new")}>
            <IconPlus class="size-4" />
          </A>
        </div>
        <div class="flex flex-wrap items-center gap-2 px-4 py-4 md:px-6">
          <Input
            type="search"
            wrapperClass="w-full sm:w-72"
            class="rounded-full"
            placeholder={t("orders.searchPlaceholder")}
            aria-label={t("common.search")}
            value={search()}
            onInput={(e) => {
              setSearch(e.currentTarget.value);
              pushSearch(e.currentTarget.value);
            }}
          />
          <button
            type="button"
            aria-expanded={filtersOpen()}
            aria-controls="order-filters"
            onClick={() => setFiltersOpen((v) => !v)}
            class="inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium ring-1 ring-border hover:bg-surface-2 aria-expanded:bg-ink aria-expanded:ring-transparent sm:ms-auto"
          >
            {t("common.filters")}
            <Show when={activeFilters() > 0}>
              <span class="grid size-5 place-items-center rounded-full bg-emerald text-[11px] font-bold text-white">{activeFilters()}</span>
            </Show>
            <IconFilter class="size-4" aria-hidden="true" />
          </button>
          <Show when={filtersOpen()}>
            <div id="order-filters" class="flex w-full flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-3">
              <Select
                pill
                aria-label={t("orders.channel")}
                value={params.get("channel")}
                onChange={(channel) => params.set({ channel })}
                options={[
                  { value: "", label: t("channel.all") },
                  { value: "web", label: t("channel.web") },
                  { value: "staff", label: t("channel.staff") },
                ]}
              />
              <DateRange value={{ from: params.get("from"), to: params.get("to") }} onChange={(r) => params.set({ from: r.from, to: r.to })} />
            </div>
          </Show>
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show
              when={data.items.length > 0}
              fallback={<EmptyState title={t("orders.empty")} description={t("orders.emptyHint")} />}
            >
              <DataTable rows={data.items} columns={columns} card={card} onRowClick={openOrder} rowLabel={(o) => `#${o.number}`} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
      <OrderDrawer orderId={params.get("id")} onClose={closeOrder} onChanged={query.refetch} />
    </>
  );
}
