import { useNavigate, useParams } from "@solidjs/router";
import { createEffect, createSignal, Show } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { api } from "~/api/client";
import type { Product, ProductInput, ProductOption, ProductStatus } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader, createQuery } from "~/lib/query";
import { can, storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button, LinkButton } from "~/components/ui/Button";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { ErrorState } from "~/components/ui/EmptyState";
import { ImageUploader } from "~/components/ui/ImageUploader";
import { Input, Textarea } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";
import { Skeleton } from "~/components/ui/Skeleton";
import { IconChevronStart } from "~/components/ui/icons";
import { OptionsBuilder } from "./OptionsBuilder";
import { VariantsTable } from "./VariantsTable";
import { buildMatrix, fromProduct, toInput, usableOptions, type VariantDraft } from "./variants";

interface EditorState {
  title: string;
  slug: string;
  description: string;
  status: ProductStatus;
  categoryId: string | null;
  images: string[];
  options: ProductOption[];
  variants: VariantDraft[];
}

const emptyState = (): EditorState => ({
  title: "",
  slug: "",
  description: "",
  status: "draft",
  categoryId: null,
  images: [],
  options: [],
  variants: buildMatrix([], []),
});

const fromProductState = (p: Product): EditorState => ({
  title: p.title,
  slug: p.slug,
  description: p.description,
  status: p.status,
  categoryId: p.categoryId,
  images: p.images,
  options: p.options,
  variants: fromProduct(p),
});

export default function ProductEditor() {
  const params = useParams();
  const navigate = useNavigate();
  const productId = () => params.id ?? "new";
  const isNew = () => productId() === "new";
  const readOnly = () => !can("manager");

  const product = createQuery(() => (isNew() ? false : productId()), (id) => api.products.get(id));
  const categories = createLoader(() => api.categories.list());
  const [state, setState] = createStore<EditorState>(emptyState());
  const [submitted, setSubmitted] = createSignal(false);
  const [confirmArchive, setConfirmArchive] = createSignal(false);

  createEffect(() => {
    if (isNew()) setState(reconcile(emptyState()));
    else if (product.data()) setState(reconcile(fromProductState(product.data()!)));
  });

  const currency = () => product.data()?.currency ?? storeCurrency();
  const setOptions = (options: ProductOption[]) => {
    setState("options", options);
    setState("variants", buildMatrix(options, state.variants));
  };

  const titleError = () => submitted() && !state.title.trim() && t("products.titleRequired");
  const valid = () => !!state.title.trim() && state.variants.length > 0 && state.variants.every((v) => v.price !== null);

  const toPayload = (): ProductInput => ({
    title: state.title.trim(),
    slug: state.slug.trim() || undefined,
    description: state.description,
    status: state.status,
    categoryId: state.categoryId,
    images: state.images,
    options: usableOptions(state.options),
    variants: state.variants.map(toInput),
  });

  const save = createAction(
    () => (isNew() ? api.products.create(toPayload()) : api.products.update(productId(), toPayload())),
    {
      success: () => (isNew() ? t("products.created") : t("common.saved")),
      onSuccess: (saved) => {
        setSubmitted(false);
        if (isNew()) navigate(`/products/${saved.id}`, { replace: true });
        else product.mutate(saved);
      },
    },
  );

  const archive = createAction(() => api.products.archive(productId()), {
    success: () => t("products.archived"),
    onSuccess: () => navigate("/products"),
  });

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (valid()) void save.run();
  };

  const statusOptions = () =>
    (["draft", "active", "archived"] as const).map((s) => ({ value: s, label: t(`products.status.${s}`) }));
  const categoryOptions = () => [
    { value: "", label: t("products.uncategorized") },
    ...(categories.data() ?? []).map((c) => ({ value: c.id, label: c.name })),
  ];

  return (
    <form onSubmit={submit} novalidate>
      <PageHeader
        title={isNew() ? t("products.new") : state.title || t("products.editTitle")}
        back={
          <LinkButton href="/products" size="icon-sm" variant="ghost" aria-label={t("common.back")}>
            <IconChevronStart class="size-5 ltr:rotate-180" />
          </LinkButton>
        }
        actions={
          <Show when={!readOnly()} fallback={<Badge>{t("common.readOnly")}</Badge>}>
            <Show when={!isNew()}>
              <Button variant="ghost" class="text-danger" onClick={() => setConfirmArchive(true)}>
                {t("products.archive")}
              </Button>
            </Show>
            <Button type="submit" variant="primary" loading={save.pending()}>
              {t("common.save")}
            </Button>
          </Show>
        }
      />
      <Show when={!product.error()} fallback={<ErrorState message={product.error()?.message} onRetry={product.refetch} />}>
        <Show when={isNew() || product.data()} fallback={<Skeleton class="h-96 w-full rounded-card" />}>
          <fieldset disabled={readOnly()} class="grid min-w-0 gap-5 lg:grid-cols-[1fr_320px]">
            <div class="min-w-0 space-y-5">
              <Card>
                <CardHeader title={t("products.basics")} />
                <div class="space-y-4">
                  <Input label={t("products.productTitle")} required value={state.title} onInput={(e) => setState("title", e.currentTarget.value)} error={titleError()} />
                  <Textarea label={t("products.description")} rows={5} value={state.description} onInput={(e) => setState("description", e.currentTarget.value)} />
                </div>
              </Card>
              <Card>
                <CardHeader title={t("products.images")} />
                <ImageUploader value={state.images} onChange={(images) => setState("images", images)} disabled={readOnly()} />
              </Card>
              <Card>
                <CardHeader title={t("products.options")} description={t("products.optionsHint")} />
                <OptionsBuilder options={state.options} onChange={setOptions} disabled={readOnly()} />
              </Card>
              <Card>
                <CardHeader title={t("products.variantsTitle")} description={submitted() && state.variants.length === 0 ? t("products.needVariant") : undefined} />
                <VariantsTable variants={state.variants} currency={currency()} submitted={submitted()} disabled={readOnly()} onChange={(i, patch) => setState("variants", i, patch)} />
              </Card>
            </div>
            <div class="space-y-5 lg:sticky lg:top-24 lg:self-start">
              <Card>
                <div class="space-y-4">
                  <Select label={t("common.status")} value={state.status} onChange={(v) => setState("status", v as ProductStatus)} options={statusOptions()} disabled={readOnly()} />
                  <Select label={t("products.category")} value={state.categoryId ?? ""} onChange={(v) => setState("categoryId", v || null)} options={categoryOptions()} disabled={readOnly()} />
                  <Input label={t("products.slug")} dir="ltr" hint={t("products.slugHint")} value={state.slug} onInput={(e) => setState("slug", e.currentTarget.value)} />
                </div>
              </Card>
            </div>
          </fieldset>
        </Show>
      </Show>
      <ConfirmDialog
        open={confirmArchive()}
        onOpenChange={setConfirmArchive}
        title={t("products.archive")}
        description={t("products.archiveConfirm")}
        confirmLabel={t("products.archive")}
        pending={archive.pending()}
        onConfirm={() => void archive.run()}
      />
    </form>
  );
}
