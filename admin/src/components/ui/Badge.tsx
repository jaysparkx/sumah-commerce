import type { ParentProps } from "solid-js";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "teal" | "violet" | "accent";

/** Filled soft pills: tinted background, saturated text (AA on white and on dark cards). */
const tones: Record<BadgeTone, string> = {
  neutral: "bg-slate-500/12 text-slate-700 dark:text-slate-300",
  info: "bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
  success: "bg-emerald-500/14 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  warning: "bg-amber-500/16 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  danger: "bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  teal: "bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300",
  violet: "bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
  accent: "bg-lime-500/16 text-lime-800 dark:bg-lime-400/15 dark:text-lime-300",
};

export function Badge(props: ParentProps<{ tone?: BadgeTone; class?: string; dot?: boolean }>) {
  return (
    <span
      class={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap ${tones[props.tone ?? "neutral"]} ${props.class ?? ""}`}
    >
      {props.dot && <span class="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {props.children}
    </span>
  );
}
