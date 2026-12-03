import type { ParentProps } from "solid-js";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "teal" | "violet" | "accent";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-500/25",
  info: "bg-sky-50 text-[#0262ad] ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/25",
  success: "bg-emerald-50 text-[#066b39] ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25",
  warning: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25",
  danger: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-500/25",
  teal: "bg-teal-50 text-[#036f71] ring-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-500/25",
  violet: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/25",
  accent: "bg-lime-50 text-lime-800 ring-lime-200 dark:bg-lime-500/15 dark:text-lime-300 dark:ring-lime-500/25",
};

export function Badge(props: ParentProps<{ tone?: BadgeTone; class?: string; dot?: boolean }>) {
  return (
    <span
      class={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${tones[props.tone ?? "neutral"]} ${props.class ?? ""}`}
    >
      {props.dot && <span class="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {props.children}
    </span>
  );
}
