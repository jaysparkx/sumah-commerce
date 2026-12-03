import { createSignal, For, Index, Show } from "solid-js";
import type { ProductOption } from "~/api/types";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { controlClass, Input } from "~/components/ui/Input";
import { IconPlus, IconTrash, IconX } from "~/components/ui/icons";

const MAX_OPTIONS = 3;

function ValuesInput(props: { values: string[]; onChange: (values: string[]) => void; disabled?: boolean; label: string }) {
  const [draft, setDraft] = createSignal("");
  const commit = () => {
    const parts = draft().split(/[,،]/).map((v) => v.trim()).filter(Boolean);
    const next = [...props.values];
    for (const p of parts) if (!next.includes(p)) next.push(p);
    props.onChange(next);
    setDraft("");
  };
  return (
    <div class={`${controlClass} flex min-h-10 flex-wrap items-center gap-1.5 py-1.5`}>
      <For each={props.values}>
        {(value) => (
          <span class="inline-flex items-center gap-1 rounded-md bg-surface-2 py-0.5 ps-2 pe-1 text-sm">
            {value}
            <Show when={!props.disabled}>
              <button type="button" class="grid size-5 place-items-center rounded text-muted hover:text-danger" aria-label={`${t("common.remove")} ${value}`} onClick={() => props.onChange(props.values.filter((v) => v !== value))}>
                <IconX class="size-3.5" />
              </button>
            </Show>
          </span>
        )}
      </For>
      <input
        class="min-w-24 flex-1 bg-transparent text-sm outline-none"
        aria-label={props.label}
        disabled={props.disabled}
        value={draft()}
        onInput={(e) => setDraft(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && !draft() && props.values.length) {
            props.onChange(props.values.slice(0, -1));
          }
        }}
        onBlur={() => draft().trim() && commit()}
      />
    </div>
  );
}

/** Option name + value chips. Changes regenerate the variant matrix in the parent. */
export function OptionsBuilder(props: { options: ProductOption[]; onChange: (options: ProductOption[]) => void; disabled?: boolean }) {
  const update = (index: number, patch: Partial<ProductOption>) =>
    props.onChange(props.options.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  return (
    <div class="space-y-4">
      <Index each={props.options}>
        {(option, i) => (
          <div class="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
            <Input label={t("products.optionName")} value={option().name} disabled={props.disabled} onInput={(e) => update(i, { name: e.currentTarget.value })} />
            <div class="flex flex-col gap-1.5">
              <span class="text-sm font-medium">{t("products.optionValues")}</span>
              <ValuesInput label={t("products.optionValues")} values={option().values} disabled={props.disabled} onChange={(values) => update(i, { values })} />
            </div>
            <Show when={!props.disabled}>
              <Button size="icon" variant="ghost" class="text-danger" aria-label={t("common.remove")} onClick={() => props.onChange(props.options.filter((_, j) => j !== i))}>
                <IconTrash class="size-4" />
              </Button>
            </Show>
          </div>
        )}
      </Index>
      <Show when={!props.disabled && props.options.length < MAX_OPTIONS}>
        <Button size="sm" onClick={() => props.onChange([...props.options, { name: "", values: [] }])}>
          <IconPlus class="size-4" aria-hidden="true" />
          {t("products.addOption")}
        </Button>
      </Show>
    </div>
  );
}
