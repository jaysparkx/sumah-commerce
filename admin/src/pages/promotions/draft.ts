import type { PromotionInput } from "~/api/types";

/** Editable promotion: money fields may be empty while typing. */
export type PromotionDraft = Omit<PromotionInput, "value" | "minSubtotal"> & {
  value: number | null;
  minSubtotal: number | null;
  withCode: boolean;
};

export const blankDraft = (): PromotionDraft => ({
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

export type RuleKey = "scope" | "minSubtotal" | "period" | "usage";
export const RULES: RuleKey[] = ["scope", "minSubtotal", "period", "usage"];

/** A rule is shown when its field differs from the "no condition" default. */
export function ruleIsSet(d: PromotionDraft, key: RuleKey): boolean {
  switch (key) {
    case "scope":
      return d.scope !== "all";
    case "minSubtotal":
      return (d.minSubtotal ?? 0) > 0;
    case "period":
      return d.startsAt !== null || d.endsAt !== null;
    case "usage":
      return d.usageLimit !== null;
  }
}

/** Field values that mean "no condition" for each rule. */
export const RULE_RESET: Record<RuleKey, Partial<PromotionDraft>> = {
  scope: { scope: "all", targetId: null },
  minSubtotal: { minSubtotal: 0 },
  period: { startsAt: null, endsAt: null },
  usage: { usageLimit: null },
};
