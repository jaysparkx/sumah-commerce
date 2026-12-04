import { For, Show, type JSX } from "solid-js";
import type { FontId, StudioTheme } from "~/api/types";
import { Select } from "~/components/ui/Select";
import { Switch as Toggle } from "~/components/ui/Switch";
import { IconLayers, IconPalette, IconProducts, IconSettings, IconType } from "~/components/ui/icons";
import { ColorField, ContrastLine, FONT_FACES, fontFamily, Group, OptionGrid, useStoreFonts } from "./controls";
import { st, type SKey } from "./strings";

type Colors = StudioTheme["colors"];
const PALETTES: (Omit<Colors, "card"> & { name: string })[] = [
  { name: "Ink", primary: "#0B1220", accent: "#049193", background: "#F7F9FC", foreground: "#0B1220" },
  { name: "Ocean", primary: "#0F62FE", accent: "#00B3A4", background: "#F5F7FA", foreground: "#121619" },
  { name: "Forest", primary: "#2D6A4F", accent: "#F4A261", background: "#F6FBF4", foreground: "#1B3326" },
  { name: "Rose", primary: "#B5838D", accent: "#E5989B", background: "#FBF6F3", foreground: "#3D2C2E" },
  { name: "Berry", primary: "#D63384", accent: "#FFB3C6", background: "#FFF5F7", foreground: "#3A1028" },
  { name: "Sunset", primary: "#E85D04", accent: "#FFBA08", background: "#FFF8F0", foreground: "#2B1608" },
  { name: "Cocoa", primary: "#5C3317", accent: "#E07A5F", background: "#FBF3EC", foreground: "#2E1A0E" },
  { name: "Royal", primary: "#5B5BD6", accent: "#FFB703", background: "#F0F7FF", foreground: "#1E1B4B" },
  { name: "Desert", primary: "#7C2D12", accent: "#0F766E", background: "#FBF5E9", foreground: "#2B1B12" },
  { name: "Mono", primary: "#000000", accent: "#6B7280", background: "#FFFFFF", foreground: "#0A0A0A" },
  { name: "Night", primary: "#3B82F6", accent: "#22D3EE", background: "#0B0F17", foreground: "#E6EDF7" },
  { name: "Gold", primary: "#C9A44C", accent: "#8C6D2C", background: "#121212", foreground: "#F5F1E8" },
];

const box = "h-6 w-10 border border-current/30 bg-current/10";

