import { createSignal } from "solid-js";
import { api } from "~/api/client";
import type { MarkReadInput, NotificationsResponse } from "~/api/types";
import { toApiError } from "./query";
import type { ApiError } from "~/api/client";

const POLL_MS = 60_000;

const [notifications, setNotifications] = createSignal<NotificationsResponse>();
const [notificationsError, setNotificationsError] = createSignal<ApiError>();
export { notifications, notificationsError };

export async function refreshNotifications(): Promise<void> {
  try {
    setNotifications(await api.notifications.list());
    setNotificationsError(undefined);
  } catch (e) {
    setNotificationsError(toApiError(e));
  }
}

/** Starts background polling; returns the stop function. */
export function pollNotifications(): () => void {
  void refreshNotifications();
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") void refreshNotifications();
  }, POLL_MS);
  return () => clearInterval(timer);
}

/** Marks notifications read; throws ApiError so callers can surface error.message. */
export async function markNotificationsRead(input: MarkReadInput): Promise<void> {
  await api.notifications.markRead(input);
  await refreshNotifications();
}
