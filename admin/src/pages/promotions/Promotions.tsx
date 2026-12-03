import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { Promotion } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader } from "~/lib/query";
import { formatMoney } from "~/lib/money";
import { formatDate, formatNumber } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { EmptyState } from "~/components/ui/EmptyState";
import { QueryView } from "~/components/ui/QueryView";
import { Switch } from "~/components/ui/Switch";
import { DataTable, type Column } from "~/components/ui/Table";
import { IconPlus } from "~/components/ui/icons";
import { PromotionForm } from "./PromotionForm";

const valueText = (p: Promotion) => (p.kind === "percent" ? `${p.value}%` : formatMoney(p.value, storeCurrency()));

export default function Promotions() {
  const query = createLoader(() => api.promotions.list());
  const [editing, setEditing] = createSignal<Promotion | null>(null);
  const [formOpen, setFormOpen] = createSignal(false);
  const [deleting, setDeleting] = createSignal<Promotion | null>(null);

  const open = (p: Promotion | null) => {
    setEditing(p);
    setFormOpen(true);
  };

  const toggle = createAction((p: Promotion, active: boolean) => api.promotions.update(p.id, { active }), {
    success: () => t("common.saved"),
    onSuccess: (updated) => query.mutate((query.data() ?? []).map((p) => (p.id === updated.id ? updated : p))),
  });

  const remove = createAction((p: Promotion) => api.promotions.remove(p.id), {
    success: () => t("common.deleted"),
    onSuccess: () => {
      setDeleting(null);
      setFormOpen(false);
      query.refetch();
    },
  });

  const activeSwitch = (p: Promotion) => (
    <div onClick={(e) => e.stopPropagation()}>
      <Switch aria-label={t("common.active")} checked={p.active} onChange={(v) => void toggle.run(p, v)} />
    </div>
  );

  const columns: Column<Promotion>[] = [
    { header: t("common.name"), cell: (p) => <span class="font-medium">{p.name}</span> },
    {
      header: t("promotions.type"),
      cell: (p) => (p.code ? <Badge tone="accent"><span dir="ltr">{p.code}</span></Badge> : <Badge tone="info">{t("promotions.automatic")}</Badge>),
    },
    { header: t("promotions.value"), cell: (p) => <span class="font-medium tabular-nums">{valueText(p)}</span> },
    { header: t("promotions.scope"), cell: (p) => t(`promotions.scope.${p.scope}`) },
    { header: t("common.date"), cell: (p) => <span class="text-xs text-muted">{formatDate(p.startsAt)} – {formatDate(p.endsAt)}</span> },
    {
      header: t("promotions.usage"),
      numeric: true,
      cell: (p) => `${formatNumber(p.usageCount)} / ${p.usageLimit === null ? "∞" : formatNumber(p.usageLimit)}`,
    },
    { header: t("common.status"), cell: activeSwitch },
  ];

  const card = (p: Promotion) => (
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p class="truncate font-medium">{p.name}</p>
        <p class="text-xs text-muted">
          {p.code ?? t("promotions.automatic")} · {valueText(p)}
        </p>
      </div>
      {activeSwitch(p)}
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("promotions.title")}
        description={t("promotions.noStack")}
        actions={
          <Button variant="primary" onClick={() => open(null)}>
            <IconPlus class="size-4" aria-hidden="true" />
            {t("promotions.new")}
          </Button>
        }
      />
      <Card padded={false}>
        <QueryView query={query}>
          {(list) => (
            <Show when={list.length > 0} fallback={<EmptyState title={t("promotions.empty")} description={t("promotions.emptyHint")} />}>
              <DataTable rows={list} columns={columns} card={card} onRowClick={open} rowLabel={(p) => p.name} />
            </Show>
          )}
        </QueryView>
      </Card>
      <PromotionForm open={formOpen()} promotion={editing()} onClose={() => setFormOpen(false)} onSaved={query.refetch} onDelete={setDeleting} />
      <ConfirmDialog
        open={deleting() !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("common.areYouSure")}
        description={deleting() ? t("promotions.deleteConfirm", { name: deleting()!.name }) : undefined}
        confirmLabel={t("common.delete")}
        pending={remove.pending()}
        onConfirm={() => deleting() && void remove.run(deleting()!)}
      />
    </>
  );
}
