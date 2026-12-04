import { createSignal, For, Show, type Accessor } from "solid-js";
import type { Category, Section, SectionStyle, StudioTheme } from "~/api/types";
import { TabStrip } from "~/components/ui/Tabs";
import { Switch as Toggle } from "~/components/ui/Switch";
import { Button } from "~/components/ui/Button";
import { IconChevronStart, IconCopy, IconEye, IconEyeOff, IconTrash } from "~/components/ui/icons";
import { defOf, fieldVisible, styleOf, variantOf } from "./catalog";
import { OptionGrid } from "./controls";
import { Fields, type Update } from "./FieldEditor";
import { st, type SKey } from "./strings";

const BGS: SectionStyle["bg"][] = ["none", "card", "soft", "tint", "primary", "accent", "dark"];

function bgSwatch(bg: SectionStyle["bg"], theme?: StudioTheme): string {
  const c = theme?.colors;
  switch (bg) {
    case "card":
      return c?.card ?? "#FFFFFF";
    case "soft":
      return "#EEF0F3";
    case "tint":
      return `color-mix(in srgb, ${c?.accent ?? "#049193"} 14%, #fff)`;
    case "primary":
      return c?.primary ?? "#0B1220";
    case "accent":
      return c?.accent ?? "#049193";
    case "dark":
      return "#0B1220";
    default:
      return "transparent";
  }
}

export function SectionEditor(props: {
  section: Section;
  theme?: StudioTheme;
  categories: Accessor<Category[]>;
  update: Update;
  setVariant: (v: string) => void;
  setStyle: (patch: Partial<SectionStyle>) => void;
  onBack: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [tab, setTab] = createSignal("content");
  const def = () => defOf(props.section.type);
  const style = () => styleOf(props.section);

  return (
    <div class="flex h-full flex-col">
      <div class="flex items-center gap-2 border-b border-border px-4 py-3">
        <Button size="icon-sm" variant="ghost" aria-label={st("back")} onClick={props.onBack}>
          <IconChevronStart class="size-4" />
        </Button>
        <span class="grid size-8 place-items-center rounded-lg bg-surface-2 text-muted">
          {(() => {
            const Icon = def().icon;
            return <Icon class="size-4" />;
          })()}
        </span>
        <div class="min-w-0 flex-1">
          <p class="text-[11px] text-muted">{st("back")}</p>
          <p class="truncate text-sm font-bold">{st(`s.${props.section.type}` as SKey)}</p>
        </div>
        <Button size="icon-sm" variant="ghost" aria-label={style().hidden ? st("show") : st("hide")} title={style().hidden ? st("show") : st("hide")} onClick={() => props.setStyle({ hidden: !style().hidden })}>
          <Show when={style().hidden} fallback={<IconEye class="size-4" />}>
            <IconEyeOff class="size-4" />
          </Show>
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={st("duplicate")} title={st("duplicate")} onClick={props.onDuplicate}>
          <IconCopy class="size-4" />
        </Button>
        <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={st("delete")} title={st("delete")} onClick={props.onDelete}>
          <IconTrash class="size-4" />
        </Button>
      </div>
      <div class="px-4 pt-3">
        <TabStrip
          variant="pill"
          aria-label={st("tabContent")}
          value={tab()}
          onChange={setTab}
          items={[
            { value: "content", label: st("tabContent") },
            { value: "style", label: st("tabStyle") },
          ]}
        />
      </div>
      <div class="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <Show when={tab() === "content"}>
          <Show when={def().variants.length > 1}>
            <OptionGrid
              label={st("layout")}
              cols={2}
              value={variantOf(props.section)}
              onChange={props.setVariant}
              options={def().variants.map((v) => ({ value: v, label: st(`v.${v}` as SKey) }))}
            />
          </Show>
          <Fields fields={def().fields} props={props.section.props} update={props.update} categories={props.categories} visible={(f) => fieldVisible(props.section, f)} />
        </Show>
        <Show when={tab() === "style"}>
          <div class="flex flex-col gap-1.5">
            <span class="text-sm font-medium">{st("st.bg")}</span>
            <div class="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={st("st.bg")}>
              <For each={BGS}>
                {(bg) => (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={style().bg === bg}
                    onClick={() => props.setStyle({ bg })}
                    class="flex flex-col items-center gap-1 rounded-xl border border-border p-2 text-[11px] text-muted hover:border-border-strong aria-checked:border-focus aria-checked:text-text aria-checked:ring-1 aria-checked:ring-focus"
                  >
                    <span
                      class="size-7 rounded-full border border-black/10"
                      style={{
                        background: bg === "none" ? "repeating-linear-gradient(45deg,#e5e7eb 0 4px,#fff 4px 8px)" : bgSwatch(bg, props.theme),
                      }}
                    />
                    {st(`st.bg.${bg}` as SKey)}
                  </button>
                )}
              </For>
            </div>
          </div>
          <OptionGrid
            label={st("st.pad")}
            cols={4}
            value={style().pad}
            onChange={(pad) => props.setStyle({ pad })}
            options={(["none", "s", "m", "l"] as const).map((v) => ({ value: v, label: st(`st.pad.${v}`) }))}
          />
          <OptionGrid
            label={st("st.width")}
            cols={4}
            value={style().width}
            onChange={(width) => props.setStyle({ width })}
            options={(["narrow", "normal", "wide", "full"] as const).map((v) => ({ value: v, label: st(`st.width.${v}`) }))}
          />
          <OptionGrid
            label={st("st.align")}
            cols={2}
            value={style().align}
            onChange={(align) => props.setStyle({ align })}
            options={(["start", "center"] as const).map((v) => ({ value: v, label: st(`st.align.${v}`) }))}
          />
          <div class="space-y-3 rounded-xl border border-border p-3">
            <p class="text-sm font-medium">{st("st.visibility")}</p>
            <Toggle class="w-full" label={st("st.hideMobile")} checked={style().hideMobile} onChange={(hideMobile) => props.setStyle({ hideMobile })} />
            <Toggle class="w-full" label={st("st.hideDesktop")} checked={style().hideDesktop} onChange={(hideDesktop) => props.setStyle({ hideDesktop })} />
          </div>
        </Show>
      </div>
    </div>
  );
}
