import type { Dashboard, OrderStatus } from "~/api/types";

/** The forward path of an order; terminal statuses are mapped onto it below. */
export const PROGRESS: OrderStatus[] = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered"];

/** Furthest progress step a status implies (returned orders were at least handed to the courier). */
const REACHED: Record<OrderStatus, number> = {
  pending: 0,
  confirmed: 1,
  preparing: 2,
  ready: 3,
  out_for_delivery: 4,
  delivered: 5,
  returned: 4,
  cancelled: 0,
  rejected: 0,
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Order counts (not money): share of orders that reached each step, from current status counts. */
export function funnel(counts: Record<OrderStatus, number>) {
  const entries = Object.entries(counts) as [OrderStatus, number][];
  const total = sum(entries.map(([, n]) => n ?? 0));
  return PROGRESS.map((step, k) => {
    const reached = sum(entries.filter(([s]) => REACHED[s] >= k).map(([, n]) => n ?? 0));
    return { step, reached, percent: total ? Math.round((reached / total) * 100) : 0 };
  });
}

/** delivered / (delivered + cancelled + rejected + returned), or null without closed orders. */
export function completionRatio(c: Record<OrderStatus, number>): number | null {
  const closed = (c.delivered ?? 0) + (c.cancelled ?? 0) + (c.rejected ?? 0) + (c.returned ?? 0);
  return closed ? (c.delivered ?? 0) / closed : null;
}

/**
 * Whole-percent change of the second half of the series vs the first half (same length).
 * Null when there are fewer than two points or the first half is zero — never invented.
 */
export function halfDelta(series: Dashboard["series"], key: "revenue" | "orders"): number | null {
  const half = Math.floor(series.length / 2);
  if (half < 1) return null;
  const first = sum(series.slice(0, half).map((p) => p[key]));
  const second = sum(series.slice(series.length - half).map((p) => p[key]));
  if (first === 0) return null;
  return Math.round(((second - first) / first) * 100);
}
