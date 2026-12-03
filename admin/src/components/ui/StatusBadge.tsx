import type { OrderStatus, PaymentStatus } from "~/api/types";
import { t } from "~/i18n";
import { Badge, type BadgeTone } from "./Badge";

/** One consistent color per order status, used everywhere. */
export const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  confirmed: "info",
  preparing: "violet",
  ready: "teal",
  out_for_delivery: "accent",
  delivered: "success",
  cancelled: "neutral",
  rejected: "danger",
  returned: "danger",
};

export function StatusBadge(props: { status: OrderStatus }) {
  return (
    <Badge tone={STATUS_TONE[props.status]} dot>
      {t(`status.${props.status}`)}
    </Badge>
  );
}

const PAYMENT_TONE: Record<PaymentStatus, BadgeTone> = { unpaid: "neutral", paid: "success", refunded: "warning" };

export function PaymentBadge(props: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_TONE[props.status]}>{t(`payment.${props.status}`)}</Badge>;
}
