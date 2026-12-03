import { A } from "@solidjs/router";
import { me } from "~/lib/session";
import { t } from "~/i18n";
import { buttonClass } from "~/components/ui/Button";
import { IconExternal, IconSearch } from "~/components/ui/icons";
import { openPalette } from "./CommandPalette";
import { ShieldIcon } from "./Logo";
import { NotificationsMenu } from "./NotificationsMenu";
import { UserMenu } from "./UserMenu";

export function TopBar() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <header class="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur md:px-8">
      <A href="/" class="md:hidden" aria-label={t("nav.dashboard")}>
        <ShieldIcon class="size-8 rounded-lg" />
      </A>
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-base font-bold">{me()?.store.name}</span>
        <a
          href={me()?.store.storefrontUrl ?? "/"}
          target="_blank"
          rel="noopener"
          class="hidden items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-link hover:bg-surface-2 sm:inline-flex"
        >
          {t("top.viewStore")}
          <IconExternal class="size-3.5" aria-hidden="true" />
        </a>
      </div>
      <div class="flex-1" />
      <button
        type="button"
        onClick={openPalette}
        class="hidden h-9 w-72 items-center gap-2 rounded-control border border-border bg-surface-2 px-3 text-sm text-muted hover:border-border-strong lg:flex"
      >
        <IconSearch class="size-4" aria-hidden="true" />
        <span class="flex-1 text-start">{t("top.search")}</span>
        <kbd class="rounded border border-border bg-surface px-1.5 font-sans text-[11px]" dir="ltr">
          {isMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      <button type="button" class={buttonClass("ghost", "icon", "lg:hidden")} onClick={openPalette} aria-label={t("top.search")}>
        <IconSearch class="size-5" />
      </button>
      <NotificationsMenu />
      <UserMenu />
    </header>
  );
}
