import { useNavigate } from "@solidjs/router";
import { createEffect, createSignal, For } from "solid-js";
import { api } from "~/api/client";
import type { CustomerDetail } from "~/api/types";
import { createAction } from "~/lib/action";
import { createQuery } from "~/lib/query";
import { formatMoney } from "~/lib/money";
import { formatDate, formatDateTime, formatNumber } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Input, Textarea } from "~/components/ui/Input";
import { QueryView } from "~/components/ui/QueryView";
import { Sheet } from "~/components/ui/Sheet";
import { StatusBadge } from "~/components/ui/StatusBadge";

function CustomerBody(props: { customer: CustomerDetail; onSaved: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = createSignal("");
  const [notes, setNotes] = createSignal("");
  createEffect(() => {
    setName(props.customer.name);
    setNotes(props.customer.notes);
  });
  const dirty = () => name() !== props.customer.name || notes() !== props.customer.notes;
  const save = createAction(() => api.customers.update(props.customer.id, { name: name().trim(), notes: notes() }), {
    success: () => t("common.saved"),
    onSuccess: props.onSaved,
  });
  const currency = storeCurrency();

  return (
    <div class="space-y-6">
      <dl class="grid grid-cols-3 gap-3 rounded-xl bg-surface-2 p-3 text-sm">
        <div>
          <dt class="text-xs text-muted">{t("customers.orderCount")}</dt>
          <dd class="font-bold tabular-nums">{formatNumber(props.customer.orderCount)}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">{t("customers.totalSpent")}</dt>
          <dd class="font-bold tabular-nums">{formatMoney(props.customer.totalSpent, currency)}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">{t("customers.lastOrder")}</dt>
          <dd class="font-bold">{formatDate(props.customer.lastOrderAt)}</dd>
        </div>
      </dl>
      <form
        class="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name().trim()) void save.run();
        }}
      >
        <Input label={t("common.name")} value={name()} onInput={(e) => setName(e.currentTarget.value)} error={!name().trim() && t("common.required")} />
        <Textarea label={t("common.notes")} value={notes()} onInput={(e) => setNotes(e.currentTarget.value)} />
        <div class="flex justify-end">
          <Button type="submit" size="sm" variant="primary" disabled={!dirty()} loading={save.pending()}>
            {t("common.save")}
          </Button>
        </div>
      </form>
      <section>
        <h3 class="mb-2 text-sm font-bold">{t("customers.history")}</h3>
        <ul class="divide-y divide-border">
          <For each={props.customer.orders} fallback={<li class="py-6 text-center text-sm text-muted">{t("orders.empty")}</li>}>
            {(o) => (
              <li>
                <button type="button" class="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-start hover:bg-surface-2" onClick={() => navigate(`/orders?id=${o.id}`)}>
                  <div>
                    <p class="text-sm font-medium">#{o.number}</p>
                    <p class="text-xs text-muted">{formatDateTime(o.createdAt)}</p>
                  </div>
                  <div class="flex flex-col items-end gap-1">
                    <span class="text-sm tabular-nums">{formatMoney(o.total, o.currency)}</span>
                    <StatusBadge status={o.status} />
                  </div>
                </button>
              </li>
            )}
          </For>
        </ul>
      </section>
    </div>
  );
}

export function CustomerDrawer(props: { customerId: string; onClose: () => void; onChanged: () => void }) {
  const query = createQuery(() => props.customerId || false, (id) => api.customers.get(id));
  return (
    <Sheet
      open={!!props.customerId}
      onOpenChange={(open) => !open && props.onClose()}
      title={query.data()?.name ?? t("orders.customer")}
      description={query.data()?.phone}
    >
      <QueryView query={query}>
        {(customer) => (
          <CustomerBody
            customer={customer}
            onSaved={() => {
              query.refetch();
              props.onChanged();
            }}
          />
        )}
      </QueryView>
    </Sheet>
  );
}
