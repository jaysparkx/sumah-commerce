import { A } from "@solidjs/router";
import { me } from "~/lib/session";
import { t } from "~/i18n";
import { IconSearch } from "~/components/ui/icons";
import { openPalette } from "./CommandPalette";
import { ShieldIcon } from "./Logo";
import { NotificationsMenu } from "./NotificationsMenu";
import { UserMenu } from "./UserMenu";

export const roundButton =
  "relative grid size-11 shrink-0 place-items-center rounded-full bg-surface text-text shadow-card transition-colors hover:bg-surface-2";

export function TopBar() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <header class="sticky top-0 z-30 flex h-[72px] items-center gap-3 bg-bg/85 px-4 backdrop-blur-md md:h-20 md:px-8">
      <A href="/" class="md:hidden" aria-label={t("nav.dashboard")}>
        <ShieldIcon class="size-9 rounded-xl" />
      </A>
      <span class="truncate text-base font-bold md:hidden">{me()?.store.name}</span>
      <button
        type="button"
        onClick={openPalette}
        class="hidden h-12 w-full max-w-md items-center gap-3 rounded-full bg-surface ps-5 pe-1.5 text-sm text-muted shadow-card transition-colors hover:text-text md:flex"
      >
        <IconSearch class="size-5" aria-hidden="true" />
        <span class="flex-1 text-start">{t("top.searchHint")}</span>
        <kbd class="flex h-9 items-center gap-1 rounded-full bg-ink px-4 font-sans text-[13px] font-medium" dir="ltr">
          {isMac ? "⌘ K" : "Ctrl K"}
        </kbd>
      </button>
      <div class="flex-1" />
      <button type="button" class={`${roundButton} md:hidden`} onClick={openPalette} aria-label={t("top.search")}>
        <IconSearch class="size-5" />
      </button>
      <NotificationsMenu />
      <UserMenu />
    </header>
  );
}
