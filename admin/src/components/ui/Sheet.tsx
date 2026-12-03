import { Dialog } from "@kobalte/core/dialog";
import { Show, type JSX, type ParentProps } from "solid-js";
import { t } from "~/i18n";
import { IconX } from "./icons";

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  footer?: JSX.Element;
  headerExtra?: JSX.Element;
  size?: "md" | "lg";
}

/**
 * Side drawer on desktop (slides from the inline end), bottom sheet on mobile.
 * The close button sits at the top inline-end corner (top-left in RTL).
 */
export function Sheet(props: ParentProps<SheetProps>) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay class="anim-overlay fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[1px]" />
        <Dialog.Content
          class={`anim-sheet fixed z-50 flex flex-col bg-surface shadow-pop outline-none
            max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[92dvh] max-md:rounded-t-[20px]
            md:inset-y-0 md:end-0 md:w-full ${props.size === "lg" ? "md:max-w-2xl" : "md:max-w-lg"} md:border-s md:border-border`}
        >
          <div class="mx-auto mt-2 h-1.5 w-10 rounded-full bg-border md:hidden" aria-hidden="true" />
          <header class="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div class="min-w-0">
              <Dialog.Title class="truncate text-lg font-bold text-text">{props.title}</Dialog.Title>
              <Show when={props.description}>
                <Dialog.Description class="mt-0.5 text-sm text-muted">{props.description}</Dialog.Description>
              </Show>
            </div>
            <div class="flex items-center gap-1">
              {props.headerExtra}
              <Dialog.CloseButton
                class="grid size-9 place-items-center rounded-control text-muted hover:bg-surface-2 hover:text-text"
                aria-label={t("common.close")}
              >
                <IconX class="size-5" />
              </Dialog.CloseButton>
            </div>
          </header>
          <div class="flex-1 overflow-y-auto px-5 py-4">{props.children}</div>
          <Show when={props.footer}>
            <footer class="pb-safe flex items-center justify-end gap-2 border-t border-border bg-surface px-5 py-3">
              {props.footer}
            </footer>
          </Show>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
