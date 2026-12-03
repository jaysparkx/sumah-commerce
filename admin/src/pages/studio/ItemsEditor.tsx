import { For, Index, Match, Switch } from "solid-js";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Input, Textarea } from "~/components/ui/Input";
import { Select, type SelectOption } from "~/components/ui/Select";
import { IconPlus, IconTrash } from "~/components/ui/icons";

export interface ItemField {
  key: string;
  label: string;
  kind?: "text" | "textarea" | "select";
  options?: SelectOption[];
}

/** Repeater for list props (features, testimonials, faq). */
export function ItemsEditor(props: {
  items: Record<string, string>[];
  fields: ItemField[];
  make: () => Record<string, string>;
  onChange: (items: Record<string, string>[]) => void;
}) {
  const update = (index: number, key: string, value: string) =>
    props.onChange(props.items.map((item, i) => (i === index ? { ...item, [key]: value } : item)));

  return (
    <div class="space-y-3">
      <span class="text-sm font-medium">{t("studio.items")}</span>
      <Index each={props.items}>
        {(item, i) => (
          <div class="space-y-3 rounded-xl border border-border p-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-muted">#{i + 1}</span>
              <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={t("common.remove")} onClick={() => props.onChange(props.items.filter((_, j) => j !== i))}>
                <IconTrash class="size-3.5" />
              </Button>
            </div>
            <For each={props.fields}>
              {(field) => (
                <Switch>
                  <Match when={field.kind === "select"}>
                    <Select label={field.label} value={item()[field.key] ?? ""} onChange={(v) => update(i, field.key, v)} options={field.options ?? []} />
                  </Match>
                  <Match when={field.kind === "textarea"}>
                    <Textarea label={field.label} value={item()[field.key] ?? ""} onInput={(e) => update(i, field.key, e.currentTarget.value)} />
                  </Match>
                  <Match when={true}>
                    <Input label={field.label} value={item()[field.key] ?? ""} onInput={(e) => update(i, field.key, e.currentTarget.value)} />
                  </Match>
                </Switch>
              )}
            </For>
          </div>
        )}
      </Index>
      <Button size="sm" onClick={() => props.onChange([...props.items, props.make()])}>
        <IconPlus class="size-4" aria-hidden="true" />
        {t("studio.addItem")}
      </Button>
    </div>
  );
}
