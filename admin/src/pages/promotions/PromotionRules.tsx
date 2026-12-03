import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import type { SetStoreFunction } from "solid-js/store";
import type { Currency, PromotionScope } from "~/api/types";
import { formatDate, formatNumber, isoToLocalInput, localInputToIso } from "~/lib/format";
import { formatMoney } from "~/lib/money";
import { t, type DictKey } from "~/i18n";
import { buttonClass } from "~/components/ui/Button";
import { Input } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";
import { AndConnector, RuleCard, RuleGroup } from "~/components/ui/RuleCard";
import { Select } from "~/components/ui/Select";
import { IconPlus } from "~/components/ui/icons";
import { RULE_RESET, RULES, ruleIsSet, type PromotionDraft, type RuleKey } from "./draft";
import { TargetPicker } from "./TargetPicker";

const FIELD: Record<RuleKey, DictKey> = {
  scope: "promotions.rule.scope",
  minSubtotal: "promotions.minSubtotal",
  period: "promotions.rule.period",
  usage: "promotions.usageLimit",
};
const OPERATOR: Record<RuleKey, DictKey> = {
  scope: "promotions.op.equals",
  minSubtotal: "promotions.op.gte",
  period: "promotions.op.between",
  usage: "promotions.op.lte",
};

interface Props {
  draft: PromotionDraft;
  setDraft: SetStoreFunction<PromotionDraft>;
  currency: Currency;
  /** Changes whenever the form is (re)opened, resetting the added-rule state. */
  openKey: unknown;
  targetError?: string | false;
  usageCount?: number;
}

/** Promotion conditions as stacked rule cards (1:1 with existing Promotion fields). */
export function PromotionRules(props: Props) {
  const [added, setAdded] = createSignal<RuleKey[]>([]);
  createEffect(() => {
    void props.openKey;
    setAdded([]);
  });

  const shown = () => RULES.filter((k) => ruleIsSet(props.draft, k) || added().includes(k));
  const hidden = () => RULES.filter((k) => !shown().includes(k));
  const add = (key: RuleKey) => {
    setAdded((a) => [...a, key]);
    if (key === "scope") props.setDraft({ scope: "category", targetId: null });
  };
  const remove = (key: RuleKey) => {
    setAdded((a) => a.filter((k) => k !== key));
    props.setDraft(RULE_RESET[key]);
  };

  const summary = (key: RuleKey): string => {
    const d = props.draft;
    switch (key) {
      case "scope":
        return t(`promotions.scope.${d.scope}`);
      case "minSubtotal":
        return formatMoney(d.minSubtotal ?? 0, props.currency);
      case "period":
        return d.startsAt || d.endsAt ? `${formatDate(d.startsAt)} – ${formatDate(d.endsAt)}` : t("promotions.anyTime");
      case "usage":
        return d.usageLimit === null ? t("promotions.unlimited") : t("promotions.times", { n: formatNumber(d.usageLimit) });
    }
  };

  const addMenu = (
    <Show when={hidden().length > 0}>
      <DropdownMenu gutter={6} placement="bottom-start">
        <DropdownMenu.Trigger class={buttonClass("secondary", "sm")}>
          <IconPlus class="size-4" aria-hidden="true" />
          {t("promotions.addRule")}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="anim-pop z-50 min-w-48 rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-border outline-none">
            <For each={hidden()}>
              {(key) => (
                <DropdownMenu.Item class="cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2" onSelect={() => add(key)}>
                  {t(FIELD[key])}
                </DropdownMenu.Item>
              )}
            </For>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </Show>
  );

  return (
    <div>
      <div class="mb-3">
        <h3 class="text-sm font-bold">{t("promotions.rules")}</h3>
        <p class="text-xs text-muted">{shown().length ? t("promotions.rulesHint") : t("promotions.noRules")}</p>
      </div>
      <RuleGroup footer={addMenu}>
        <For each={shown()}>
          {(key, i) => (
            <>
              <Show when={i() > 0}>
                <AndConnector />
              </Show>
              <RuleCard field={t(FIELD[key])} operator={t(OPERATOR[key])} summary={summary(key)} onRemove={() => remove(key)}>
                <Switch>
                  <Match when={key === "scope"}>
                    <div class="space-y-2">
                      <Select
                        aria-label={t("promotions.rule.scope")}
                        value={props.draft.scope}
                        onChange={(v) => props.setDraft({ scope: v as PromotionScope, targetId: null })}
                        options={(["category", "product"] as const).map((s) => ({ value: s, label: t(`promotions.scope.${s}`) }))}
                      />
                      <TargetPicker scope={props.draft.scope} value={props.draft.targetId} onChange={(id) => props.setDraft("targetId", id)} error={props.targetError} />
                    </div>
                  </Match>
                  <Match when={key === "minSubtotal"}>
                    <MoneyInput aria-label={t("promotions.minSubtotal")} currency={props.currency} value={props.draft.minSubtotal} onChange={(v) => props.setDraft("minSubtotal", v)} />
                  </Match>
                  <Match when={key === "period"}>
                    <div class="grid gap-2 sm:grid-cols-2">
                      <Input aria-label={t("promotions.startsAt")} type="datetime-local" value={isoToLocalInput(props.draft.startsAt)} onChange={(e) => props.setDraft("startsAt", localInputToIso(e.currentTarget.value))} />
                      <Input aria-label={t("promotions.endsAt")} type="datetime-local" value={isoToLocalInput(props.draft.endsAt)} onChange={(e) => props.setDraft("endsAt", localInputToIso(e.currentTarget.value))} />
                    </div>
                  </Match>
                  <Match when={key === "usage"}>
                    <div class="flex items-center gap-3">
                      <Input
                        aria-label={t("promotions.usageLimit")}
                        wrapperClass="flex-1"
                        type="number"
                        min="1"
                        inputMode="numeric"
                        placeholder={t("promotions.unlimited")}
                        value={props.draft.usageLimit ?? ""}
                        onInput={(e) => props.setDraft("usageLimit", e.currentTarget.value === "" ? null : Math.max(1, Math.trunc(Number(e.currentTarget.value))))}
                      />
                      <Show when={props.usageCount !== undefined}>
                        <span class="shrink-0 text-xs text-muted">
                          {t("promotions.usage")}: {formatNumber(props.usageCount!)}
                        </span>
                      </Show>
                    </div>
                  </Match>
                </Switch>
              </RuleCard>
            </>
          )}
        </For>
      </RuleGroup>
    </div>
  );
}
