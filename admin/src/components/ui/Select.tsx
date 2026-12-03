import { Select as KSelect } from "@kobalte/core/select";
import { createUniqueId, Show } from "solid-js";
import { IconCheck, IconChevronDown } from "./icons";
import { Field } from "./Input";

/** Kobalte treats "" as no key, so empty values get a sentinel key. */
const EMPTY_KEY = "__empty__";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  options: SelectOption[];
  value: string | null | undefined;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  hint?: string;
  error?: string | false | null;
  disabled?: boolean;
  required?: boolean;
  class?: string;
  "aria-label"?: string;
}

/** Accessible single-select built on Kobalte, keyed by string values. */
export function Select(props: SelectProps) {
  const id = createUniqueId();
  const selected = () => props.options.find((o) => o.value === props.value) ?? null;
  return (
    <Field id={id} hint={props.hint} error={props.error} class={props.class}>
      <KSelect<SelectOption>
        options={props.options}
        optionValue={(o) => o.value || EMPTY_KEY}
        optionTextValue="label"
        value={selected()}
        onChange={(opt) => opt && props.onChange(opt.value)}
        disabled={props.disabled}
        required={props.required}
        validationState={props.error ? "invalid" : "valid"}
        placeholder={props.placeholder}
        gutter={6}
        sameWidth
        class="flex flex-col gap-1.5"
        itemComponent={(item) => (
          <KSelect.Item
            item={item.item}
            class="flex cursor-default items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-text outline-none data-[highlighted]:bg-surface-2"
          >
            <KSelect.ItemLabel>{item.item.rawValue.label}</KSelect.ItemLabel>
            <KSelect.ItemIndicator>
              <IconCheck class="size-4 text-link" />
            </KSelect.ItemIndicator>
          </KSelect.Item>
        )}
      >
        <Show when={props.label}>
          <KSelect.Label class="text-sm font-medium text-text">
            {props.label}
            <Show when={props.required}>
              <span class="text-danger ms-0.5" aria-hidden="true">*</span>
            </Show>
          </KSelect.Label>
        </Show>
        <KSelect.HiddenSelect />
        <KSelect.Trigger
          id={id}
          aria-label={props["aria-label"]}
          class="flex h-10 w-full items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 text-sm text-text transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted data-[invalid]:border-danger"
        >
          <KSelect.Value<SelectOption> class="truncate data-[placeholder-shown]:text-muted">
            {(state) => state.selectedOption()?.label}
          </KSelect.Value>
          <KSelect.Icon>
            <IconChevronDown class="size-4 text-muted" />
          </KSelect.Icon>
        </KSelect.Trigger>
        <KSelect.Portal>
          <KSelect.Content class="anim-pop z-50 max-h-72 overflow-auto rounded-xl border border-border bg-surface p-1 shadow-pop">
            <KSelect.Listbox class="outline-none" />
          </KSelect.Content>
        </KSelect.Portal>
      </KSelect>
    </Field>
  );
}
