import { For, Show } from "solid-js";
import { api } from "~/api/client";
import type { ActivityEntry } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createQuery } from "~/lib/query";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Card, PageHeader } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { DataTable, type Column } from "~/components/ui/Table";

const ENTITIES = ["", "order", "product", "variant", "category", "promotion", "expense", "settings", "storefront", "member", "customer", "delivery_zone", "media"] as const;

/** Compact, human-readable summary of an entry's recorded data. */
function details(e: ActivityEntry): string {
  const d = e.data ?? {};
  const parts: string[] = [];
  for (const key of ["number", "title", "name", "product", "variant", "username", "to", "delta", "reason", "role", "version"]) {
    const v = d[key];
    if (v !== undefined && v !== null && v !== "") parts.push(key === "number" ? `#${v}` : key === "delta" && Number(v) > 0 ? `+${v}` : String(v));
  }
  if (e.action === "settings.update") parts.push(Object.keys(d).join("، "));
  return parts.join(" · ");
}

export default function Activity() {
  const params = useListParams();
  const entity = () => params.get("entity") || "";
  const query = createQuery(() => ({ entity: entity() || undefined, page: params.page(), pageSize: PAGE_SIZE }), (f) => api.activity.list(f));

  const label = (action: string) => {
    const key = `activity.action.${action}`;
    const text = t(key as never);
    return text === key ? action : text;
  };
  const columns: Column<ActivityEntry>[] = [
    { header: t("activity.when"), cell: (e) => <span class="whitespace-nowrap text-muted tabular-nums">{formatDateTime(e.createdAt)}</span> },
    { header: t("activity.who"), cell: (e) => <span class="font-medium">{e.actorName || "—"}</span> },
    { header: t("activity.what"), cell: (e) => <Badge>{label(e.action)}</Badge> },
    { header: t("activity.details"), cell: (e) => <span class="line-clamp-1 text-muted">{details(e)}</span> },
  ];
  const card = (e: ActivityEntry) => (
    <div class="min-w-0">
      <div class="flex items-center justify-between gap-2">
        <Badge>{label(e.action)}</Badge>
        <span class="text-xs text-muted tabular-nums">{formatDateTime(e.createdAt)}</span>
      </div>
      <p class="mt-1 truncate text-sm">
        <span class="font-medium">{e.actorName || "—"}</span> <span class="text-muted">{details(e)}</span>
      </p>
    </div>
  );

  return (
    <>
      <PageHeader title={t("activity.title")} description={t("activity.subtitle")} />
      <Card padded={false}>
        <div class="flex flex-wrap gap-2 px-4 py-4 md:px-6" role="tablist" aria-label={t("activity.filter")}>
          <For each={ENTITIES}>
            {(value) => (
              <button
                type="button"
                role="tab"
                aria-selected={entity() === value}
                class={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${entity() === value ? "bg-ink text-ink-fg" : "bg-surface-2 text-muted hover:text-text"}`}
                onClick={() => params.set({ entity: value || undefined, page: 1 })}
              >
                {value ? t(`activity.entity.${value}` as never) : t("common.all")}
              </button>
            )}
          </For>
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show when={data.items.length > 0} fallback={<EmptyState title={t("activity.empty")} />}>
              <DataTable rows={data.items} columns={columns} card={card} rowLabel={(e) => label(e.action)} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
    </>
  );
}
