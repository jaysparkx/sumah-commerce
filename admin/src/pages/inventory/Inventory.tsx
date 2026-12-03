import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { InventoryItem } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { formatMoney } from "~/lib/money";
import { formatNumber } from "~/lib/format";
import { can, storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { Chips } from "~/components/ui/Chips";
import { EmptyState } from "~/components/ui/EmptyState";
import { Input } from "~/components/ui/Input";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { DataTable, Thumb, type Column } from "~/components/ui/Table";
import { IconHistory } from "~/components/ui/icons";
import { AdjustDialog } from "./AdjustDialog";
import { MovementsSheet } from "./MovementsSheet";

function StockBadge(props: { item: InventoryItem }) {
  const tone = () => (props.item.available <= 0 ? "danger" : props.item.available <= props.item.lowStockThreshold ? "warning" : "success");
  return <Badge tone={tone()} class="tabular-nums">{formatNumber(props.item.available)}</Badge>;
}

export default function Inventory() {
  const params = useListParams();
  const [search, setSearch] = createSignal(params.get("q"));
  const pushSearch = debounce((q: string) => params.set({ q }), 300);
  const [adjusting, setAdjusting] = createSignal<InventoryItem | null>(null);
  const [viewing, setViewing] = createSignal<InventoryItem | null>(null);

  const query = createQuery(
    () => ({ q: params.get("q"), low: params.get("low") === "1" ? (1 as const) : undefined, page: params.page(), pageSize: PAGE_SIZE }),
    (f) => api.inventory.list(f),
  );

  const replaceItem = (item: InventoryItem) => {
    const data = query.data();
    if (data) query.mutate({ ...data, items: data.items.map((i) => (i.variantId === item.variantId ? item : i)) });
  };

  const actions = (item: InventoryItem) => (
    <div class="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button size="icon-sm" variant="ghost" aria-label={t("inventory.movements")} onClick={() => setViewing(item)}>
        <IconHistory class="size-4" />
      </Button>
      <Show when={can("manager")}>
        <Button size="sm" onClick={() => setAdjusting(item)}>{t("inventory.adjust")}</Button>
      </Show>
    </div>
  );

  const columns: Column<InventoryItem>[] = [
    {
      header: t("products.productTitle"),
      cell: (i) => (
        <div class="flex items-center gap-3">
          <Thumb src={i.image} />
          <div class="min-w-0">
            <p class="truncate font-medium">{i.productTitle}</p>
            <p class="truncate text-xs text-muted">{i.variantTitle}</p>
          </div>
        </div>
      ),
    },
    { header: t("products.sku"), cell: (i) => <span class="text-muted" dir="ltr">{i.sku || "—"}</span> },
    { header: t("products.cost"), numeric: true, cell: (i) => formatMoney(i.cost, storeCurrency()) },
    { header: t("products.lowStock"), numeric: true, cell: (i) => formatNumber(i.lowStockThreshold) },
    { header: t("products.available"), numeric: true, cell: (i) => <StockBadge item={i} />, sortValue: (i) => i.available },
    { header: "", cell: actions },
  ];

  const card = (i: InventoryItem) => (
    <div class="flex items-center gap-3">
      <Thumb src={i.image} />
      <div class="min-w-0 flex-1">
        <p class="truncate font-medium">{i.productTitle}</p>
        <p class="truncate text-xs text-muted">{i.variantTitle} {i.sku && `· ${i.sku}`}</p>
      </div>
      <StockBadge item={i} />
      {actions(i)}
    </div>
  );

  return (
    <>
      <PageHeader title={t("inventory.title")} />
      <Card padded={false}>
        <div class="flex flex-col gap-3 px-4 py-4 md:px-6 md:flex-row md:items-center">
          <Input
            type="search"
            wrapperClass="md:w-72"
            placeholder={t("newOrder.pickerSearch")}
            aria-label={t("common.search")}
            value={search()}
            onInput={(e) => {
              setSearch(e.currentTarget.value);
              pushSearch(e.currentTarget.value);
            }}
          />
          <Chips
            aria-label={t("inventory.lowOnly")}
            value={params.get("low")}
            onChange={(low) => params.set({ low })}
            options={[
              { value: "", label: t("common.all") },
              { value: "1", label: t("inventory.lowOnly") },
            ]}
          />
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show when={data.items.length > 0} fallback={<EmptyState title={t("inventory.empty")} />}>
              <DataTable rows={data.items} columns={columns} card={card} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
      <AdjustDialog item={adjusting()} onClose={() => setAdjusting(null)} onAdjusted={replaceItem} />
      <MovementsSheet item={viewing()} onClose={() => setViewing(null)} />
    </>
  );
}
