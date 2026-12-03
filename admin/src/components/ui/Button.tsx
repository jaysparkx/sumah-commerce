import { A } from "@solidjs/router";
import { Show, splitProps, type JSX, type ParentProps } from "solid-js";
import { IconSpinner } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
export type ButtonSize = "sm" | "md" | "icon" | "icon-sm";

const base =
  "inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none " +
  "transition-colors disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-fg hover:bg-primary-hover shadow-card",
  secondary: "bg-surface text-text border border-border hover:bg-surface-2 shadow-card",
  ghost: "text-text hover:bg-surface-2",
  subtle: "bg-surface-2 text-text hover:bg-border",
  danger: "bg-danger text-white hover:bg-danger-hover dark:text-bg",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  icon: "h-10 w-10",
  "icon-sm": "h-8 w-8",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", extra = ""): string {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

type ButtonProps = ParentProps<
  JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
  }
>;

export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, ["variant", "size", "loading", "class", "children", "disabled", "type"]);
  return (
    <button
      type={local.type ?? "button"}
      class={buttonClass(local.variant, local.size, local.class)}
      disabled={local.disabled || local.loading}
      aria-busy={local.loading || undefined}
      {...rest}
    >
      <Show when={local.loading}>
        <IconSpinner class="size-4 animate-spin" aria-hidden="true" />
      </Show>
      {local.children}
    </button>
  );
}

type LinkButtonProps = ParentProps<{
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  class?: string;
  "aria-label"?: string;
}>;

/** Router link styled as a button. */
export function LinkButton(props: LinkButtonProps) {
  return (
    <A href={props.href} class={buttonClass(props.variant, props.size, props.class)} aria-label={props["aria-label"]}>
      {props.children}
    </A>
  );
}
