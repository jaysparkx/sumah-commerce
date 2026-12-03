import { Show, type JSX } from "solid-js";
import { t } from "~/i18n";
import { Button } from "./Button";
import { IconAlert, IconInbox } from "./icons";

export function EmptyState(props: { title: string; description?: string; action?: JSX.Element; icon?: JSX.Element }) {
  return (
    <div class="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div class="mb-4 grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted">
        {props.icon ?? <IconInbox class="size-7" aria-hidden="true" />}
      </div>
      <h3 class="text-base font-bold text-text">{props.title}</h3>
      <Show when={props.description}>
        <p class="mt-1 max-w-sm text-sm text-muted">{props.description}</p>
      </Show>
      <Show when={props.action}>
        <div class="mt-5">{props.action}</div>
      </Show>
    </div>
  );
}

export function ErrorState(props: { message?: string; onRetry?: () => void }) {
  return (
    <div class="flex flex-col items-center justify-center px-6 py-14 text-center" role="alert">
      <div class="mb-4 grid size-14 place-items-center rounded-2xl bg-red-50 text-danger dark:bg-red-500/10">
        <IconAlert class="size-7" aria-hidden="true" />
      </div>
      <h3 class="text-base font-bold text-text">{t("common.errorTitle")}</h3>
      <p class="mt-1 max-w-sm text-sm text-muted">{props.message ?? t("common.errorBody")}</p>
      <Show when={props.onRetry}>
        <Button class="mt-5" onClick={() => props.onRetry?.()}>
          {t("common.retry")}
        </Button>
      </Show>
    </div>
  );
}
