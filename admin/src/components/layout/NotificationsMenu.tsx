import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { A, useNavigate } from "@solidjs/router";
import { For, Show } from "solid-js";
import type { AppNotification } from "~/api/types";
import { markNotificationsRead, notifications } from "~/lib/notifications";
import { notify } from "~/components/ui/Toast";
import { toApiError } from "~/lib/query";
import { formatRelative } from "~/lib/format";
import { t } from "~/i18n";
import { IconBell } from "~/components/ui/icons";
import { buttonClass } from "~/components/ui/Button";

async function markRead(ids: string[] | null) {
  try {
    await markNotificationsRead(ids ? { ids } : { all: true });
  } catch (e) {
    notify.error(toApiError(e).message);
  }
}

export function NotificationsMenu() {
  const navigate = useNavigate();
  const unread = () => notifications()?.unread ?? 0;
  const open = (n: AppNotification) => {
    if (!n.readAt) void markRead([n.id]);
    navigate(n.orderId ? `/orders?id=${encodeURIComponent(n.orderId)}` : "/notifications");
  };
  return (
    <DropdownMenu gutter={8} placement="bottom-end">
      <DropdownMenu.Trigger class={buttonClass("ghost", "icon", "relative")} aria-label={`${t("nav.notifications")} (${unread()})`}>
        <IconBell class="size-5" />
        <Show when={unread() > 0}>
          <span class="absolute end-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums dark:text-bg">
            {unread() > 99 ? "99+" : unread()}
          </span>
        </Show>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content class="anim-pop z-50 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-border bg-surface shadow-pop outline-none">
          <div class="flex items-center justify-between border-b border-border px-4 py-3">
            <span class="text-sm font-bold">{t("notifications.title")}</span>
            <Show when={unread() > 0}>
              <button type="button" class="text-xs font-medium text-link hover:underline" onClick={() => void markRead(null)}>
                {t("top.markAllRead")}
              </button>
            </Show>
          </div>
          <div class="max-h-96 overflow-y-auto p-1">
            <For each={notifications()?.items.slice(0, 8)} fallback={<p class="px-3 py-8 text-center text-sm text-muted">{t("top.noNotifications")}</p>}>
              {(n) => (
                <DropdownMenu.Item
                  onSelect={() => open(n)}
                  class="flex cursor-pointer gap-3 rounded-lg px-3 py-2.5 outline-none data-[highlighted]:bg-surface-2"
                >
                  <span class={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-link"}`} aria-hidden="true" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium text-text">{n.title}</span>
                    <span class="line-clamp-2 text-xs text-muted">{n.body}</span>
                    <span class="mt-0.5 block text-[11px] text-muted/80">{formatRelative(n.createdAt)}</span>
                  </span>
                </DropdownMenu.Item>
              )}
            </For>
          </div>
          <A href="/notifications" class="block border-t border-border px-4 py-2.5 text-center text-sm font-medium text-link hover:bg-surface-2">
            {t("common.viewAll")}
          </A>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  );
}
