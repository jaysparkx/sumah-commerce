import { createUniqueId, For, Show } from "solid-js";
import type { StoreTheme, ThemeFont, ThemeRadius } from "~/api/types";
import { contrastRatio, isHexColor } from "~/lib/contrast";
import { t, type DictKey } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { controlClass } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";

type ColorKey = "primary" | "accent" | "background" | "foreground";
const COLORS: { key: ColorKey; label: DictKey }[] = [
  { key: "primary", label: "settings.primary" },
  { key: "accent", label: "settings.accent" },
  { key: "background", label: "settings.background" },
  { key: "foreground", label: "settings.foreground" },
];
const RADIUS_PX: Record<ThemeRadius, string> = { none: "0px", sm: "6px", md: "12px", lg: "20px" };
const FONTS: { value: ThemeFont; label: string }[] = [
  { value: "tajawal", label: "Tajawal" },
  { value: "ibm-plex", label: "IBM Plex Sans Arabic" },
  { value: "cairo", label: "Cairo" },
];

function ColorField(props: { label: string; value: string; onChange: (v: string) => void }) {
  const id = createUniqueId();
  return (
    <div class="flex flex-col gap-1.5">
      <label for={id} class="text-sm font-medium">{props.label}</label>
      <div class="flex items-center gap-2" dir="ltr">
        <input
          type="color"
          aria-label={props.label}
          class="size-10 shrink-0 cursor-pointer rounded-control border border-border bg-surface p-1"
          value={isHexColor(props.value) ? props.value : "#000000"}
          onInput={(e) => props.onChange(e.currentTarget.value)}
        />
        <input
          id={id}
          class={`${controlClass} h-10 font-mono uppercase`}
          value={props.value}
          maxLength={7}
          aria-invalid={!isHexColor(props.value) || undefined}
          onInput={(e) => props.onChange(e.currentTarget.value)}
        />
      </div>
    </div>
  );
}

function ContrastBadge(props: { label: string; a: string; b: string }) {
  const ratio = () => contrastRatio(props.a, props.b);
  return (
    <Show when={ratio()}>
      {(r) => (
        <div class="flex items-center justify-between gap-3 text-sm">
          <span class="text-muted">{props.label}</span>
          <Badge tone={r() >= 4.5 ? "success" : "danger"}>
            {r() >= 4.5 ? t("settings.contrastOk", { ratio: r().toFixed(1) }) : t("settings.contrastWarn", { ratio: r().toFixed(1) })}
          </Badge>
        </div>
      )}
    </Show>
  );
}

/** Storefront theme colors with a live swatch preview and WCAG contrast warnings. */
export function ThemeEditor(props: { theme: StoreTheme; onChange: (patch: Partial<StoreTheme>) => void }) {
  return (
    <div class="grid gap-6 lg:grid-cols-2">
      <div class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-2">
          <For each={COLORS}>{(c) => <ColorField label={t(c.label)} value={props.theme[c.key]} onChange={(v) => props.onChange({ [c.key]: v })} />}</For>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("settings.radius")}
            value={props.theme.radius}
            onChange={(v) => props.onChange({ radius: v as ThemeRadius })}
            options={(["none", "sm", "md", "lg"] as const).map((r) => ({ value: r, label: t(`settings.radius.${r}`) }))}
          />
          <Select label={t("settings.font")} value={props.theme.font} onChange={(v) => props.onChange({ font: v as ThemeFont })} options={FONTS} />
        </div>
      </div>
      <div class="space-y-3">
        <p class="text-sm font-medium">{t("settings.preview")}</p>
        <div class="rounded-card border border-border p-5" style={{ background: props.theme.background, color: props.theme.foreground }}>
          <p class="text-lg font-bold">{t("settings.previewText")}</p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <span class="px-4 py-2 text-sm font-bold" style={{ background: props.theme.primary, color: "#ffffff", "border-radius": RADIUS_PX[props.theme.radius] }}>
              {t("settings.previewButton")}
            </span>
            <span class="px-3 py-1 text-xs font-bold" style={{ background: props.theme.accent, color: props.theme.foreground, "border-radius": RADIUS_PX[props.theme.radius] }}>
              -20%
            </span>
          </div>
          <div class="mt-4 flex gap-2" aria-hidden="true">
            <For each={COLORS}>{(c) => <span class="size-6 rounded-full border border-black/10" style={{ background: props.theme[c.key] }} />}</For>
          </div>
        </div>
        <ContrastBadge label={t("settings.textOnBg")} a={props.theme.foreground} b={props.theme.background} />
        <ContrastBadge label={t("settings.textOnPrimary")} a="#ffffff" b={props.theme.primary} />
      </div>
    </div>
  );
}
