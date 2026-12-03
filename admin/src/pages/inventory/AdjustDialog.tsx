import { createEffect, createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import type { AdjustReason, InventoryItem } from "~/api/types";
import { createAction } from "~/lib/action";
import { formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Modal } from "~/components/ui/Dialog";
import { Input } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";

const REASONS: AdjustReason[] = ["restock", "correction", "damage", "return"];

export function AdjustDialog(props: { item: InventoryItem | null; onClose: () => void; onAdjusted: (item: InventoryItem) => void }) {
  const [delta, setDelta] = createSignal("");
  const [reason, setReason] = createSignal<AdjustReason>("restock");
  const [submitted, setSubmitted] = createSignal(false);

  createEffect(() => {
    if (props.item) {
      setDelta("");
      setReason("restock");
      setSubmitted(false);
    }
  });

  const parsed = () => (/^-?\d+$/.test(delta().trim()) ? Number(delta().trim()) : Number.NaN);
  const valid = () => Number.isInteger(parsed()) && parsed() !== 0;

  const adjust = createAction(() => api.inventory.adjust(props.item!.variantId, { delta: parsed(), reason: reason() }), {
    success: () => t("inventory.adjusted"),
    onSuccess: (item) => {
      props.onAdjusted(item);
      props.onClose();
    },
  });

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (valid()) void adjust.run();
  };

  return (
    <Modal
      open={props.item !== null}
      onOpenChange={(open) => !open && props.onClose()}
      title={props.item ? t("inventory.adjustTitle", { name: props.item.productTitle }) : ""}
      description={props.item?.variantTitle}
      size="sm"
      footer={
        <>
          <Button onClick={props.onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="adjust-form" variant="primary" loading={adjust.pending()}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="adjust-form" class="space-y-4" onSubmit={submit} novalidate>
        <Input
          label={t("inventory.delta")}
          inputMode="numeric"
          dir="ltr"
          placeholder="+10 / -2"
          value={delta()}
          onInput={(e) => setDelta(e.currentTarget.value.replace(/[^\d-]/g, ""))}
          error={submitted() && !valid() && t("inventory.deltaInvalid")}
          required
        />
        <Select
          label={t("inventory.reason")}
          value={reason()}
          onChange={(v) => setReason(v as AdjustReason)}
          options={REASONS.map((r) => ({ value: r, label: t(`inventory.reason.${r}`) }))}
        />
        <Show when={props.item && valid()}>
          <p class="rounded-lg bg-surface-2 px-3 py-2 text-sm tabular-nums">
            {t("inventory.newStock", { n: formatNumber(props.item!.available + parsed()) })}
          </p>
        </Show>
      </form>
    </Modal>
  );
}
