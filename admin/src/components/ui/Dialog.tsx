import { Dialog } from "@kobalte/core/dialog";
import { Show, type JSX, type ParentProps } from "solid-js";
import { t } from "~/i18n";
import { Button } from "./Button";
import { IconX } from "./icons";

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  footer?: JSX.Element;
  size?: "sm" | "md" | "lg" | "xl";
}

const widths = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-2xl", xl: "max-w-6xl" };

/** Centered modal on desktop; bottom sheet on mobile. */
export function Modal(props: ParentProps<ModalProps>) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay class="anim-overlay fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[2px]" />
        <div class="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4">
          <Dialog.Content
            class={`anim-pop flex max-h-[92dvh] w-full flex-col bg-surface shadow-pop outline-none max-md:rounded-t-[24px] md:rounded-[24px] ${widths[props.size ?? "md"]}`}
          >
            <header class="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
              <div class="min-w-0">
                <Dialog.Title class="text-xl font-bold text-text">{props.title}</Dialog.Title>
                <Show when={props.description}>
                  <Dialog.Description class="mt-1 text-sm text-muted">{props.description}</Dialog.Description>
                </Show>
              </div>
              <Dialog.CloseButton
                class="-me-1 grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted hover:bg-surface-3"
                aria-label={t("common.close")}
              >
                <IconX class="size-5" />
              </Dialog.CloseButton>
            </header>
            <div class="flex-1 overflow-y-auto px-6 py-3">{props.children}</div>
            <Show when={props.footer}>
              <footer class="pb-safe flex flex-wrap items-center justify-end gap-2 px-6 pt-2 pb-6">{props.footer}</footer>
            </Show>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  pending?: boolean;
  onConfirm: () => void;
}

/** Confirmation for destructive or state-changing actions. Extra fields go in children. */
export function ConfirmDialog(props: ParentProps<ConfirmProps>) {
  return (
    <Modal
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title}
      description={props.description}
      size="sm"
      footer={
        <>
          <Button onClick={() => props.onOpenChange(false)} disabled={props.pending}>
            {t("common.cancel")}
          </Button>
          <Button variant={props.tone === "primary" ? "primary" : "danger"} loading={props.pending} onClick={() => props.onConfirm()}>
            {props.confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      {props.children}
    </Modal>
  );
}
