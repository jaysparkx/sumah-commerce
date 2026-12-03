import { createEffect, createSignal } from "solid-js";
import { api } from "~/api/client";
import type { Category } from "~/api/types";
import { createAction } from "~/lib/action";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Modal } from "~/components/ui/Dialog";
import { ImageField } from "~/components/ui/ImageUploader";
import { Input } from "~/components/ui/Input";
import { Switch } from "~/components/ui/Switch";

/** Create (category = null) or edit a category. */
export function CategoryDialog(props: { open: boolean; category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = createSignal("");
  const [slug, setSlug] = createSignal("");
  const [image, setImage] = createSignal<string | null>(null);
  const [hidden, setHidden] = createSignal(false);
  const [submitted, setSubmitted] = createSignal(false);

  createEffect(() => {
    if (!props.open) return;
    setName(props.category?.name ?? "");
    setSlug(props.category?.slug ?? "");
    setImage(props.category?.image ?? null);
    setHidden(props.category?.hidden ?? false);
    setSubmitted(false);
  });

  const save = createAction(
    () => {
      const body = { name: name().trim(), slug: slug().trim() || undefined, image: image(), hidden: hidden() };
      return props.category ? api.categories.update(props.category.id, body) : api.categories.create(body);
    },
    {
      success: () => t("common.saved"),
      onSuccess: () => {
        props.onSaved();
        props.onClose();
      },
    },
  );

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (name().trim()) void save.run();
  };

  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => !open && props.onClose()}
      title={props.category ? t("categories.edit") : t("categories.new")}
      footer={
        <>
          <Button onClick={props.onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="category-form" variant="primary" loading={save.pending()}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="category-form" class="space-y-4" onSubmit={submit} novalidate>
        <Input label={t("common.name")} required value={name()} onInput={(e) => setName(e.currentTarget.value)} error={submitted() && !name().trim() && t("common.required")} />
        <Input label={t("products.slug")} dir="ltr" hint={t("products.slugHint")} value={slug()} onInput={(e) => setSlug(e.currentTarget.value)} />
        <ImageField label={t("common.image")} value={image()} onChange={setImage} />
        <Switch class="w-full" label={t("categories.hide")} checked={hidden()} onChange={setHidden} />
      </form>
    </Modal>
  );
}