export function DesignPanel(props: { theme: StudioTheme; set: (patch: Partial<StudioTheme>, key?: string) => void }) {
  useStoreFonts();
  const th = () => props.theme;
  const setColors = (patch: Partial<Colors>, key?: string) => props.set({ colors: { ...th().colors, ...patch } }, key);
  const choose = <K extends keyof StudioTheme>(key: K, values: readonly StudioTheme[K][], cols?: 2 | 3 | 4 | 5, preview?: (v: StudioTheme[K]) => JSX.Element) => (
    <OptionGrid
      label={st(key as SKey)}
      cols={cols ?? (values.length > 4 ? 3 : (values.length as 2 | 3 | 4))}
      value={th()[key] as string | number}
      onChange={(v) => props.set({ [key]: v } as Partial<StudioTheme>)}
      options={values.map((v) => ({ value: v as string | number, label: st(`${String(key)}.${String(v)}` as SKey), preview: preview?.(v) }))}
    />
  );

  return (
    <div class="h-full overflow-y-auto px-4">
      <Group title={st("g.colors")} icon={<IconPalette class="size-4" />} open>
        <div>
          <p class="mb-2 text-sm font-medium">{st("palettes")}</p>
          <div class="grid grid-cols-6 gap-1.5">
            <For each={PALETTES}>
              {(p) => {
                const active = () => th().colors.primary === p.primary && th().colors.background === p.background;
                return (
                  <button
                    type="button"
                    title={p.name}
                    aria-label={p.name}
                    aria-pressed={active()}
                    onClick={() => setColors({ primary: p.primary, accent: p.accent, background: p.background, foreground: p.foreground, card: null })}
                    class="overflow-hidden rounded-lg border border-border ring-focus transition-transform hover:scale-105 aria-pressed:ring-2"
                  >
                    <span class="flex h-9" style={{ background: p.background }}>
                      <span class="m-1.5 flex-1 rounded" style={{ background: p.primary }} />
                      <span class="my-1.5 me-1.5 w-2 rounded" style={{ background: p.accent }} />
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </div>
        <ColorField label={st("c.primary")} hint={st("c.primaryHint")} value={th().colors.primary} onChange={(v) => setColors({ primary: v }, "c.primary")} />
        <ColorField label={st("c.accent")} hint={st("c.accentHint")} value={th().colors.accent} onChange={(v) => setColors({ accent: v }, "c.accent")} />
        <ColorField label={st("c.background")} value={th().colors.background} onChange={(v) => setColors({ background: v }, "c.background")} />
        <ColorField label={st("c.foreground")} value={th().colors.foreground} onChange={(v) => setColors({ foreground: v }, "c.foreground")} />
        <div class="flex items-center gap-3">
          <div class="flex-1">
            <ColorField label={st("c.card")} value={th().colors.card ?? ""} placeholder={st("c.cardAuto")} onChange={(v) => setColors({ card: v }, "c.card")} />
          </div>
          <Show when={th().colors.card}>
            <button type="button" class="text-xs font-medium text-link" onClick={() => setColors({ card: null })}>
              {st("c.cardAuto")}
            </button>
          </Show>
        </div>
        <ContrastLine label={st("textOnBg")} a={th().colors.foreground} b={th().colors.background} />
      </Group>

      <Group title={st("g.fonts")} icon={<IconType class="size-4" />}>
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">{st("font")}</span>
          <div class="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={st("font")}>
            <For each={FONT_FACES}>
              {(f) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={th().font === f.id}
                  onClick={() => props.set({ font: f.id, headingFont: th().headingFont === th().font ? f.id : th().headingFont })}
                  class="rounded-xl border border-border px-3 py-2 text-start hover:border-border-strong aria-checked:border-focus aria-checked:ring-1 aria-checked:ring-focus"
                >
                  <span class="block text-base leading-snug" style={{ "font-family": fontFamily(f.id) }}>
                    {st("fontSample")}
                  </span>
                  <span class="block text-[11px] text-muted" dir="ltr">
                    {f.label}
                  </span>
                </button>
              )}
            </For>
          </div>
        </div>
        <Select
          label={st("headingFont")}
          value={th().headingFont}
          onChange={(v) => props.set({ headingFont: v as FontId })}
          options={FONT_FACES.map((f) => ({ value: f.id, label: f.label }))}
        />
        <p class="rounded-xl bg-surface-2 p-3 text-xl font-bold" style={{ "font-family": fontFamily(th().headingFont) }}>
          {st("fontSample")}
        </p>
      </Group>

      <Group title={st("g.shape")} icon={<IconLayers class="size-4" />}>
        {choose("radius", ["none", "sm", "md", "lg", "xl"] as const, 5, (v) => (
          <span class={box} style={{ "border-radius": { none: "0", sm: "4px", md: "7px", lg: "10px", xl: "14px" }[v] }} />
        ))}
        {choose("buttons", ["pill", "rounded", "square"] as const, 3, (v) => (
          <span class="h-5 w-12 bg-current" style={{ "border-radius": { pill: "99px", rounded: "6px", square: "1px" }[v] }} />
        ))}
        {choose("buttonFill", ["gradient", "solid", "outline"] as const, 3, (v) => (
          <span
            class="h-5 w-12 rounded-full"
            style={
              v === "gradient"
                ? { background: `linear-gradient(135deg,#0B1220,${th().colors.primary})` }
                : v === "solid"
                  ? { background: th().colors.primary }
                  : { border: `2px solid ${th().colors.primary}` }
            }
          />
        ))}
        {choose("cards", ["shadow", "border", "flat"] as const, 3, (v) => (
          <span
            class="h-6 w-10 rounded-md bg-white"
            style={v === "shadow" ? { "box-shadow": "0 4px 10px -3px rgba(0,0,0,.3)" } : v === "border" ? { border: "1px solid #cbd5e1" } : { background: "#e9ecf1" }}
          />
        ))}
      </Group>

      <Group title={st("g.header")} icon={<IconSettings class="size-4" />}>
        {choose("header", ["pill", "bar", "centered"] as const, 3, (v) => (
          <span class="flex h-5 w-14 items-center gap-0.5 px-1" style={{ background: "#e9ecf1", "border-radius": v === "pill" ? "99px" : "2px", "justify-content": v === "centered" ? "center" : "flex-start" }}>
            <span class="size-2.5 rounded-sm bg-current" />
            <Show when={v !== "centered"}>
              <span class="h-1 w-6 rounded bg-current/40" />
            </Show>
          </span>
        ))}
        <Toggle class="w-full" label={st("headerSearch")} checked={th().headerSearch} onChange={(headerSearch) => props.set({ headerSearch })} />
      </Group>

      <Group title={st("g.productCards")} icon={<IconProducts class="size-4" />}>
        {choose("productRatio", ["square", "portrait", "landscape"] as const, 3, (v) => (
          <span class="rounded-sm bg-current/25" style={{ width: v === "landscape" ? "28px" : v === "portrait" ? "16px" : "22px", height: v === "portrait" ? "24px" : v === "landscape" ? "18px" : "22px" }} />
        ))}
        {choose("productFit", ["contain", "cover"] as const, 2)}
        <OptionGrid
          label={st("productColumns")}
          cols={4}
          value={th().productColumns}
          onChange={(productColumns) => props.set({ productColumns })}
          options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
        />
        <OptionGrid
          label={st("mobileColumns")}
          cols={2}
          value={th().mobileColumns}
          onChange={(mobileColumns) => props.set({ mobileColumns })}
          options={[1, 2].map((n) => ({ value: n, label: String(n) }))}
        />
      </Group>

      <Group title={st("g.spacing")} icon={<IconLayers class="size-4" />}>
        {choose("density", ["compact", "normal", "airy"] as const, 3)}
        {choose("headingSize", ["s", "m", "l"] as const, 3)}
      </Group>
      <div class="h-6" />
    </div>
  );
}

