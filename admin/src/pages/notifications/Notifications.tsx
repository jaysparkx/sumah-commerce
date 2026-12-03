import { useNavigate } from "@solidjs/router";
import { createSignal, For, onMount, Show } from "solid-js";
import type { AppNotification } from "~/api/types";
import { createAction } from "~/lib/action";
import { markNotificationsRead, notifications, notificationsError, refreshNotifications } from "~/lib/notifications";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { Chips } from "~/components/ui/Chips";
import { EmptyState, ErrorState } from "~/components/ui/EmptyState";
import { SkeletonRows } from "~/components/ui/Skeleton";
import { IconBell, IconInventory, IconOrders } from "~/components/ui/icons";

const kindIcon = { new_order: IconOrders, low_stock: IconInventory, order_status: IconBell };

export default function Notifications() {
  const navigate = useNavigate();
  const [filter, setFilter] = createSignal("");
  onMount(() => void refreshNotifications());

  const mark = createAction((ids: string[] | null) => markNotificationsRead(ids ? { ids } : { all: true }));
  const items = () => (notifications()?.items ?? []).filter((n) => filter() !== "unread" || !n.readAt);
  const open = (n: AppNotification) => {
    if (!n.readAt) void mark.run([n.id]);
    if (n.orderId) navigate(`/orders?id=${n.orderId}`);
  };

  return (
    <>
      <PageHeader
        title={t("notifications.title")}
        actions={
          <Show when={(notifications()?.unread ?? 0) > 0}>
            <Button loading={mark.pending()} onClick={() => void mark.run(null)}>
              {t("top.markAllRead")}
            </Button>
          </Show>
        }
      />
      <div class="mb-4">
        <Chips
          aria-label={t("notifications.title")}
          value={filter()}
          onChange={setFilter}
          options={[
            { value: "", label: t("common.all") },
            { value: "unread", label: t("notifications.unreadOnly") },
          ]}
        />
      </div>
      <Card padded={false}>
        <Show when={!notificationsError() || notifications()} fallback={<ErrorState message={notificationsError()?.message} onRetry={() => void refreshNotifications()} />}>
          <Show when={notifications()} fallback={<SkeletonRows />}>
            <ul class="divide-y divide-border">
              <For each={items()} fallback={<EmptyState title={t("notifications.empty")} />}>
                {(n) => {
                  const Icon = kindIcon[n.kind];
                  return (
                    <li class={`flex items-start gap-3 px-4 py-3.5 ${n.readAt ? "" : "bg-link/5"}`}>
                      <div class="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">
                        <Icon class="size-4" />
                      </div>
                      <button type="button" class="min-w-0 flex-1 text-start" onClick={() => open(n)}>
                        <p class="text-sm font-medium">{n.title}</p>
                        <p class="text-sm text-muted">{n.body}</p>
                        <p class="mt-1 text-xs text-muted">{formatDateTime(n.createdAt)}</p>
                      </button>
                      <Show when={!n.readAt}>
                        <Button size="sm" variant="ghost" onClick={() => void mark.run([n.id])}>
                          {t("notifications.markRead")}
                        </Button>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
          </Show>
        </Show>
      </Card>
    </>
  );
}
