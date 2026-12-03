import { createEffect, createSignal, createUniqueId, splitProps } from "solid-js";
import type { Currency } from "~/api/types";
import { MINOR_DIGITS, minorToInput, parseMoneyInput } from "~/lib/money";
import { locale, t } from "~/i18n";
import { controlClass, describedBy, Field } from "./Input";

interface MoneyInputProps {
  /** Integer minor units, or null when empty. */
  value: number | null;
  onChange: (minor: number | null) => void;
  currency: Currency;
  label?: string;
  hint?: string;
  error?: string | false | null;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  class?: string;
  "aria-label"?: string;
}

/**
 * Money field that only ever emits integer minor units. IQD accepts whole numbers;
 * USD accepts up to two decimals and is converted to cents by string parsing.
 */
export function MoneyInput(props: MoneyInputProps) {
  const [local] = splitProps(props, ["value", "currency"]);
  const id = createUniqueId();
  const [text, setText] = createSignal(minorToInput(local.value, local.currency));
  const [invalid, setInvalid] = createSignal(false);

  createEffect(() => {
    const current = parseMoneyInput(text(), local.currency);
    if (current !== local.value) setText(minorToInput(local.value, local.currency));
  });

  const onInput = (raw: string) => {
    setText(raw);
    const parsed = parseMoneyInput(raw, local.currency);
    const bad = parsed !== null && Number.isNaN(parsed);
    setInvalid(bad);
    if (!bad) props.onChange(parsed);
  };

  const error = () => props.error || (invalid() ? t("common.invalidNumber") : undefined);
  const suffix = () => (local.currency === "USD" ? "$" : locale() === "ar" ? "د.ع" : "IQD");

  return (
    <Field id={id} label={props.label} hint={props.hint} error={error()} required={props.required} class={props.class}>
      <div class="relative" dir="ltr">
        <input
          id={id}
          type="text"
          inputMode={MINOR_DIGITS[local.currency] === 0 ? "numeric" : "decimal"}
          autocomplete="off"
          class={`${controlClass} h-10 pe-12 text-start tabular-nums`}
          value={text()}
          placeholder={props.placeholder}
          disabled={props.disabled}
          required={props.required}
          aria-label={props["aria-label"]}
          aria-invalid={error() ? true : undefined}
          aria-describedby={describedBy(id, props.hint, error())}
          onInput={(e) => onInput(e.currentTarget.value)}
        />
        <span class="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-muted" aria-hidden="true">
          {suffix()}
        </span>
      </div>
    </Field>
  );
}
