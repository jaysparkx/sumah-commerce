import { Toast, toaster } from "@kobalte/core/toast";
import { Portal } from "solid-js/web";
import { t } from "~/i18n";
import { IconAlert, IconSuccess, IconX } from "./icons";

type Tone = "success" | "error";

function show(tone: Tone, message: string) {
  toaster.show((props) => (
    <Toast
      toastId={props.toastId}
      duration={tone === "error" ? 7000 : 4000}
      class="anim-pop pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-pop"
    >
      {tone === "success" ? (
        <IconSuccess class="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <IconAlert class="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
      )}
      <Toast.Description class="flex-1 text-sm leading-relaxed text-text">{message}</Toast.Description>
      <Toast.CloseButton class="-m-1 grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2" aria-label={t("common.close")}>
        <IconX class="size-4" />
      </Toast.CloseButton>
    </Toast>
  ));
}

export const notify = {
  success: (message: string) => show("success", message),
  error: (message: string) => show("error", message),
};

/** Mount once at the app root. */
export function ToastRegion() {
  return (
    <Portal>
      <Toast.Region swipeDirection="down" limit={4}>
        <Toast.List class="pointer-events-none fixed inset-x-3 bottom-20 z-[100] flex flex-col gap-2 outline-none md:inset-x-auto md:bottom-5 md:end-5 md:w-96" />
      </Toast.Region>
    </Portal>
  );
}
