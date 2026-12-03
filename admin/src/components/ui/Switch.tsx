import { Switch as KSwitch } from "@kobalte/core/switch";
import { Show } from "solid-js";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  class?: string;
  "aria-label"?: string;
}

export function Switch(props: SwitchProps) {
  return (
    <KSwitch
      checked={props.checked}
      onChange={props.onChange}
      disabled={props.disabled}
      class={`inline-flex items-center justify-between gap-3 ${props.class ?? ""}`}
    >
      <Show when={props.label}>
        <div class="min-w-0">
          <KSwitch.Label class="text-sm font-medium text-text">{props.label}</KSwitch.Label>
          <Show when={props.description}>
            <KSwitch.Description class="text-xs text-muted">{props.description}</KSwitch.Description>
          </Show>
        </div>
      </Show>
      <KSwitch.Input class="peer" aria-label={props["aria-label"]} />
      <KSwitch.Control class="inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-border-strong p-0.5 transition-colors data-[checked]:bg-success data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
        <KSwitch.Thumb class="size-5 rounded-full bg-white shadow transition-transform data-[checked]:translate-x-5 rtl:data-[checked]:-translate-x-5" />
      </KSwitch.Control>
    </KSwitch>
  );
}
