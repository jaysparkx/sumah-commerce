import { createEffect, createSignal } from "solid-js";
import { api } from "~/api/client";
import type { Order } from "~/api/types";
import { createAction } from "~/lib/action";
import { formatMoney } from "~/lib/money";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Input, Textarea } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";

/** Address/notes and the merchant's real costs (editable even after delivery). */
export function OrderEditForm(props: { order: Order; onUpdated: (order: Order) => void; onConflict: () => void }) {
  const [address, setAddress] = createSignal("");
  const [notes, setNotes] = createSignal("");
  const [deliveryCost, setDeliveryCost] = createSignal<number | null>(0);
  const [extraCost, setExtraCost] = createSignal<number | null>(0);

  createEffect(() => {
    setAddress(props.order.address);
    setNotes(props.order.notes);
    setDeliveryCost(props.order.deliveryCost);
    setExtraCost(props.order.extraCost);
  });

  const dirty = () =>
    address() !== props.order.address ||
    notes() !== props.order.notes ||
    (deliveryCost() ?? 0) !== props.order.deliveryCost ||
    (extraCost() ?? 0) !== props.order.extraCost;

  const save = createAction(
    () =>
      api.orders.update(props.order.id, {
        address: address(),
        notes: notes(),
        deliveryCost: deliveryCost() ?? 0,
        extraCost: extraCost() ?? 0,
        version: props.order.version,
      }),
    {
      success: () => t("orders.updated"),
      onSuccess: props.onUpdated,
      onError: (err) => err.status === 409 && props.onConflict(),
    },
  );

  const money = (v: number) => formatMoney(v, props.order.currency);

  return (
    <form
      class="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run();
      }}
    >
      <Input label={t("orders.address")} value={address()} onInput={(e) => setAddress(e.currentTarget.value)} />
      <Textarea label={t("common.notes")} value={notes()} onInput={(e) => setNotes(e.currentTarget.value)} />
      <div class="grid gap-3 sm:grid-cols-2">
        <MoneyInput label={t("orders.deliveryCost")} currency={props.order.currency} value={deliveryCost()} onChange={setDeliveryCost} />
        <MoneyInput label={t("orders.extraCost")} currency={props.order.currency} value={extraCost()} onChange={setExtraCost} />
      </div>
      <dl class="grid grid-cols-2 gap-3 rounded-xl bg-surface-2 p-3 text-sm">
        <div>
          <dt class="text-muted">{t("orders.cogs")}</dt>
          <dd class="font-medium tabular-nums">{money(props.order.cogs)}</dd>
        </div>
        <div>
          <dt class="text-muted">{t("orders.grossProfit")}</dt>
          <dd class={`font-bold tabular-nums ${props.order.grossProfit < 0 ? "text-danger" : "text-success"}`}>{money(props.order.grossProfit)}</dd>
        </div>
      </dl>
      <div class="flex justify-end">
        <Button type="submit" variant="primary" size="sm" disabled={!dirty()} loading={save.pending()}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
