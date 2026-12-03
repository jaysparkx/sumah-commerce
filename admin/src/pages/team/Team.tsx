import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { Role, TeamMember } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader } from "~/lib/query";
import { formatDate } from "~/lib/format";
import { can, me } from "~/lib/session";
import { t } from "~/i18n";
import { PersonCell } from "~/components/ui/Avatar";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { EmptyState } from "~/components/ui/EmptyState";
import { QueryView } from "~/components/ui/QueryView";
import { Select } from "~/components/ui/Select";
import { DataTable, type Column } from "~/components/ui/Table";
import { IconPlus, IconTrash } from "~/components/ui/icons";
import { AddMemberDialog, ROLES } from "./AddMemberDialog";

export default function Team() {
  const isOwner = () => can("owner");
  const query = createLoader(() => api.team.list());
  const [adding, setAdding] = createSignal(false);
  const [removing, setRemoving] = createSignal<TeamMember | null>(null);
  const isSelf = (m: TeamMember) => m.userId === me()?.user.id;

  const setRole = createAction((m: TeamMember, role: Role) => api.team.setRole(m.userId, role), {
    success: () => t("team.roleChanged"),
    onSuccess: () => query.refetch(),
    onError: () => query.refetch(),
  });
  const remove = createAction((m: TeamMember) => api.team.remove(m.userId), {
    success: () => t("common.deleted"),
    onSuccess: () => {
      setRemoving(null);
      query.refetch();
    },
  });

  const roleCell = (m: TeamMember) => (
    <Show when={isOwner() && !isSelf(m)} fallback={<Badge tone={m.role === "owner" ? "info" : "neutral"}>{t(`role.${m.role}`)}</Badge>}>
      <div class="w-36" onClick={(e) => e.stopPropagation()}>
        <Select aria-label={t("team.role")} value={m.role} onChange={(v) => v !== m.role && void setRole.run(m, v as Role)} options={ROLES.map((r) => ({ value: r, label: t(`role.${r}`) }))} />
      </div>
    </Show>
  );
  const removeCell = (m: TeamMember) => (
    <Show when={isOwner() && !isSelf(m)}>
      <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={t("common.remove")} onClick={() => setRemoving(m)}>
        <IconTrash class="size-4" />
      </Button>
    </Show>
  );
  const nameCell = (m: TeamMember) => (
    <div class="flex items-center gap-2">
      <PersonCell name={m.name} sub={`@${m.username}`} subDir="ltr" />
      <Show when={isSelf(m)}>
        <Badge tone="accent">{t("team.you")}</Badge>
      </Show>
    </div>
  );

  const columns: Column<TeamMember>[] = [
    { header: t("common.name"), cell: nameCell },
    { header: t("team.role"), cell: roleCell },
    { header: t("team.joined"), cell: (m) => <span class="text-muted">{formatDate(m.createdAt)}</span> },
    { header: "", cell: removeCell, class: "w-12" },
  ];
  const card = (m: TeamMember) => (
    <div class="flex items-center justify-between gap-3">
      {nameCell(m)}
      <div class="flex items-center gap-1">
        {roleCell(m)}
        {removeCell(m)}
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("team.title")}
        description={isOwner() ? t("team.roleHelp") : t("team.ownerOnly")}
        actions={
          <Show when={isOwner()}>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <IconPlus class="size-4" aria-hidden="true" />
              {t("team.add")}
            </Button>
          </Show>
        }
      />
      <Card padded={false}>
        <QueryView query={query}>
          {(list) => (
            <Show when={list.length > 0} fallback={<EmptyState title={t("team.title")} />}>
              <DataTable rows={list} columns={columns} card={card} />
            </Show>
          )}
        </QueryView>
      </Card>
      <AddMemberDialog open={adding()} onClose={() => setAdding(false)} onAdded={query.refetch} />
      <ConfirmDialog
        open={removing() !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("common.areYouSure")}
        description={removing() ? t("team.removeConfirm", { name: removing()!.name }) : undefined}
        confirmLabel={t("common.remove")}
        pending={remove.pending()}
        onConfirm={() => removing() && void remove.run(removing()!)}
      />
    </>
  );
}
