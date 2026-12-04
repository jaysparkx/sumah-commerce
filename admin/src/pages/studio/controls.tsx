import { createSignal, createUniqueId, For, Show, type JSX, type ParentProps } from "solid-js";
import type { FontId } from "~/api/types";
import { contrastRatio, isHexColor } from "~/lib/contrast";
import { controlClass } from "~/components/ui/Input";
import { IconChevronDown } from "~/components/ui/icons";
import { st } from "./strings";

export interface Option<T extends string | number> {
  value: T;
  label: string;
  preview?: JSX.Element;
}

/** Visual single-choice tiles (segmented control with optional mini previews). */
export function OptionGrid<T extends string | number>(props: {
  label?: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  cols?: 2 | 3 | 4 | 5;
}) {
  const cols = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" }[props.cols ?? 3];
  return (
    <div class="flex flex-col gap-1.5" role="radiogroup" aria-label={props.label}>
      <Show when={props.label}>
        <span class="text-sm font-medium text-text">{props.label}</span>
      </Show>
      <div class={`grid gap-1.5 ${cols}`}>
        <For each={props.options}>
          {(opt) => (
            <button
              type="button"
              role="radio"
              aria-checked={props.value === opt.value}
              onClick={() => props.onChange(opt.value)}
              class="flex min-h-10 flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-2 py-2 text-center text-xs font-medium text-muted transition-colors hover:border-border-strong hover:text-text aria-checked:border-focus aria-checked:bg-focus/5 aria-checked:text-text aria-checked:ring-1 aria-checked:ring-focus"
            >
              <Show when={opt.preview}>{opt.preview}</Show>
              <span class="leading-tight">{opt.label}</span>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

/** Collapsible panel group used in the Design tab. */
export function Group(props: ParentProps<{ title: string; icon?: JSX.Element; open?: boolean }>) {
  const [open, setOpen] = createSignal(props.open ?? false);
  const id = createUniqueId();
  return (
    <section class="border-b border-border last:border-b-0">
      <button
        type="button"
        class="flex w-full items-center gap-2.5 py-3.5 text-start text-sm font-bold"
        aria-expanded={open()}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        <Show when={props.icon}>
          <span class="grid size-7 place-items-center rounded-lg bg-surface-2 text-muted">{props.icon}</span>
        </Show>
        <span class="flex-1">{props.title}</span>
        <IconChevronDown class={`size-4 text-muted transition-transform ${open() ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <Show when={open()}>
        <div id={id} class="space-y-4 pb-5">
          {props.children}
        </div>
      </Show>
    </section>
  );
}

export function ColorField(props: { label: string; hint?: string; value: string; placeholder?: string; onChange: (v: string) => void }) {
  const id = createUniqueId();
  return (
    <div class="flex items-center gap-3">
      <input
        type="color"
        aria-label={props.label}
        class="size-10 shrink-0 cursor-pointer rounded-xl border border-border bg-surface p-1"
        value={isHexColor(props.value) ? props.value : "#FFFFFF"}
        onInput={(e) => props.onChange(e.currentTarget.value.toUpperCase())}
      />
      <div class="min-w-0 flex-1">
        <label for={id} class="block text-sm font-medium leading-tight">
          {props.label}
        </label>
        <Show when={props.hint}>
          <p class="truncate text-xs text-muted">{props.hint}</p>
        </Show>
      </div>
      <div class="w-24 shrink-0">
        <input
          id={id}
          dir="ltr"
          class={`${controlClass} h-9 font-mono text-xs uppercase`}
          value={props.value}
          placeholder={props.placeholder}
          maxLength={7}
          aria-invalid={(props.value !== "" && !isHexColor(props.value)) || undefined}
          onInput={(e) => {
            const v = e.currentTarget.value.trim();
            if (isHexColor(v)) props.onChange(v.toUpperCase());
          }}
        />
      </div>
    </div>
  );
}

export function ContrastLine(props: { label: string; a: string; b: string }) {
  const ratio = () => contrastRatio(props.a, props.b);
  return (
    <Show when={ratio()}>
      {(r) => (
        <p class={`flex items-center gap-2 text-xs ${r() >= 4.5 ? "text-success" : "text-danger"}`}>
          <span class={`size-2 rounded-full ${r() >= 4.5 ? "bg-success" : "bg-danger"}`} aria-hidden="true" />
          {props.label}: {r() >= 4.5 ? st("contrastOk", { ratio: r().toFixed(1) }) : st("contrastWarn", { ratio: r().toFixed(1) })}
        </p>
      )}
    </Show>
  );
}

/** Font ids → CSS family + file stem (files are served by the storefront at /static/fonts). */
export const FONT_FACES: { id: FontId; family: string; file: string; label: string }[] = [
  { id: "tajawal", family: "Tajawal", file: "tajawal", label: "Tajawal" },
  { id: "cairo", family: "Cairo", file: "cairo", label: "Cairo" },
  { id: "ibm-plex", family: "IBM Plex Sans Arabic", file: "ibm-plex-sans-arabic", label: "IBM Plex" },
  { id: "almarai", family: "Almarai", file: "almarai", label: "Almarai" },
  { id: "noto-kufi", family: "Noto Kufi Arabic", file: "noto-kufi-arabic", label: "Noto Kufi" },
  { id: "readex", family: "Readex Pro", file: "readex-pro", label: "Readex Pro" },
  { id: "el-messiri", family: "El Messiri", file: "el-messiri", label: "El Messiri" },
  { id: "amiri", family: "Amiri", file: "amiri", label: "Amiri" },
  { id: "changa", family: "Changa", file: "changa", label: "Changa" },
  { id: "reem-kufi", family: "Reem Kufi", file: "reem-kufi", label: "Reem Kufi" },
];
export const fontFamily = (id: FontId) => `"${FONT_FACES.find((f) => f.id === id)?.family ?? "Tajawal"}", Tajawal, sans-serif`;

let fontsInjected = false;
/** Loads the storefront font files into the dashboard so font pickers show real samples. */
export function useStoreFonts() {
  if (fontsInjected) return;
  fontsInjected = true;
  const css = FONT_FACES.flatMap((f) =>
    [400, 700].map(
      (w) =>
        `@font-face{font-family:"${f.family}";font-weight:${w};font-display:swap;src:url(/static/fonts/${f.file}-arabic-${w}-normal.woff2) format("woff2"),url(/static/fonts/${f.file}-latin-${w}-normal.woff2) format("woff2")}`,
    ),
  ).join("\n");
  const style = document.createElement("style");
  style.dataset.studioFonts = "";
  style.textContent = css;
  document.head.append(style);
}
