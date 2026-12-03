import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { Order, OrderStatus } from "~/api/types";
import { createAction } from "~/lib/action";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { Textarea } from "~/components/ui/Input";

const NEGATIVE: OrderStatus[] = ["cancelled", "rejected", "returned"];

/** Transition buttons from `allowedTransitions`, each behind a confirm with an optional note. */
export function OrderActions(props: { order: Order; onUpdated: (order: Order) => void; onConflict: () => void }) {
  const [target, setTarget] = createSignal<OrderStatus | null>(null);
  const [note, setNote] = createSignal("");

  const transition = createAction(
    (to: OrderStatus) => api.orders.transition(props.order.id, { to, note: note().trim() || undefined, version: props.order.version }),
    {
      success: () => t("orders.transitioned"),
      onSuccess: (order) => {
        setTarget(null);
        setNote("");
        props.onUpdated(order);
      },
      onError: (err) => {
        if (err.status === 409) {
          setTarget(null);
          props.onConflict();
        }
      },
    },
  );

  const hint = (to: OrderStatus) =>
    NEGATIVE.includes(to) ? t("orders.restockHint") : to === "delivered" ? t("orders.paidHint") : undefined;

  return (
    <>
      <Show when={props.order.allowedTransitions.length > 0} fallback={<p class="text-sm text-muted">{t("orders.noTransitions")}</p>}>
        <div class="flex flex-wrap gap-2">
          <For each={props.order.allowedTransitions}>
            {(to) => (
              <Button size="sm" variant={NEGATIVE.includes(to) ? "secondary" : "primary"} class={NEGATIVE.includes(to) ? "text-danger" : ""} onClick={() => setTarget(to)}>
                {t("orders.moveTo", { status: t(`status.${to}`) })}
              </Button>
            )}
          </For>
        </div>
      </Show>
      <ConfirmDialog
        open={target() !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={target() ? t("orders.transitionTitle", { status: t(`status.${target()!}`) }) : ""}
        description={target() ? hint(target()!) : undefined}
        tone={target() && NEGATIVE.includes(target()!) ? "danger" : "primary"}
        pending={transition.pending()}
        onConfirm={() => target() && void transition.run(target()!)}
      >
        <Textarea label={t("orders.transitionNote")} value={note()} onInput={(e) => setNote(e.currentTarget.value)} maxLength={500} />
      </ConfirmDialog>
    </>
  );
}
