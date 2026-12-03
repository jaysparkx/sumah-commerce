import { useNavigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { ProductStatus, ProductSummary } from "~/api/types";
import { useListParams, PAGE_SIZE } from "~/lib/params";
import { createLoader, createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { formatMoney } from "~/lib/money";
import { formatNumber } from "~/lib/format";
import { can } from "~/lib/session";
import { t } from "~/i18n";
import { Badge, type BadgeTone } from "~/components/ui/Badge";
import { LinkButton } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { Chips } from "~/components/ui/Chips";
import { EmptyState } from "~/components/ui/EmptyState";
import { Input } from "~/components/ui/Input";
import { Pagination } from "~/components/ui/Pagination";
import { QueryView } from "~/components/ui/QueryView";
import { Select } from "~/components/ui/Select";
import { DataTable, Thumb, type Column } from "~/components/ui/Table";
import { IconPlus } from "~/components/ui/icons";

const STATUS_TONE: Record<ProductStatus, BadgeTone> = { active: "success", draft: "neutral", archived: "warning" };

export function ProductStatusBadge(props: { status: ProductStatus }) {
  return <Badge tone={STATUS_TONE[props.status]}>{t(`products.status.${props.status}`)}</Badge>;
}

const priceRange = (p: ProductSummary) =>
  p.priceMin === p.priceMax
    ? formatMoney(p.priceMin, p.currency)
    : `${formatMoney(p.priceMin, p.currency)} – ${formatMoney(p.priceMax, p.currency)}`;

export default function ProductsList() {
  const navigate = useNavigate();
  const params = useListParams();
  const [search, setSearch] = createSignal(params.get("q"));
  const pushSearch = debounce((q: string) => params.set({ q }), 300);
  const categories = createLoader(() => api.categories.list());

  const query = createQuery(
    () => ({
      q: params.get("q"),
      status: (params.get("status") || undefined) as ProductStatus | undefined,
      categoryId: params.get("categoryId"),
      page: params.page(),
      pageSize: PAGE_SIZE,
    }),
    (f) => api.products.list(f),
  );

  const columns: Column<ProductSummary>[] = [
    {
      header: t("products.productTitle"),
      cell: (p) => (
        <div class="flex items-center gap-3">
          <Thumb src={p.image} class="size-11" />
          <span class="font-medium">{p.title}</span>
        </div>
      ),
      sortValue: (p) => p.title,
    },
    { header: t("common.status"), cell: (p) => <ProductStatusBadge status={p.status} /> },
    { header: t("products.category"), cell: (p) => <span class="text-muted">{p.categoryName ?? t("products.uncategorized")}</span> },
    { header: t("products.variantCount"), cell: (p) => formatNumber(p.variantCount), numeric: true },
    { header: t("products.stock"), numeric: true, cell: (p) => <span class={p.totalStock <= 0 ? "text-danger" : ""}>{formatNumber(p.totalStock)}</span>, sortValue: (p) => p.totalStock },
    { header: t("products.price"), numeric: true, cell: (p) => <span class="font-bold">{priceRange(p)}</span>, sortValue: (p) => p.priceMin },
  ];

  const card = (p: ProductSummary) => (
    <div class="flex items-center gap-3">
      <Thumb src={p.image} class="size-12" />
      <div class="min-w-0 flex-1">
        <p class="truncate font-medium">{p.title}</p>
        <p class="text-xs text-muted">
          {priceRange(p)} · {t("products.stock")}: {formatNumber(p.totalStock)}
        </p>
      </div>
      <ProductStatusBadge status={p.status} />
    </div>
  );

  return (
    <>
      <PageHeader
        title={t("products.title")}
        actions={
          <Show when={can("manager")}>
            <LinkButton href="/products/new" variant="primary">
              <IconPlus class="size-4" aria-hidden="true" />
              {t("products.new")}
            </LinkButton>
          </Show>
        }
      />
      <Card padded={false}>
        <div class="flex flex-col gap-3 px-4 py-4 md:px-6 lg:flex-row lg:items-center">
          <Input
            type="search"
            wrapperClass="lg:w-72"
            placeholder={t("common.searchPlaceholder")}
            aria-label={t("common.search")}
            value={search()}
            onInput={(e) => {
              setSearch(e.currentTarget.value);
              pushSearch(e.currentTarget.value);
            }}
          />
          <Chips
            aria-label={t("common.status")}
            value={params.get("status")}
            onChange={(status) => params.set({ status })}
            options={[
              { value: "", label: t("common.all") },
              { value: "active", label: t("products.status.active") },
              { value: "draft", label: t("products.status.draft") },
              { value: "archived", label: t("products.status.archived") },
            ]}
          />
          <Select
            class="lg:ms-auto lg:w-56"
            aria-label={t("products.category")}
            value={params.get("categoryId")}
            onChange={(categoryId) => params.set({ categoryId })}
            options={[{ value: "", label: t("common.all") }, ...(categories.data() ?? []).map((c) => ({ value: c.id, label: c.name }))]}
          />
        </div>
        <QueryView query={query}>
          {(data) => (
            <Show
              when={data.items.length > 0}
              fallback={
                <EmptyState
                  title={t("products.empty")}
                  description={t("products.emptyHint")}
                  action={can("manager") ? <LinkButton href="/products/new" variant="primary">{t("products.new")}</LinkButton> : undefined}
                />
              }
            >
              <DataTable rows={data.items} columns={columns} card={card} onRowClick={(p) => navigate(`/products/${p.id}`)} rowLabel={(p) => p.title} />
              <Pagination page={params.page()} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => params.set({ page })} />
            </Show>
          )}
        </QueryView>
      </Card>
    </>
  );
}
