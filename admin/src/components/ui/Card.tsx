import { Show, type JSX, type ParentProps } from "solid-js";

export function Card(props: ParentProps<{ class?: string; padded?: boolean }>) {
  return (
    <section
      class={`min-w-0 rounded-card border border-border bg-surface shadow-card ${props.padded === false ? "" : "p-4 md:p-5"} ${props.class ?? ""}`}
    >
      {props.children}
    </section>
  );
}

export function CardHeader(props: { title: string; description?: string; action?: JSX.Element; class?: string }) {
  return (
    <div class={`mb-4 flex items-start justify-between gap-3 ${props.class ?? ""}`}>
      <div class="min-w-0">
        <h2 class="text-base font-bold text-text">{props.title}</h2>
        <Show when={props.description}>
          <p class="mt-0.5 text-sm text-muted">{props.description}</p>
        </Show>
      </div>
      {props.action}
    </div>
  );
}

export function PageHeader(props: { title: string; description?: string; actions?: JSX.Element; back?: JSX.Element }) {
  return (
    <header class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">
        {props.back}
        <div class="min-w-0">
          <h1 class="truncate text-xl font-bold text-text md:text-2xl">{props.title}</h1>
          <Show when={props.description}>
            <p class="mt-0.5 text-sm text-muted">{props.description}</p>
          </Show>
        </div>
      </div>
      <Show when={props.actions}>
        <div class="flex flex-wrap items-center gap-2">{props.actions}</div>
      </Show>
    </header>
  );
}
