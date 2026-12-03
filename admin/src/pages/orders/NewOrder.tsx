import { useNavigate } from "@solidjs/router";
import { createEffect, createSignal, For, Show } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { api } from "~/api/client";
import type { InventoryItem, QuoteInput } from "~/api/types";
import { createAction } from "~/lib/action";
import { createQuery } from "~/lib/query";
import { debounce } from "~/lib/debounce";
import { GOVERNORATES } from "~/lib/governorates";
import { storeCurrency } from "~/lib/session";
import { formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { Button, LinkButton } from "~/components/ui/Button";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { Input, Textarea } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";
import { Select } from "~/components/ui/Select";
import { Switch } from "~/components/ui/Switch";
import { Thumb } from "~/components/ui/Table";
import { IconChevronStart, IconMinus, IconPlus, IconSpinner, IconTrash } from "~/components/ui/icons";
import { QuoteSummary } from "./QuoteSummary";
import { VariantPicker } from "./VariantPicker";

interface DraftLine {
  variantId: string;
  quantity: number;
  item: InventoryItem;
}

const PHONE_RE = /^07\d{9}$/;

export default function NewOrder() {
  const navigate = useNavigate();
  const [form, setForm] = createStore({ customerName: "", phone: "", governorate: "", address: "", notes: "" });
  const [lines, setLines] = createStore<DraftLine[]>([]);
  const [promoInput, setPromoInput] = createSignal("");
  const [promoCode, setPromoCode] = createSignal("");
  const [overrideFee, setOverrideFee] = createSignal(false);
  const [fee, setFee] = createSignal<number | null>(null);
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const [submitted, setSubmitted] = createSignal(false);
  const idempotencyKey = crypto.randomUUID();

  // Live quote, debounced so quantity typing does not flood the server.
  const [quoteInput, setQuoteInput] = createSignal<QuoteInput | false>(false);
  const pushQuote = debounce(setQuoteInput, 350);
  createEffect(() => {
    const payload = lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }));
    pushQuote(
      payload.length
        ? { lines: payload, promoCode: promoCode() || undefined, governorate: form.governorate || undefined }
        : false,
    );
  });
  const quote = createQuery(quoteInput, (input) => api.store.quote(input));

  const addItem = (item: InventoryItem) => {
    const index = lines.findIndex((l) => l.variantId === item.variantId);
    if (index >= 0) setLines(index, "quantity", (q) => q + 1);
    else setLines(lines.length, { variantId: item.variantId, quantity: 1, item });
    setPickerOpen(false);
  };
  const setQty = (index: number, qty: number) => setLines(index, "quantity", Math.max(1, Math.trunc(qty) || 1));
  const removeLine = (index: number) => setLines(produce((ls) => ls.splice(index, 1)));

  const errors = () => ({
    customerName: !form.customerName.trim() && t("common.required"),
    phone: !PHONE_RE.test(form.phone) && t("newOrder.phoneInvalid"),
    governorate: !form.governorate && t("common.required"),
    address: !form.address.trim() && t("common.required"),
    lines: lines.length === 0 && t("newOrder.noLines"),
  });
  const valid = () => Object.values(errors()).every((e) => !e);
  const show = (e: string | false) => (submitted() ? e : false);

  const create = createAction(
    () =>
      api.orders.create({
        customerName: form.customerName.trim(),
        phone: form.phone,
        governorate: form.governorate,
        address: form.address.trim(),
        notes: form.notes.trim(),
        lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        promoCode: promoCode() || undefined,
        deliveryFee: overrideFee() && fee() !== null ? fee()! : undefined,
        idempotencyKey,
      }),
    {
      success: (order) => t("newOrder.created", { n: order.number }),
      onSuccess: (order) => navigate(`/orders?id=${order.id}`, { replace: true }),
    },
  );

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (valid()) void create.run();
  };

  return (
    <form onSubmit={submit} novalidate>
      <PageHeader
        title={t("newOrder.title")}
        back={
          <LinkButton href="/orders" size="icon-sm" variant="ghost" aria-label={t("common.back")}>
            <IconChevronStart class="size-5 ltr:rotate-180" />
          </LinkButton>
        }
      />
      <div class="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div class="space-y-5">
          <Card>
            <CardHeader title={t("newOrder.customer")} />
            <div class="grid gap-4 sm:grid-cols-2">
              <Input label={t("common.name")} required value={form.customerName} onInput={(e) => setForm("customerName", e.currentTarget.value)} error={show(errors().customerName)} />
              <Input
                label={t("common.phone")}
                required
                type="tel"
                inputMode="numeric"
                dir="ltr"
                placeholder="07XXXXXXXXX"
                maxLength={11}
                hint={t("newOrder.phoneHint")}
                value={form.phone}
                onInput={(e) => setForm("phone", e.currentTarget.value.replace(/\D/g, ""))}
                error={show(errors().phone)}
              />
              <Select
                label={t("orders.governorate")}
                required
                placeholder={t("newOrder.selectGovernorate")}
                value={form.governorate}
                onChange={(v) => setForm("governorate", v)}
                options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                error={show(errors().governorate)}
              />
              <Input label={t("orders.address")} required value={form.address} onInput={(e) => setForm("address", e.currentTarget.value)} error={show(errors().address)} />
              <Textarea wrapperClass="sm:col-span-2" label={t("common.notes")} value={form.notes} onInput={(e) => setForm("notes", e.currentTarget.value)} />
            </div>
          </Card>

          <Card>
            <CardHeader
              title={t("newOrder.items")}
              action={
                <Button size="sm" onClick={() => setPickerOpen(true)}>
                  <IconPlus class="size-4" aria-hidden="true" />
                  {t("newOrder.addProduct")}
                </Button>
              }
            />
            <Show when={lines.length > 0} fallback={<p class={`py-6 text-center text-sm ${show(errors().lines) ? "text-danger" : "text-muted"}`}>{t("newOrder.noLines")}</p>}>
              <ul class="divide-y divide-border">
                <For each={lines}>
                  {(line, i) => (
                    <li class="flex items-center gap-3 py-3">
                      <Thumb src={line.item.image} class="size-12" />
                      <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-medium">{line.item.productTitle}</p>
                        <p class="truncate text-xs text-muted">{line.item.variantTitle}</p>
                        <p class="text-xs text-muted">{t("newOrder.available", { n: formatNumber(line.item.available) })}</p>
                      </div>
                      <div class="flex items-center gap-1" dir="ltr">
                        <Button size="icon-sm" variant="subtle" aria-label="-" onClick={() => setQty(i(), line.quantity - 1)}>
                          <IconMinus class="size-4" />
                        </Button>
                        <input
                          type="number"
                          min="1"
                          class="h-8 w-14 rounded-lg border border-border bg-surface text-center text-sm tabular-nums"
                          value={line.quantity}
                          aria-label={t("common.quantity")}
                          onChange={(e) => setQty(i(), Number(e.currentTarget.value))}
                        />
                        <Button size="icon-sm" variant="subtle" aria-label="+" onClick={() => setQty(i(), line.quantity + 1)}>
                          <IconPlus class="size-4" />
                        </Button>
                      </div>
                      <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={t("common.remove")} onClick={() => removeLine(i())}>
                        <IconTrash class="size-4" />
                      </Button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Card>
        </div>

        <div class="lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader title={t("newOrder.summary")} action={quote.loading() ? <IconSpinner class="size-4 animate-spin text-muted" aria-label={t("newOrder.quoting")} /> : undefined} />
            <div class="mb-4 flex items-end gap-2">
              <Input wrapperClass="flex-1" label={t("orders.promo")} dir="ltr" value={promoInput()} onInput={(e) => setPromoInput(e.currentTarget.value.toUpperCase())} />
              <Button onClick={() => setPromoCode(promoInput().trim())}>{t("newOrder.applyPromo")}</Button>
            </div>
            <Switch class="mb-3 w-full" label={t("newOrder.overrideFee")} checked={overrideFee()} onChange={setOverrideFee} />
            <Show when={overrideFee()}>
              <MoneyInput class="mb-4" aria-label={t("orders.deliveryFee")} currency={quote.data()?.currency ?? storeCurrency()} value={fee()} onChange={setFee} />
            </Show>
            <Show when={quote.error()}>
              <p class="mb-3 text-sm text-danger" role="alert">{quote.error()?.message}</p>
            </Show>
            <Show when={lines.length > 0 && quote.data()}>
              {(q) => <QuoteSummary quote={q()} feeOverride={overrideFee() ? fee() : null} />}
            </Show>
            <Button type="submit" variant="primary" class="mt-5 w-full" loading={create.pending()}>
              {t("newOrder.submit")}
            </Button>
          </Card>
        </div>
      </div>
      <VariantPicker open={pickerOpen()} onOpenChange={setPickerOpen} onPick={addItem} />
    </form>
  );
}
