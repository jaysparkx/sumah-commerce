import { Match, Show, Switch } from "solid-js";
import { api } from "~/api/client";
import type { Section } from "~/api/types";
import { createLoader } from "~/lib/query";
import { t } from "~/i18n";
import { ImageField } from "~/components/ui/ImageUploader";
import { Input, Textarea } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";
import { ItemsEditor } from "./ItemsEditor";
import { FEATURE_ICONS, items, num, str } from "./sections";

type Update = (key: string, value: unknown) => void;

function TextField(props: { section: Section; field: string; label: string; update: Update; multiline?: boolean; ltr?: boolean }) {
  return (
    <Show
      when={props.multiline}
      fallback={<Input label={props.label} dir={props.ltr ? "ltr" : undefined} value={str(props.section.props, props.field)} onInput={(e) => props.update(props.field, e.currentTarget.value)} />}
    >
      <Textarea label={props.label} rows={5} value={str(props.section.props, props.field)} onInput={(e) => props.update(props.field, e.currentTarget.value)} />
    </Show>
  );
}

function CtaFields(props: { section: Section; update: Update }) {
  return (
    <div class="grid gap-4 sm:grid-cols-2">
      <TextField section={props.section} field="ctaLabel" label={t("field.ctaLabel")} update={props.update} />
      <TextField section={props.section} field="ctaHref" label={t("field.ctaHref")} update={props.update} ltr />
    </div>
  );
}

/** Props form per section type — fields mirror the API.md props table. */
export function SectionForm(props: { section: Section; update: Update }) {
  const categories = createLoader(() => api.categories.list());
  const p = () => props.section.props;
  const image = () => (
    <ImageField label={t("common.image")} value={str(p(), "image") || null} onChange={(url) => props.update("image", url ?? "")} />
  );

  return (
    <div class="space-y-4">
      <Show when={props.section.type !== "features"}>
        <TextField section={props.section} field="title" label={t("common.title")} update={props.update} />
      </Show>
      <Switch>
        <Match when={props.section.type === "hero"}>
          <TextField section={props.section} field="subtitle" label={t("field.subtitle")} update={props.update} />
          {image()}
          <CtaFields section={props.section} update={props.update} />
          <Select
            label={t("field.align")}
            value={str(p(), "align") || "center"}
            onChange={(v) => props.update("align", v)}
            options={[
              { value: "start", label: t("field.align.start") },
              { value: "center", label: t("field.align.center") },
            ]}
          />
        </Match>
        <Match when={props.section.type === "products"}>
          <Select
            label={t("field.source")}
            value={str(p(), "source") || "latest"}
            onChange={(v) => {
              props.update("source", v);
              if (v !== "category") props.update("categoryId", undefined);
            }}
            options={(["latest", "category", "sale"] as const).map((s) => ({ value: s, label: t(`field.source.${s}`) }))}
          />
          <Show when={str(p(), "source") === "category"}>
            <Select
              label={t("products.category")}
              placeholder={t("promotions.targetRequired")}
              value={str(p(), "categoryId")}
              onChange={(v) => props.update("categoryId", v)}
              options={(categories.data() ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          </Show>
          <Input
            label={t("field.limit")}
            type="number"
            min="1"
            max="24"
            value={num(p(), "limit", 8)}
            onInput={(e) => props.update("limit", Math.min(24, Math.max(1, Math.trunc(Number(e.currentTarget.value)) || 1)))}
          />
        </Match>
        <Match when={props.section.type === "banner"}>
          <TextField section={props.section} field="text" label={t("common.text")} update={props.update} multiline />
          {image()}
          <CtaFields section={props.section} update={props.update} />
        </Match>
        <Match when={props.section.type === "features"}>
          <ItemsEditor
            items={items(p())}
            make={() => ({ icon: "star", title: "", text: "" })}
            onChange={(list) => props.update("items", list)}
            fields={[
              { key: "icon", label: t("field.icon"), kind: "select", options: FEATURE_ICONS.map((i) => ({ value: i, label: t(`icon.${i}`) })) },
              { key: "title", label: t("common.title") },
              { key: "text", label: t("common.text"), kind: "textarea" },
            ]}
          />
        </Match>
        <Match when={props.section.type === "testimonials"}>
          <ItemsEditor
            items={items(p())}
            make={() => ({ name: "", text: "" })}
            onChange={(list) => props.update("items", list)}
            fields={[
              { key: "name", label: t("common.name") },
              { key: "text", label: t("common.text"), kind: "textarea" },
            ]}
          />
        </Match>
        <Match when={props.section.type === "faq"}>
          <ItemsEditor
            items={items(p())}
            make={() => ({ q: "", a: "" })}
            onChange={(list) => props.update("items", list)}
            fields={[
              { key: "q", label: t("field.question") },
              { key: "a", label: t("field.answer"), kind: "textarea" },
            ]}
          />
        </Match>
        <Match when={props.section.type === "text"}>
          <TextField section={props.section} field="body" label={t("field.body")} update={props.update} multiline />
        </Match>
      </Switch>
    </div>
  );
}
