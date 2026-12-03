import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { PromotionScope } from "~/api/types";
import { createLoader, createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { t } from "~/i18n";
import { Input } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";
import { Thumb } from "~/components/ui/Table";

function ProductTarget(props: { value: string | null; onChange: (id: string | null) => void; error?: string | false }) {
  const [term, setTerm] = createSignal("");
  const [q, setQ] = createSignal<string | false>(false);
  const push = debounce((v: string) => setQ(v.trim() ? v.trim() : false), 250);
  const results = createQuery(q, (query) => api.products.list({ q: query, pageSize: 8 }));
  const selected = createQuery(() => props.value ?? false, (id) => api.products.get(id));

  return (
    <div class="space-y-2">
      <Show when={props.value ? selected.data() : undefined}>
        {(p) => (
          <div class="flex items-center gap-3 rounded-xl border border-border p-2">
            <Thumb src={p().images[0]} />
            <span class="flex-1 truncate text-sm font-medium">{p().title}</span>
            <button type="button" class="text-xs text-danger hover:underline" onClick={() => props.onChange(null)}>
              {t("common.remove")}
            </button>
          </div>
        )}
      </Show>
      <Input
        type="search"
        label={t("promotions.target")}
        placeholder={t("newOrder.pickerSearch")}
        value={term()}
        error={props.error}
        onInput={(e) => {
          setTerm(e.currentTarget.value);
          push(e.currentTarget.value);
        }}
      />
      <Show when={q() ? results.data() : undefined}>
        {(data) => (
          <ul class="max-h-56 overflow-y-auto rounded-xl border border-border p-1">
            <For each={data().items} fallback={<li class="px-3 py-3 text-sm text-muted">{t("top.noResults")}</li>}>
              {(p) => (
                <li>
                  <button
                    type="button"
                    class="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-surface-2"
                    onClick={() => {
                      props.onChange(p.id);
                      setTerm("");
                      setQ(false);
                    }}
                  >
                    <Thumb src={p.image} class="size-8" />
                    {p.title}
                  </button>
                </li>
              )}
            </For>
          </ul>
        )}
      </Show>
    </div>
  );
}

/** Category select or product search depending on the promotion scope. */
export function TargetPicker(props: { scope: PromotionScope; value: string | null; onChange: (id: string | null) => void; error?: string | false }) {
  const categories = createLoader(() => api.categories.list());
  return (
    <Show when={props.scope !== "all"}>
      <Show
        when={props.scope === "category"}
        fallback={<ProductTarget value={props.value} onChange={props.onChange} error={props.error} />}
      >
        <Select
          label={t("promotions.target")}
          placeholder={t("promotions.targetRequired")}
          value={props.value}
          onChange={(v) => props.onChange(v)}
          options={(categories.data() ?? []).map((c) => ({ value: c.id, label: c.name }))}
          error={props.error}
        />
      </Show>
    </Show>
  );
}
