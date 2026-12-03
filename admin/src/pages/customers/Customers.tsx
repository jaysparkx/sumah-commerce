import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { CustomerSummary } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { formatMoney } from "~/lib/money";
import { formatDate, formatNumber } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { PersonCell } from "~/components/ui/Avatar";
import { Card, PageHeader } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { Input } from "~/components/ui/Input";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { DataTable, type Column } from "~/components/ui/Table";
import { CustomerDrawer } from "./CustomerDrawer";

export default function Customers() {
  const params = useListParams();
  const [search, setSearch] = createSignal(params.get("q"));
  const pushSearch = debounce((q: string) => params.set({ q }), 300);
  const query = createQuery(() => ({ q: params.get("q"), page: params.page(), pageSize: PAGE_SIZE }), (f) => api.customers.list(f));
  const money = (v: number) => formatMoney(v, storeCurrency());

  const columns: Column<CustomerSummary>[] = [
    { header: t("common.name"), cell: (c) => <PersonCell name={c.name} sub={c.phone} subDir="ltr" />, sortValue: (c) => c.name },
    { header: t("customers.orderCount"), numeric: true, cell: (c) => formatNumber(c.orderCount), sortValue: (c) => c.orderCount },
    { header: t("customers.totalSpent"), numeric: true, cell: (c) => <span class="font-bold">{money(c.totalSpent)}</span>, sortValue: (c) => c.totalSpent },
    { header: t("customers.lastOrder"), cell: (c) => <span class="text-muted">{formatDate(c.lastOrderAt)}</span> },
  ];

  const card = (c: CustomerSummary) => (
    <div class="flex items-center justify-between gap-3">
      <PersonCell name={c.name} sub={c.phone} subDir="ltr" />
      <div class="text-end">
        <p class="text-sm font-medium tabular-nums">{money(c.totalSpent)}</p>
        <p class="text-xs text-muted">{t("customers.orderCount")}: {formatNumber(c.orderCount)}</p>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title={t("customers.title")} />
      <Card padded={false}>
        <div class="px-4 py-4 md:px-6">
          <Input
            type="search"
            wrapperClass="md:w-80"
            placeholder={t("customers.searchPlaceholder")}
            aria-label={t("common.search")}
            value={search()}
            onInput={(e) => {
              setSearch(e.currentTarget.value);
              pushSearch(e.currentTarget.value);
            }}
          />
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show when={data.items.length > 0} fallback={<EmptyState title={t("customers.empty")} />}>
              <DataTable rows={data.items} columns={columns} card={card} onRowClick={(c) => params.set({ id: c.id, page: params.page() })} rowLabel={(c) => c.name} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
      <CustomerDrawer customerId={params.get("id")} onClose={() => params.set({ id: undefined, page: params.page() })} onChanged={query.refetch} />
    </>
  );
}
