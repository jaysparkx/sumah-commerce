import { Index, Show } from "solid-js";
import type { Currency } from "~/api/types";
import { formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { Input } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";
import type { VariantDraft } from "./variants";

interface Props {
  variants: VariantDraft[];
  currency: Currency;
  disabled?: boolean;
  submitted: boolean;
  onChange: (index: number, patch: Partial<VariantDraft>) => void;
}

const int = (raw: string) => Math.max(0, Math.trunc(Number(raw)) || 0);

/** One block per variant: sku, price, compare-at, cost, alert threshold and stock. */
export function VariantsTable(props: Props) {
  return (
    <ul class="space-y-3">
      <Index each={props.variants}>
        {(v, i) => (
          <li class="rounded-xl border border-border p-3">
            <p class="mb-3 text-sm font-bold">{v().optionValues.length ? v().key : t("products.default")}</p>
            <div class="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
              <Input label={t("products.sku")} dir="ltr" value={v().sku} disabled={props.disabled} onInput={(e) => props.onChange(i, { sku: e.currentTarget.value })} />
              <MoneyInput
                label={t("products.price")}
                required
                currency={props.currency}
                value={v().price}
                disabled={props.disabled}
                onChange={(price) => props.onChange(i, { price })}
                error={props.submitted && v().price === null && t("common.required")}
              />
              <MoneyInput label={t("products.compareAt")} currency={props.currency} value={v().compareAtPrice} disabled={props.disabled} onChange={(compareAtPrice) => props.onChange(i, { compareAtPrice })} />
              <MoneyInput label={t("products.cost")} currency={props.currency} value={v().cost} disabled={props.disabled} onChange={(cost) => props.onChange(i, { cost })} />
              <Input label={t("products.lowStock")} type="number" min="0" inputMode="numeric" value={v().lowStockThreshold} disabled={props.disabled} onInput={(e) => props.onChange(i, { lowStockThreshold: int(e.currentTarget.value) })} />
              <Show
                when={v().id}
                fallback={
                  <Input label={t("products.initialStock")} type="number" min="0" inputMode="numeric" value={v().initialStock} disabled={props.disabled} onInput={(e) => props.onChange(i, { initialStock: int(e.currentTarget.value) })} />
                }
              >
                <div class="flex flex-col gap-1.5">
                  <span class="text-sm font-medium">{t("products.available")}</span>
                  <p class="flex h-10 items-center text-sm font-bold tabular-nums" title={t("products.stockViaInventory")}>
                    {formatNumber(v().available ?? 0)}
                  </p>
                </div>
              </Show>
            </div>
          </li>
        )}
      </Index>
    </ul>
  );
}
