import type { OrderStatus, PaymentStatus } from "~/api/types";
import { t } from "~/i18n";
import { Badge, type BadgeTone } from "./Badge";

/**
 * One color family per order status, used everywhere:
 * blue = open (pending/confirmed), amber = in progress (preparing/ready),
 * violet = with courier, emerald = delivered, rose = cancelled/rejected/returned.
 */
const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: "info",
  confirmed: "info",
  preparing: "warning",
  ready: "warning",
  out_for_delivery: "violet",
  delivered: "success",
  cancelled: "danger",
  rejected: "danger",
  returned: "danger",
};

/** CSS color for charts and trackers, matching the pill tones. */
export const STATUS_COLOR: Record<OrderStatus, string> = {
  pending: "var(--sky)",
  confirmed: "var(--sky)",
  preparing: "var(--amber)",
  ready: "var(--amber)",
  out_for_delivery: "var(--violet)",
  delivered: "var(--emerald)",
  cancelled: "var(--rose)",
  rejected: "var(--rose)",
  returned: "var(--rose)",
};

export function StatusPill(props: { status: OrderStatus }) {
  return (
    <Badge tone={STATUS_TONE[props.status]} dot>
      {t(`status.${props.status}`)}
    </Badge>
  );
}

const PAYMENT_TONE: Record<PaymentStatus, BadgeTone> = { unpaid: "neutral", paid: "success", refunded: "warning" };

export function PaymentPill(props: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_TONE[props.status]}>{t(`payment.${props.status}`)}</Badge>;
}
