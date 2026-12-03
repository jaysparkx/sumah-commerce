import { createEffect, createSignal, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { api } from "~/api/client";
import type { Promotion, PromotionInput, PromotionKind, PromotionScope } from "~/api/types";
import { createAction } from "~/lib/action";
import { isoToLocalInput, localInputToIso } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Input } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";
import { Select } from "~/components/ui/Select";
import { Sheet } from "~/components/ui/Sheet";
import { Switch } from "~/components/ui/Switch";
import { TabStrip } from "~/components/ui/Tabs";
import { TargetPicker } from "./TargetPicker";

type Draft = Omit<PromotionInput, "value" | "minSubtotal"> & { value: number | null; minSubtotal: number | null; withCode: boolean };

const blank = (): Draft => ({
  name: "",
  code: null,
  withCode: true,
  kind: "percent",
  value: null,
  scope: "all",
  targetId: null,
  minSubtotal: 0,
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  active: true,
});

export function PromotionForm(props: { open: boolean; promotion: Promotion | null; onClose: () => void; onSaved: () => void; onDelete: (p: Promotion) => void }) {
  const [draft, setDraft] = createStore<Draft>(blank());
  const [submitted, setSubmitted] = createSignal(false);
  const currency = storeCurrency;

  createEffect(() => {
    if (!props.open) return;
    const p = props.promotion;
    setDraft(p ? { ...p, withCode: p.code !== null } : blank());
    setSubmitted(false);
  });

  const errors = () => ({
    name: !draft.name.trim() && t("common.required"),
    code: draft.withCode && !draft.code?.trim() && t("common.required"),
    value:
      draft.value === null
        ? t("common.required")
        : draft.kind === "percent" && (draft.value < 1 || draft.value > 100) && t("promotions.percentInvalid"),
    target: draft.scope !== "all" && !draft.targetId && t("promotions.targetRequired"),
  });
  const show = (e: string | false) => (submitted() ? e : false);

  const payload = (): PromotionInput => ({
    name: draft.name.trim(),
    code: draft.withCode ? draft.code!.trim().toUpperCase() : null,
    kind: draft.kind,
    value: draft.value ?? 0,
    scope: draft.scope,
    targetId: draft.scope === "all" ? null : draft.targetId,
    minSubtotal: draft.minSubtotal ?? 0,
    startsAt: draft.startsAt,
    endsAt: draft.endsAt,
    usageLimit: draft.usageLimit,
    active: draft.active,
  });

  const save = createAction(
    () => (props.promotion ? api.promotions.update(props.promotion.id, payload()) : api.promotions.create(payload())),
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
    if (Object.values(errors()).every((x) => !x)) void save.run();
  };

  return (
    <Sheet
      open={props.open}
      onOpenChange={(open) => !open && props.onClose()}
      title={props.promotion ? t("promotions.edit") : t("promotions.new")}
      description={t("promotions.noStack")}
      footer={
        <>
          <Show when={props.promotion}>
            <Button variant="ghost" class="me-auto text-danger" onClick={() => props.onDelete(props.promotion!)}>
              {t("common.delete")}
            </Button>
          </Show>
          <Button onClick={props.onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="promo-form" variant="primary" loading={save.pending()}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="promo-form" class="space-y-4" onSubmit={submit} novalidate>
        <Input label={t("common.name")} required value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} error={show(errors().name)} />
        <div class="space-y-2">
          <span class="text-sm font-medium">{t("promotions.type")}</span>
          <TabStrip
            variant="pill"
            aria-label={t("promotions.type")}
            value={draft.withCode ? "code" : "auto"}
            onChange={(v) => setDraft({ withCode: v === "code", code: v === "code" ? draft.code ?? "" : null })}
            items={[
              { value: "code", label: t("promotions.withCode") },
              { value: "auto", label: t("promotions.automatic") },
            ]}
          />
        </div>
        <Show when={draft.withCode}>
          <Input label={t("promotions.code")} dir="ltr" required value={draft.code ?? ""} onInput={(e) => setDraft("code", e.currentTarget.value.toUpperCase())} error={show(errors().code)} />
        </Show>
        <div class="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("promotions.kind")}
            value={draft.kind}
            onChange={(v) => setDraft({ kind: v as PromotionKind, value: null })}
            options={[
              { value: "percent", label: t("promotions.percent") },
              { value: "fixed", label: t("promotions.fixed") },
            ]}
          />
          <Show
            when={draft.kind === "fixed"}
            fallback={
              <Input
                label={`${t("promotions.value")} (%)`}
                type="number"
                min="1"
                max="100"
                inputMode="numeric"
                required
                value={draft.value ?? ""}
                onInput={(e) => setDraft("value", e.currentTarget.value === "" ? null : Math.trunc(Number(e.currentTarget.value)))}
                error={show(errors().value)}
              />
            }
          >
            <MoneyInput label={t("promotions.value")} required currency={currency()} value={draft.value} onChange={(v) => setDraft("value", v)} error={show(errors().value)} />
          </Show>
        </div>
        <Select
          label={t("promotions.scope")}
          value={draft.scope}
          onChange={(v) => setDraft({ scope: v as PromotionScope, targetId: null })}
          options={(["all", "category", "product"] as const).map((s) => ({ value: s, label: t(`promotions.scope.${s}`) }))}
        />
        <TargetPicker scope={draft.scope} value={draft.targetId} onChange={(id) => setDraft("targetId", id)} error={show(errors().target)} />
        <MoneyInput label={t("promotions.minSubtotal")} currency={currency()} value={draft.minSubtotal} onChange={(v) => setDraft("minSubtotal", v)} />
        <div class="grid gap-4 sm:grid-cols-2">
          <Input label={t("promotions.startsAt")} type="datetime-local" value={isoToLocalInput(draft.startsAt)} onChange={(e) => setDraft("startsAt", localInputToIso(e.currentTarget.value))} />
          <Input label={t("promotions.endsAt")} type="datetime-local" value={isoToLocalInput(draft.endsAt)} onChange={(e) => setDraft("endsAt", localInputToIso(e.currentTarget.value))} />
        </div>
        <Input
          label={t("promotions.usageLimit")}
          type="number"
          min="1"
          inputMode="numeric"
          placeholder={t("promotions.unlimited")}
          value={draft.usageLimit ?? ""}
          onInput={(e) => setDraft("usageLimit", e.currentTarget.value === "" ? null : Math.max(1, Math.trunc(Number(e.currentTarget.value))))}
        />
        <Switch class="w-full" label={t("common.active")} checked={draft.active} onChange={(v) => setDraft("active", v)} />
      </form>
    </Sheet>
  );
}
