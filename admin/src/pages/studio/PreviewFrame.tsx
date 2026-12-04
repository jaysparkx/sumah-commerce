import { createEffect, createSignal, For, onCleanup, type JSX } from "solid-js";
import { IconMonitor, IconPhone, IconRefresh, IconTablet } from "~/components/ui/icons";
import { st, type SKey } from "./strings";

export type Device = "desktop" | "tablet" | "mobile";
const WIDTHS: Record<Device, string> = { desktop: "100%", tablet: "820px", mobile: "390px" };
const DEVICES: { value: Device; label: SKey; icon: typeof IconMonitor }[] = [
  { value: "desktop", label: "desktop", icon: IconMonitor },
  { value: "tablet", label: "tablet", icon: IconTablet },
  { value: "mobile", label: "mobile", icon: IconPhone },
];

export function DeviceSwitch(props: { value: Device; onChange: (d: Device) => void; onReload?: () => void }) {
  return (
    <div class="flex items-center gap-0.5 rounded-full bg-surface-2 p-1" role="group" aria-label={st("preview")}>
      <For each={DEVICES}>
        {(d) => (
          <button
            type="button"
            aria-pressed={props.value === d.value}
            aria-label={st(d.label)}
            title={st(d.label)}
            class="grid size-8 place-items-center rounded-full text-muted transition-colors hover:text-text aria-pressed:bg-surface aria-pressed:text-text aria-pressed:shadow-card"
            onClick={() => props.onChange(d.value)}
          >
            <d.icon class="size-4" />
          </button>
        )}
      </For>
      {props.onReload && (
        <button type="button" aria-label={st("reload")} title={st("reload")} class="grid size-8 place-items-center rounded-full text-muted hover:text-text" onClick={props.onReload}>
          <IconRefresh class="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Storefront preview iframe (`/?preview=…`). Talks to the storefront script over
 * postMessage: the page reports clicked sections, we highlight the selected one.
 */
export function PreviewFrame(props: {
  src: string;
  device: Device;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  class?: string;
  overlay?: JSX.Element;
}) {
  let frame: HTMLIFrameElement | undefined;
  const [ready, setReady] = createSignal(false);
  let lastScrolled: string | null | undefined;

  const post = (msg: Record<string, unknown>) => frame?.contentWindow?.postMessage({ source: "sumah-studio", ...msg }, location.origin);

  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== frame?.contentWindow) return;
    const data = e.data as { source?: string; type?: string; id?: string };
    if (data?.source !== "sumah-preview") return;
    if (data.type === "ready") {
      setReady(true);
      post({ type: "focus", id: props.selectedId ?? "", scroll: false });
    }
    if (data.type === "select" && data.id) {
      lastScrolled = data.id;
      props.onSelect?.(data.id);
    }
  };
  window.addEventListener("message", onMessage);
  onCleanup(() => window.removeEventListener("message", onMessage));

  // A new document announces itself with "ready" again.
  createEffect(() => {
    void props.src;
    setReady(false);
  });

  createEffect(() => {
    const id = props.selectedId ?? "";
    if (!ready()) return;
    // Selections made in the list scroll the preview; clicks inside the preview don't.
    post({ type: "focus", id, scroll: id !== lastScrolled });
    lastScrolled = id;
  });

  return (
    <div class={`relative flex flex-1 justify-center overflow-auto bg-surface-2 p-3 ${props.class ?? ""}`}>
      <iframe
        ref={frame}
        title={st("preview")}
        src={props.src}
        class="h-full min-h-[60vh] rounded-xl border border-border bg-white shadow-card transition-[width] duration-300"
        style={{ width: WIDTHS[props.device], "max-width": "100%" }}
      />
      {props.overlay}
    </div>
  );
}
