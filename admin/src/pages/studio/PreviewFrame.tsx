import { createSignal, For } from "solid-js";
import { t, type DictKey } from "~/i18n";
import { IconMonitor, IconPhone, IconRefresh, IconTablet } from "~/components/ui/icons";
import { Button } from "~/components/ui/Button";

type Device = "desktop" | "tablet" | "mobile";
const WIDTHS: Record<Device, string> = { desktop: "100%", tablet: "768px", mobile: "390px" };
const DEVICES: { value: Device; label: DictKey; icon: typeof IconMonitor }[] = [
  { value: "desktop", label: "studio.desktop", icon: IconMonitor },
  { value: "tablet", label: "studio.tablet", icon: IconTablet },
  { value: "mobile", label: "studio.mobile", icon: IconPhone },
];

/** Storefront draft preview (`/?preview=draft`), reloaded whenever `nonce` changes. */
export function PreviewFrame(props: { nonce: number }) {
  const [device, setDevice] = createSignal<Device>("desktop");
  const [manual, setManual] = createSignal(0);
  const src = () => `/?preview=draft&v=${props.nonce}.${manual()}`;

  return (
    <div class="flex h-full min-h-[70vh] flex-col overflow-hidden rounded-card border border-border bg-surface-2">
      <div class="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
        <span class="text-sm font-bold">{t("studio.preview")}</span>
        <div class="flex items-center gap-1" role="group" aria-label={t("studio.preview")}>
          <For each={DEVICES}>
            {(d) => (
              <button
                type="button"
                aria-pressed={device() === d.value}
                aria-label={t(d.label)}
                title={t(d.label)}
                class="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 aria-pressed:bg-surface-2 aria-pressed:text-text"
                onClick={() => setDevice(d.value)}
              >
                <d.icon class="size-4" />
              </button>
            )}
          </For>
          <Button size="icon-sm" variant="ghost" aria-label={t("common.retry")} onClick={() => setManual((n) => n + 1)}>
            <IconRefresh class="size-4" />
          </Button>
        </div>
      </div>
      <div class="flex flex-1 justify-center overflow-auto p-3">
        <iframe
          title={t("studio.preview")}
          src={src()}
          class="h-full min-h-[64vh] rounded-xl border border-border bg-white shadow-card transition-[width]"
          style={{ width: WIDTHS[device()], "max-width": "100%" }}
        />
      </div>
    </div>
  );
}
