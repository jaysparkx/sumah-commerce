import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { api } from "~/api/client";
import { me } from "~/lib/session";
import { theme, toggleTheme } from "~/lib/theme";
import { notify } from "~/components/ui/Toast";
import { toApiError } from "~/lib/query";
import { t, toggleLocale } from "~/i18n";
import { IconLanguages, IconLogout, IconMoon, IconSun } from "~/components/ui/icons";

const itemClass =
  "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-text outline-none data-[highlighted]:bg-surface-2";

async function logout() {
  try {
    await api.auth.logout();
    window.location.assign(`${import.meta.env.BASE_URL}login`);
  } catch (e) {
    notify.error(toApiError(e).message);
  }
}

export function UserMenu() {
  const initials = () => (me()?.user.name ?? "?").trim().slice(0, 1);
  return (
    <DropdownMenu gutter={8} placement="bottom-end">
      <DropdownMenu.Trigger
        class="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-primary-fg hover:bg-primary-hover"
        aria-label={t("top.userMenu")}
      >
        {initials()}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content class="anim-pop z-50 w-60 rounded-xl border border-border bg-surface p-1 shadow-pop outline-none">
          <div class="px-3 py-2.5">
            <p class="truncate text-sm font-bold">{me()?.user.name}</p>
            <p class="truncate text-xs text-muted">
              @{me()?.user.username} · {me() ? t(`role.${me()!.role}`) : ""}
            </p>
          </div>
          <DropdownMenu.Separator class="my-1 border-border" />
          <DropdownMenu.Item class={itemClass} onSelect={toggleLocale}>
            <IconLanguages class="size-4 text-muted" />
            {t("top.language")}
          </DropdownMenu.Item>
          <DropdownMenu.Item class={itemClass} onSelect={toggleTheme}>
            {theme() === "dark" ? <IconSun class="size-4 text-muted" /> : <IconMoon class="size-4 text-muted" />}
            {theme() === "dark" ? t("top.themeLight") : t("top.themeDark")}
          </DropdownMenu.Item>
          <DropdownMenu.Separator class="my-1 border-border" />
          <DropdownMenu.Item class={`${itemClass} text-danger`} onSelect={() => void logout()}>
            <IconLogout class="size-4" />
            {t("top.logout")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  );
}
