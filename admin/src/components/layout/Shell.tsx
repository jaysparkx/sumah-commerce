import type { RouteSectionProps } from "@solidjs/router";
import { createEffect, createSignal, Match, onCleanup, onMount, Switch } from "solid-js";
import { api } from "~/api/client";
import { setMe, me } from "~/lib/session";
import { pollNotifications } from "~/lib/notifications";
import { toApiError } from "~/lib/query";
import { t } from "~/i18n";
import { ErrorState } from "~/components/ui/EmptyState";
import { BottomBar } from "./BottomBar";
import { CommandPalette } from "./CommandPalette";
import { ShieldIcon } from "./Logo";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

/** Authenticated app frame. Loads `me` first; a 401 is redirected to /admin/login by the client. */
export default function Shell(props: RouteSectionProps) {
  const [error, setError] = createSignal<string>();

  const load = async () => {
    setError(undefined);
    try {
      setMe(await api.auth.me());
    } catch (e) {
      const err = toApiError(e);
      if (err.status !== 401) setError(err.message);
    }
  };

  onMount(() => void load());

  createEffect(() => {
    if (me()) onCleanup(pollNotifications());
  });

  return (
    <Switch>
      <Match when={me()}>
        <div class="flex min-h-dvh">
          <Sidebar />
          <div class="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <main id="main" class="flex-1 px-4 pt-5 pb-28 md:px-8 md:pt-7 md:pb-10">
              <div class="mx-auto w-full max-w-[1400px]">{props.children}</div>
            </main>
          </div>
        </div>
        <BottomBar />
        <CommandPalette />
      </Match>
      <Match when={error()}>
        <div class="grid min-h-dvh place-items-center">
          <ErrorState message={error()} onRetry={() => void load()} />
        </div>
      </Match>
      <Match when={true}>
        <div class="grid min-h-dvh place-items-center" role="status" aria-label={t("app.loading")}>
          <ShieldIcon class="size-14 animate-pulse rounded-2xl" />
        </div>
      </Match>
    </Switch>
  );
}
