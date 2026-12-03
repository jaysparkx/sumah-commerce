import { createUniqueId, Show, splitProps, type JSX, type ParentProps } from "solid-js";

export const controlClass =
  "w-full rounded-control border border-transparent bg-surface-2 px-3 text-sm text-text placeholder:text-muted/70 " +
  "transition-colors hover:border-border-strong focus:border-focus focus:bg-surface focus:outline-2 focus:outline-offset-0 focus:outline-focus/30 " +
  "disabled:cursor-not-allowed disabled:opacity-70 disabled:text-muted aria-[invalid=true]:border-danger";

interface FieldProps {
  id: string;
  label?: string;
  hint?: string;
  error?: string | false | null;
  required?: boolean;
  class?: string;
}

/** Label + control + hint/error wiring with accessible ids. */
export function Field(props: ParentProps<FieldProps>) {
  return (
    <div class={`flex flex-col gap-1.5 ${props.class ?? ""}`}>
      <Show when={props.label}>
        <label for={props.id} class="text-sm font-medium text-text">
          {props.label}
          <Show when={props.required}>
            <span class="text-danger ms-0.5" aria-hidden="true">*</span>
          </Show>
        </label>
      </Show>
      {props.children}
      <Show when={props.error}>
        <p id={`${props.id}-error`} class="text-xs text-danger" role="alert">
          {props.error}
        </p>
      </Show>
      <Show when={props.hint && !props.error}>
        <p id={`${props.id}-hint`} class="text-xs text-muted">
          {props.hint}
        </p>
      </Show>
    </div>
  );
}

export const describedBy = (id: string, hint?: string, error?: string | false | null) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type InputProps = JSX.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string | false | null;
  wrapperClass?: string;
};

export function Input(props: InputProps) {
  const [local, rest] = splitProps(props, ["label", "hint", "error", "wrapperClass", "class", "id"]);
  const id = local.id ?? createUniqueId();
  return (
    <Field id={id} label={local.label} hint={local.hint} error={local.error} required={rest.required} class={local.wrapperClass}>
      <input
        id={id}
        class={`${controlClass} h-10 ${local.class ?? ""}`}
        aria-invalid={local.error ? true : undefined}
        aria-describedby={describedBy(id, local.hint, local.error)}
        {...rest}
      />
    </Field>
  );
}

type TextareaProps = JSX.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
  error?: string | false | null;
  wrapperClass?: string;
};

export function Textarea(props: TextareaProps) {
  const [local, rest] = splitProps(props, ["label", "hint", "error", "wrapperClass", "class", "id"]);
  const id = local.id ?? createUniqueId();
  return (
    <Field id={id} label={local.label} hint={local.hint} error={local.error} required={rest.required} class={local.wrapperClass}>
      <textarea
        id={id}
        rows={3}
        class={`${controlClass} py-2 leading-relaxed ${local.class ?? ""}`}
        aria-invalid={local.error ? true : undefined}
        aria-describedby={describedBy(id, local.hint, local.error)}
        {...rest}
      />
    </Field>
  );
}
