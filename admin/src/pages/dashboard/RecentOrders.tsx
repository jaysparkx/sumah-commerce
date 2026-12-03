import { A, useNavigate } from "@solidjs/router";
import { Show } from "solid-js";
import type { OrderSummary } from "~/api/types";
import { formatMoney } from "~/lib/money";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { PersonCell } from "~/components/ui/Avatar";
import { CardHeader } from "~/components/ui/Card";
import { StatusPill } from "~/components/ui/StatusPill";
import { DataTable, RowMenu, type Column } from "~/components/ui/Table";

/** "Customer contacts" style table of the latest orders. */
export function RecentOrders(props: { orders: OrderSummary[]; onOrder: (id: string) => void }) {
  const navigate = useNavigate();
  const columns: Column<OrderSummary>[] = [
    { header: t("orders.customer"), cell: (o) => <PersonCell name={o.customerName} sub={o.phone} subDir="ltr" />, sortValue: (o) => o.customerName },
    { header: t("orders.number"), cell: (o) => <span class="font-medium tabular-nums">#{o.number}</span>, sortValue: (o) => o.number },
    { header: t("orders.governorate"), cell: (o) => <span class="text-muted">{o.governorate}</span>, sortValue: (o) => o.governorate },
    { header: t("common.date"), cell: (o) => <span class="text-muted">{formatDateTime(o.createdAt)}</span>, sortValue: (o) => o.createdAt },
    { header: t("common.total"), numeric: true, cell: (o) => <span class="font-bold">{formatMoney(o.total, o.currency)}</span>, sortValue: (o) => o.total },
    { header: t("common.status"), cell: (o) => <StatusPill status={o.status} />, sortValue: (o) => o.status },
    {
      header: "",
      class: "w-12",
      cell: (o) => (
        <RowMenu
          actions={[
            { label: t("common.view"), onSelect: () => props.onOrder(o.id) },
            { label: t("common.call"), onSelect: () => window.open(`tel:${o.phone}`) },
            { label: t("orders.customer"), onSelect: () => navigate(`/customers?q=${encodeURIComponent(o.phone)}`) },
          ]}
        />
      ),
    },
  ];
  const card = (o: OrderSummary) => (
    <div class="flex items-center justify-between gap-3">
      <PersonCell name={o.customerName} sub={`#${o.number} · ${o.governorate}`} />
      <div class="flex shrink-0 flex-col items-end gap-1.5">
        <span class="text-sm font-bold tabular-nums">{formatMoney(o.total, o.currency)}</span>
        <StatusPill status={o.status} />
      </div>
    </div>
  );
  return (
    <section class="surface-card min-w-0 pb-2">
      <div class="px-5 pt-5 md:px-6 md:pt-6">
        <CardHeader title={t("dash.recentOrders")} action={<A href="/orders" class="text-sm font-medium text-link hover:underline">{t("common.viewAll")}</A>} />
      </div>
      <Show when={props.orders.length > 0} fallback={<p class="py-10 text-center text-sm text-muted">{t("orders.empty")}</p>}>
        <DataTable rows={props.orders} columns={columns} card={card} onRowClick={(o) => props.onOrder(o.id)} rowLabel={(o) => `#${o.number}`} />
      </Show>
    </section>
  );
}
