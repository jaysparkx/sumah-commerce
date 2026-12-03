import { For, Show } from "solid-js";
import { api } from "~/api/client";
import { createQuery } from "~/lib/query";
import { t } from "~/i18n";
import { Modal } from "./Dialog";
import { EmptyState, ErrorState } from "./EmptyState";
import { Skeleton } from "./Skeleton";

/** Picker over previously uploaded media (GET /admin/media). */
export function MediaLibrary(props: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (url: string) => void }) {
  const media = createQuery(() => props.open, () => api.media.list());
  return (
    <Modal open={props.open} onOpenChange={props.onOpenChange} title={t("images.library")} size="lg">
      <Show when={!media.error()} fallback={<ErrorState message={media.error()?.message} onRetry={media.refetch} />}>
        <Show
          when={media.data()}
          fallback={
            <div class="grid grid-cols-3 gap-3 sm:grid-cols-4">
              <For each={Array.from({ length: 8 })}>{() => <Skeleton class="aspect-square w-full" />}</For>
            </div>
          }
        >
          {(items) => (
            <Show when={items().length > 0} fallback={<EmptyState title={t("images.empty")} />}>
              <ul class="grid grid-cols-3 gap-3 sm:grid-cols-4">
                <For each={items()}>
                  {(item) => (
                    <li>
                      <button
                        type="button"
                        class="block aspect-square w-full overflow-hidden rounded-xl border border-border hover:ring-2 hover:ring-focus"
                        onClick={() => {
                          props.onPick(item.url);
                          props.onOpenChange(false);
                        }}
                        aria-label={t("images.choose")}
                      >
                        <img src={item.url} alt="" loading="lazy" class="size-full object-cover" />
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          )}
        </Show>
      </Show>
    </Modal>
  );
}
