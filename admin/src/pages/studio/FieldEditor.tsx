import { createSignal, For, Index, Match, Show, Switch, type Accessor } from "solid-js";
import type { Category } from "~/api/types";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { ImageField } from "~/components/ui/ImageUploader";
import { Input, Textarea } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";
import { Switch as Toggle } from "~/components/ui/Switch";
import { IconArrowDown, IconArrowUp, IconChevronDown, IconCopy, IconPlus, IconStar, IconTrash } from "~/components/ui/icons";
import { ICON_CHOICES, type FieldSpec } from "./catalog";
import { OptionGrid } from "./controls";
import { st, type SKey } from "./strings";

type Props = Record<string, unknown>;
export type Update = (key: string, value: unknown, coalesce?: boolean) => void;

const str = (p: Props, k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
const num = (p: Props, k: string, d: number) => (typeof p[k] === "number" && Number.isFinite(p[k]) ? (p[k] as number) : d);
/** Option labels are dictionary keys or literal text (st() returns unknown keys as-is). */
const label = (l: SKey | string) => st(l as SKey);

/** Icons as small inline glyphs (same names as the storefront sprite). */
const GLYPHS: Record<string, string> = {
  truck: "M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  cash: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  chat: "M4 5h16v11H9l-5 4z",
  pin: "M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  tag: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  gift: "M3.5 8h17v4h-17zM5 12v8h14v-8M12 8v12M12 8c-1.5-3-5-3.5-5-1.2C7 8 9.5 8 12 8zM12 8c1.5-3 5-3.5 5-1.2C17 8 14.5 8 12 8z",
  heart: "M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z",
  leaf: "M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  return: "M4 9h11a5 5 0 0 1 0 10H8M8 5L4 9l4 4",
  award: "M12 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5",
  users: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4",
  percent: "M19 5L5 19M7 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  box: "M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5L12 12l8.5-4.5M12 12v9",
  home: "M3 10.5L12 3l9 7.5M5 9.5V20h5v-5h4v5h5V9.5",
  lock: "M4.5 10.5h15v10h-15zM8 10.5V8a4 4 0 0 1 8 0v2.5",
  calendar: "M3.5 5h17v15.5h-17zM3.5 10h17M8 3v4M16 3v4",
  store: "M4 9l1.5-5h13L20 9M4 9h16M5.5 12v8h13v-8",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
};

export function Glyph(props: { name: string; class?: string }) {
  return (
    <svg viewBox="0 0 24 24" class={props.class ?? "size-5"} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={GLYPHS[props.name] ?? GLYPHS.star} />
    </svg>
  );
}

function IconPicker(props: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div class="flex flex-col gap-1.5">
      <span class="text-sm font-medium">{props.label}</span>
      <div class="grid grid-cols-8 gap-1" role="radiogroup" aria-label={props.label}>
        <For each={ICON_CHOICES}>
          {(name) => (
            <button
              type="button"
              role="radio"
              aria-checked={props.value === name}
              aria-label={name}
              onClick={() => props.onChange(name)}
              class="grid aspect-square place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text aria-checked:bg-ink aria-checked:text-ink-fg"
            >
              <Glyph name={name} class="size-[18px]" />
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

function Rating(props: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div class="flex items-center justify-between gap-3">
      <span class="text-sm font-medium">{props.label}</span>
      <div class="flex" role="radiogroup" aria-label={props.label}>
        <For each={[1, 2, 3, 4, 5]}>
          {(n) => (
            <button type="button" role="radio" aria-checked={props.value === n} aria-label={String(n)} class="p-0.5" onClick={() => props.onChange(n)}>
              <IconStar class={`size-5 ${n <= props.value ? "fill-amber-400 text-amber-400" : "text-border-strong"}`} />
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

/** Link field: common destinations in one tap, or any custom link. */
function LinkField(props: { label: string; value: string; categories: Category[]; onChange: (v: string, coalesce?: boolean) => void }) {
  const presets = () => [
    { value: "/products", label: st("link.products") },
    { value: "/", label: st("link.home") },
    { value: "/checkout", label: st("link.checkout") },
    ...props.categories.map((c) => ({ value: `/c/${c.slug}`, label: st("link.category", { name: c.name }) })),
  ];
  const isPreset = () => presets().some((p) => p.value === props.value);
  const [custom, setCustom] = createSignal(!isPreset() && props.value !== "");
  return (
    <div class="space-y-2">
      <Select
        label={props.label}
        value={custom() ? "__custom" : props.value || ""}
        onChange={(v) => {
          if (v === "__custom") setCustom(true);
          else {
            setCustom(false);
            props.onChange(v);
          }
        }}
        options={[{ value: "", label: "—" }, ...presets(), { value: "__custom", label: st("link.custom") }]}
      />
      <Show when={custom()}>
        <Input dir="ltr" placeholder="https://… أو /p/…" value={props.value} onInput={(e) => props.onChange(e.currentTarget.value, true)} />
      </Show>
    </div>
  );
}

/** Repeated items (slides, features, questions…): collapsible cards with reorder/copy/delete. */
function ItemsField(props: { spec: Extract<FieldSpec, { kind: "items" }>; value: Props[]; categories: Accessor<Category[]>; onChange: (v: Props[], coalesce?: boolean) => void }) {
  const [open, setOpen] = createSignal<number | null>(props.value.length === 1 ? 0 : null);
  const set = (list: Props[], coalesce?: boolean) => props.onChange(list, coalesce);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= props.value.length) return;
    const list = [...props.value];
    [list[i], list[j]] = [list[j], list[i]];
    set(list);
    setOpen(j);
  };
  return (
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-sm font-medium">{st(props.spec.label)}</span>
        <span class="text-xs text-muted">{st("maxItems", { n: props.spec.max })}</span>
      </div>
      <Index each={props.value}>
        {(item, i) => (
          <div class="rounded-xl border border-border bg-surface">
            <div class="flex items-center gap-1 ps-3 pe-1">
              <button type="button" class="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-start text-sm" aria-expanded={open() === i} onClick={() => setOpen(open() === i ? null : i)}>
                <Show when={typeof item().icon === "string"}>
                  <Glyph name={item().icon as string} class="size-4 text-muted" />
                </Show>
                <span class="truncate font-medium">{str(item(), props.spec.title) || st("item", { n: i + 1 })}</span>
                <IconChevronDown class={`ms-auto size-4 shrink-0 text-muted transition-transform ${open() === i ? "rotate-180" : ""}`} />
              </button>
              <Button size="icon-sm" variant="ghost" aria-label={st("moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>
                <IconArrowUp class="size-3.5" />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={st("moveDown")} disabled={i === props.value.length - 1} onClick={() => move(i, 1)}>
                <IconArrowDown class="size-3.5" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={st("duplicate")}
                disabled={props.value.length >= props.spec.max}
                onClick={() => set([...props.value.slice(0, i + 1), structuredClone(props.value[i]), ...props.value.slice(i + 1)])}
              >
                <IconCopy class="size-3.5" />
              </Button>
              <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={st("delete")} onClick={() => set(props.value.filter((_, j) => j !== i))}>
                <IconTrash class="size-3.5" />
              </Button>
            </div>
            <Show when={open() === i}>
              <div class="space-y-3 border-t border-border p-3">
                <Fields
                  fields={props.spec.fields}
                  props={item()}
                  categories={props.categories}
                  update={(k, v, c) => set(props.value.map((it, j) => (j === i ? { ...it, [k]: v } : it)), c)}
                />
              </div>
            </Show>
          </div>
        )}
      </Index>
      <Show when={props.value.length < props.spec.max}>
        <Button
          size="sm"
          class="w-full"
          onClick={() => {
            set([...props.value, props.spec.make()]);
            setOpen(props.value.length);
          }}
        >
          <IconPlus class="size-4" aria-hidden="true" />
          {st("addItem")}
        </Button>
      </Show>
    </div>
  );
}

/** Renders a list of field specs against a props object. */
export function Fields(props: { fields: FieldSpec[]; props: Props; update: Update; categories: Accessor<Category[]>; visible?: (f: FieldSpec) => boolean }) {
  return (
    <For each={props.fields.filter((f) => props.visible?.(f) ?? true)}>
      {(f) => (
        <Switch>
          <Match when={f.kind === "text" && f}>
            {(spec) => (
              <Input
                label={st(spec().label)}
                hint={"hint" in spec() && spec().hint ? st(spec().hint as SKey) : undefined}
                dir={"ltr" in spec() && spec().ltr ? "ltr" : undefined}
                value={str(props.props, spec().key)}
                onInput={(e) => props.update(spec().key, e.currentTarget.value, true)}
              />
            )}
          </Match>
          <Match when={f.kind === "textarea" && f}>
            {(spec) => (
              <Textarea
                label={st(spec().label)}
                hint={"hint" in spec() && spec().hint ? st(spec().hint as SKey) : undefined}
                rows={3}
                value={str(props.props, spec().key)}
                onInput={(e) => props.update(spec().key, e.currentTarget.value, true)}
              />
            )}
          </Match>
          <Match when={f.kind === "image" && f}>
            {(spec) => <ImageField label={st(spec().label)} value={str(props.props, spec().key) || null} onChange={(url) => props.update(spec().key, url ?? "")} />}
          </Match>
          <Match when={f.kind === "link" && f}>
            {(spec) => <LinkField label={st(spec().label)} value={str(props.props, spec().key)} categories={props.categories()} onChange={(v, c) => props.update(spec().key, v, c)} />}
          </Match>
          <Match when={f.kind === "toggle" && f}>
            {(spec) => <Toggle class="w-full" label={st(spec().label)} checked={props.props[spec().key] !== false} onChange={(v) => props.update(spec().key, v)} />}
          </Match>
          <Match when={f.kind === "number" && (f as Extract<FieldSpec, { kind: "number" }>)}>
            {(spec) => (
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center justify-between text-sm">
                  <span class="font-medium">{st(spec().label)}</span>
                  <span class="rounded-md bg-surface-2 px-2 py-0.5 text-xs tabular-nums">{num(props.props, spec().key, spec().min)}</span>
                </div>
                <input
                  type="range"
                  class="w-full accent-[var(--color-focus)]"
                  min={spec().min}
                  max={spec().max}
                  step={spec().step ?? 1}
                  value={num(props.props, spec().key, spec().min)}
                  aria-label={st(spec().label)}
                  onInput={(e) => props.update(spec().key, Number(e.currentTarget.value), true)}
                />
              </div>
            )}
          </Match>
          <Match when={f.kind === "choice" && (f as Extract<FieldSpec, { kind: "choice" }>)}>
            {(spec) => (
              <OptionGrid
                label={st(spec().label)}
                cols={spec().options.length > 3 ? 2 : (spec().options.length as 2 | 3)}
                value={(props.props[spec().key] as string | number) ?? spec().options[0].value}
                onChange={(v) => props.update(spec().key, v)}
                options={spec().options.map((o) => ({ value: o.value, label: label(o.label as string) }))}
              />
            )}
          </Match>
          <Match when={f.kind === "datetime" && f}>
            {(spec) => (
              <div class="flex items-end gap-2">
                <Input
                  wrapperClass="flex-1"
                  type="datetime-local"
                  label={st(spec().label)}
                  hint={"hint" in spec() && spec().hint ? st(spec().hint as SKey) : undefined}
                  value={str(props.props, spec().key)}
                  onInput={(e) => props.update(spec().key, e.currentTarget.value)}
                />
                <Show when={str(props.props, spec().key)}>
                  <Button size="sm" variant="ghost" class="mb-6" onClick={() => props.update(spec().key, "")}>
                    {t("common.remove")}
                  </Button>
                </Show>
              </div>
            )}
          </Match>
          <Match when={f.kind === "category" && f}>
            {(spec) => (
              <Select
                label={st(spec().label)}
                placeholder="—"
                value={str(props.props, spec().key)}
                onChange={(v) => props.update(spec().key, v)}
                options={props.categories().map((c) => ({ value: c.id, label: c.name }))}
              />
            )}
          </Match>
          <Match when={f.kind === "icon" && f}>
            {(spec) => <IconPicker label={st(spec().label)} value={str(props.props, spec().key) || "star"} onChange={(v) => props.update(spec().key, v)} />}
          </Match>
          <Match when={f.kind === "rating" && f}>
            {(spec) => <Rating label={st(spec().label)} value={num(props.props, spec().key, 5)} onChange={(v) => props.update(spec().key, v)} />}
          </Match>
          <Match when={f.kind === "items" && (f as Extract<FieldSpec, { kind: "items" }>)}>
            {(spec) => (
              <ItemsField
                spec={spec()}
                value={Array.isArray(props.props[spec().key]) ? (props.props[spec().key] as Props[]) : []}
                categories={props.categories}
                onChange={(v, c) => props.update(spec().key, v, c)}
              />
            )}
          </Match>
        </Switch>
      )}
    </For>
  );
}
