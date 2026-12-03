import { createSignal } from "solid-js";
import type { Currency, Me, Role } from "~/api/types";

const [me, setMe] = createSignal<Me | null>(null);
export { me, setMe };

export const ROLE_RANK: Record<Role, number> = { sales: 1, manager: 2, owner: 3 };

/** True when the signed-in user has at least `min` role. */
export function can(min: Role): boolean {
  const current = me();
  return !!current && ROLE_RANK[current.role] >= ROLE_RANK[min];
}

/** The store currency — used for money fields whose response carries no `currency`. */
export const storeCurrency = (): Currency => me()?.store.currency ?? "IQD";
