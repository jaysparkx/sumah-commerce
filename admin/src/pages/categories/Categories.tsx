import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { Category } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader } from "~/lib/query";
import { formatNumber } from "~/lib/format";
import { can } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { EmptyState } from "~/components/ui/EmptyState";
import { QueryView } from "~/components/ui/QueryView";
import { moveId, SortableList } from "~/components/ui/SortableList";
import { Switch } from "~/components/ui/Switch";
import { Thumb } from "~/components/ui/Table";
import { IconArrowDown, IconArrowUp, IconEdit, IconPlus, IconTrash } from "~/components/ui/icons";
import { CategoryDialog } from "./CategoryDialog";

export default function Categories() {
  const editable = () => can("manager");
  const query = createLoader(() => api.categories.list());
  const [editing, setEditing] = createSignal<Category | null>(null);
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [deleting, setDeleting] = createSignal<Category | null>(null);

  const reorder = createAction((ids: string[]) => api.categories.reorder(ids), {
    success: () => t("categories.reordered"),
    onError: () => query.refetch(),
  });
  const applyOrder = (ids: string[]) => {
    const list = query.data() ?? [];
    const byId = new Map(list.map((c) => [c.id, c]));
    query.mutate(ids.map((id) => byId.get(id)!).filter(Boolean));
    void reorder.run(ids);
  };

  const toggleHidden = createAction((c: Category, hidden: boolean) => api.categories.update(c.id, { hidden }), {
    success: () => t("common.saved"),
    onSuccess: (updated) => query.mutate((query.data() ?? []).map((c) => (c.id === updated.id ? updated : c))),
  });

  const remove = createAction((c: Category) => api.categories.remove(c.id), {
    success: () => t("common.deleted"),
    onSuccess: () => {
      setDeleting(null);
      query.refetch();
    },
  });

  const openDialog = (c: Category | null) => {
    setEditing(c);
    setDialogOpen(true);
  };

  return (
    <>
      <PageHeader
        title={t("categories.title")}
        description={editable() ? t("categories.dragHint") : undefined}
        actions={
          <Show when={editable()}>
            <Button variant="primary" onClick={() => openDialog(null)}>
              <IconPlus class="size-4" aria-hidden="true" />
              {t("categories.new")}
            </Button>
          </Show>
        }
      />
      <Card padded={false}>
        <QueryView query={query}>
          {(list) => (
            <Show when={list.length > 0} fallback={<EmptyState title={t("categories.empty")} description={t("categories.emptyHint")} />}>
              <SortableList
                items={list}
                getId={(c) => c.id}
                onReorder={applyOrder}
                disabled={!editable()}
                class="divide-y divide-border"
                itemClass="bg-surface"
              >
                {(c, handle) => (
                  <div class="flex items-center gap-3 px-3 py-3 md:px-4">
                    {handle}
                    <Thumb src={c.image} />
                    <div class="min-w-0 flex-1">
                      <p class="truncate font-medium">{c.name}</p>
                      <p class="truncate text-xs text-muted" dir="ltr">/{c.slug}</p>
                    </div>
                    <Badge class="hidden sm:inline-flex">{t("categories.products", { n: formatNumber(c.productCount) })}</Badge>
                    <Show when={editable()} fallback={c.hidden ? <Badge tone="warning">{t("common.hidden")}</Badge> : null}>
                      <Switch aria-label={t("categories.hide")} checked={!c.hidden} onChange={(visible) => void toggleHidden.run(c, !visible)} />
                      <div class="flex">
                        <Button size="icon-sm" variant="ghost" aria-label={t("common.moveUp")} onClick={() => applyOrder(moveId(list.map((x) => x.id), c.id, -1))}>
                          <IconArrowUp class="size-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label={t("common.moveDown")} onClick={() => applyOrder(moveId(list.map((x) => x.id), c.id, 1))}>
                          <IconArrowDown class="size-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label={t("common.edit")} onClick={() => openDialog(c)}>
                          <IconEdit class="size-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={t("common.delete")} onClick={() => setDeleting(c)}>
                          <IconTrash class="size-4" />
                        </Button>
                      </div>
                    </Show>
                  </div>
                )}
              </SortableList>
            </Show>
          )}
        </QueryView>
      </Card>
      <CategoryDialog open={dialogOpen()} category={editing()} onClose={() => setDialogOpen(false)} onSaved={query.refetch} />
      <ConfirmDialog
        open={deleting() !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("common.areYouSure")}
        description={deleting() ? t("categories.deleteConfirm", { name: deleting()!.name }) : undefined}
        confirmLabel={t("common.delete")}
        pending={remove.pending()}
        onConfirm={() => deleting() && void remove.run(deleting()!)}
      />
    </>
  );
}
