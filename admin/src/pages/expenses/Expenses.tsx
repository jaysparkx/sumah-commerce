import { createEffect, createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { Expense } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createAction } from "~/lib/action";
import { createQuery } from "~/lib/query";
import { formatMoney } from "~/lib/money";
import { formatDate } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { DateRange, presetRange } from "~/components/ui/DateRange";
import { EmptyState } from "~/components/ui/EmptyState";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { DataTable, type Column } from "~/components/ui/Table";
import { IconPlus } from "~/components/ui/icons";
import { ExpenseForm } from "./ExpenseForm";

export default function Expenses() {
  const params = useListParams();
  const defaults = presetRange("month");
  const range = () => ({ from: params.get("from") || defaults.from, to: params.get("to") || defaults.to });
  const query = createQuery(() => ({ ...range(), page: params.page(), pageSize: PAGE_SIZE }), (f) => api.expenses.list(f));

  const [editing, setEditing] = createSignal<Expense | null>(null);
  const [formOpen, setFormOpen] = createSignal(false);
  const [deleting, setDeleting] = createSignal<Expense | null>(null);

  const open = (e: Expense | null) => {
    setEditing(e);
    setFormOpen(true);
  };
  // Quick action "New expense" links here with ?new=1.
  createEffect(() => {
    if (params.get("new") === "1") {
      open(null);
      params.set({ new: undefined, page: params.page() });
    }
  });

  const remove = createAction((e: Expense) => api.expenses.remove(e.id), {
    success: () => t("common.deleted"),
    onSuccess: () => {
      setDeleting(null);
      setFormOpen(false);
      query.refetch();
    },
  });

  const money = (v: number) => formatMoney(v, query.data()?.currency ?? storeCurrency());
  const columns: Column<Expense>[] = [
    { header: t("common.name"), cell: (e) => <span class="font-medium">{e.name}</span> },
    { header: t("expenses.category"), cell: (e) => <Badge>{t(`expense.${e.category}`)}</Badge> },
    { header: t("expenses.spentOn"), cell: (e) => <span class="text-muted">{formatDate(e.spentOn)}</span> },
    { header: t("common.note"), cell: (e) => <span class="line-clamp-1 text-muted">{e.note}</span> },
    { header: t("expenses.amount"), numeric: true, cell: (e) => <span class="font-medium">{money(e.amount)}</span> },
  ];
  const card = (e: Expense) => (
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="truncate font-medium">{e.name}</p>
        <p class="text-xs text-muted">{t(`expense.${e.category}`)} · {formatDate(e.spentOn)}</p>
      </div>
      <span class="font-medium tabular-nums">{money(e.amount)}</span>
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("expenses.title")}
        actions={
          <Button variant="primary" onClick={() => open(null)}>
            <IconPlus class="size-4" aria-hidden="true" />
            {t("expenses.new")}
          </Button>
        }
      />
      <Card padded={false}>
        <div class="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <DateRange value={range()} onChange={(r) => params.set({ from: r.from, to: r.to })} presets={["month", "lastMonth", "90d", "year"]} />
          <Show when={query.data()}>
            {(d) => (
              <div class="rounded-control bg-surface-2 px-4 py-2 text-sm">
                <span class="text-muted">{t("expenses.sum")}: </span>
                <span class="font-bold tabular-nums">{formatMoney(d().sum, d().currency)}</span>
              </div>
            )}
          </Show>
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show when={data.items.length > 0} fallback={<EmptyState title={t("expenses.empty")} />}>
              <DataTable rows={data.items} columns={columns} card={card} onRowClick={open} rowLabel={(e) => e.name} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
      <ExpenseForm open={formOpen()} expense={editing()} onClose={() => setFormOpen(false)} onSaved={query.refetch} onDelete={setDeleting} />
      <ConfirmDialog
        open={deleting() !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("common.areYouSure")}
        description={deleting() ? t("expenses.deleteConfirm", { name: deleting()!.name }) : undefined}
        confirmLabel={t("common.delete")}
        pending={remove.pending()}
        onConfirm={() => deleting() && void remove.run(deleting()!)}
      />
    </>
  );
}
