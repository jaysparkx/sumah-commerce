import { createMemo, createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import type { StudioTemplate } from "~/api/types";
import { createLoader } from "~/lib/query";
import { Button } from "~/components/ui/Button";
import { Chips } from "~/components/ui/Chips";
import { Modal } from "~/components/ui/Dialog";
import { ErrorState } from "~/components/ui/EmptyState";
import { Skeleton } from "~/components/ui/Skeleton";
import { IconCheck } from "~/components/ui/icons";
import { fontFamily, useStoreFonts } from "./controls";
import { DeviceSwitch, PreviewFrame, type Device } from "./PreviewFrame";
import { st, type SKey } from "./strings";

const CATEGORIES = ["general", "fashion", "electronics", "beauty", "food", "home", "kids", "sports", "more"];

/** Small drawing of a template (header, hero, product tiles) in its own colors and font. */
function Thumb(props: { template: StudioTemplate }) {
  const th = () => props.template.theme;
  const c = () => th().colors;
  const dark = () => {
    const hex = c().background.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return 0.299 * r + 0.587 * g + 0.114 * b < 90;
  };
  const card = () => c().card ?? (dark() ? "rgba(255,255,255,.07)" : "#FFFFFF");
  const r = () => ({ none: "0px", sm: "3px", md: "6px", lg: "9px", xl: "12px" })[th().radius];
  const cover = () => props.template.sections[0]?.variant === "cover" || props.template.sections[0]?.type === "slideshow";
  return (
    <div class="aspect-[4/3] w-full overflow-hidden p-2" style={{ background: c().background, color: c().foreground, "font-family": fontFamily(th().headingFont) }} aria-hidden="true">
      <div class="mb-1.5 flex items-center gap-1 px-1.5 py-1" style={{ background: card(), "border-radius": th().header === "pill" ? "99px" : "2px", "justify-content": th().header === "centered" ? "center" : "space-between" }}>
        <span class="size-2 rounded-sm" style={{ background: c().primary }} />
        <span class="h-1 w-8 rounded opacity-30" style={{ background: c().foreground }} />
      </div>
      <div
        class="mb-1.5 flex h-[42%] flex-col justify-center gap-1 px-2.5"
        style={{
          background: cover() ? `linear-gradient(130deg, ${c().primary}, ${c().accent})` : card(),
          color: cover() ? "#fff" : c().foreground,
          "border-radius": r(),
          "align-items": props.template.sections[0]?.variant === "centered" ? "center" : "flex-start",
        }}
      >
        <span class="text-[11px] leading-none font-bold">{props.template.name}</span>
        <span class="h-1 w-14 rounded opacity-40" style={{ background: "currentColor" }} />
        <span class="mt-0.5 h-2.5 w-9" style={{ background: cover() ? "#fff" : c().primary, "border-radius": th().buttons === "pill" ? "99px" : th().buttons === "rounded" ? "3px" : "0" }} />
      </div>
      <div class="grid grid-cols-4 gap-1">
        <For each={[0, 1, 2, 3]}>
          {(i) => (
            <span
              class="block"
              style={{
                background: i === 1 ? c().accent : card(),
                opacity: i === 1 ? 0.75 : 1,
                "aspect-ratio": th().productRatio === "portrait" ? "3/4" : th().productRatio === "landscape" ? "4/3" : "1",
                "border-radius": r(),
                border: th().cards === "border" ? `1px solid ${c().foreground}22` : "none",
              }}
            />
          )}
        </For>
      </div>
    </div>
  );
}

export function TemplateGallery(props: { open: boolean; onOpenChange: (o: boolean) => void; currentPreset?: string; onApply: (t: StudioTemplate) => void }) {
  useStoreFonts();
  const templates = createLoader(() => api.studio.templates().then((r) => r.templates));
  const [category, setCategory] = createSignal("all");
  const [selected, setSelected] = createSignal<string | null>(null);
  const [device, setDevice] = createSignal<Device>("desktop");
  const list = createMemo(() => (templates.data() ?? []).filter((t) => category() === "all" || t.category === category()));
  const chosen = createMemo(() => (templates.data() ?? []).find((t) => t.id === (selected() ?? list()[0]?.id)) ?? null);

  return (
    <Modal open={props.open} onOpenChange={props.onOpenChange} title={st("templatesTitle")} description={st("templatesHint")} size="xl">
      <Show when={!templates.error()} fallback={<ErrorState message={templates.error()?.message} onRetry={templates.refetch} />}>
        <div class="mb-3">
          <Chips
            aria-label={st("templates")}
            value={category()}
            onChange={(v) => {
              setCategory(v);
              setSelected(null);
            }}
            options={[
              { value: "all", label: `${st("catAll")} · ${templates.data()?.length ?? ""}` },
              ...CATEGORIES.filter((c) => templates.data()?.some((t) => t.category === c)).map((c) => ({ value: c, label: st(`cat.${c}` as SKey) })),
            ]}
          />
        </div>
        <div class="grid gap-4 pb-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div class="grid max-h-[64vh] auto-rows-max grid-cols-2 content-start gap-3 overflow-y-auto pe-1 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            <Show when={templates.data()} fallback={<For each={[1, 2, 3, 4, 5, 6]}>{() => <Skeleton class="aspect-[4/3] rounded-xl" />}</For>}>
              <For each={list()}>
                {(tpl) => (
                  <button
                    type="button"
                    aria-pressed={chosen()?.id === tpl.id}
                    onClick={() => setSelected(tpl.id)}
                    class="group overflow-hidden rounded-xl border border-border bg-surface text-start transition-all hover:-translate-y-0.5 hover:shadow-card aria-pressed:border-focus aria-pressed:ring-2 aria-pressed:ring-focus"
                  >
                    <Thumb template={tpl} />
                    <div class="flex items-center gap-2 px-2.5 py-2">
                      <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-bold">{tpl.name}</span>
                        <span class="block truncate text-[11px] text-muted">{st(`cat.${tpl.category}` as SKey)}</span>
                      </span>
                      <Show when={props.currentPreset === tpl.id}>
                        <span class="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold text-success">{st("current")}</span>
                      </Show>
                    </div>
                  </button>
                )}
              </For>
            </Show>
          </div>
          <div class="flex min-h-[64vh] flex-col overflow-hidden rounded-2xl border border-border max-lg:hidden">
            <Show when={chosen()}>
              {(tpl) => (
                <>
                  <div class="flex items-center gap-3 border-b border-border bg-surface px-4 py-3">
                    <div class="min-w-0 flex-1">
                      <p class="font-bold">{tpl().name}</p>
                      <p class="truncate text-xs text-muted">{tpl().description}</p>
                    </div>
                    <DeviceSwitch value={device()} onChange={setDevice} />
                  </div>
                  <PreviewFrame src={`/?preview=template:${tpl().id}`} device={device()} class="!p-2" />
                </>
              )}
            </Show>
          </div>
        </div>
      </Show>
      <Show when={chosen()}>
        {(tpl) => (
          <div class="sticky bottom-0 -mx-6 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-6 py-3">
            <p class="text-sm">
              <span class="font-bold">{tpl().name}</span> <span class="text-muted">— {tpl().description}</span>
            </p>
            <Button
              variant="primary"
              onClick={() => {
                props.onApply(tpl());
                props.onOpenChange(false);
              }}
            >
              <IconCheck class="size-4" aria-hidden="true" />
              {st("useTemplate")}
            </Button>
          </div>
        )}
      </Show>
    </Modal>
  );
}
