import { For, Show } from "solid-js";
import type { Section, SectionType } from "~/api/types";
import { Button } from "~/components/ui/Button";
import { Modal } from "~/components/ui/Dialog";
import { moveId, SortableList } from "~/components/ui/SortableList";
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconPlus, IconWand } from "~/components/ui/icons";
import { defOf, GROUPS, SECTION_DEFS, sectionLabel, styleOf } from "./catalog";
import { st, type SKey } from "./strings";

/** Section type picker, grouped, with a one-line description per type. */
export function AddSectionDialog(props: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (type: SectionType) => void }) {
  return (
    <Modal open={props.open} onOpenChange={props.onOpenChange} title={st("addSection")} description={st("addSectionHint")} size="lg">
      <div class="space-y-5 pb-3">
        <For each={GROUPS}>
          {(group) => (
            <div>
              <p class="mb-2 text-xs font-bold text-muted">{st(`group.${group}` as SKey)}</p>
              <div class="grid gap-2 sm:grid-cols-2">
                <For each={SECTION_DEFS.filter((d) => d.group === group)}>
                  {(def) => (
                    <button
                      type="button"
                      class="flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-start transition-colors hover:border-focus hover:bg-focus/5"
                      onClick={() => {
                        props.onAdd(def.type);
                        props.onOpenChange(false);
                      }}
                    >
                      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-text">
                        <def.icon class="size-5" />
                      </span>
                      <span class="min-w-0">
                        <span class="block text-sm font-bold">{st(`s.${def.type}` as SKey)}</span>
                        <span class="block text-xs leading-relaxed text-muted">{st(`d.${def.type}` as SKey)}</span>
                      </span>
                    </button>
                  )}
                </For>
              </div>
            </div>
          )}
        </For>
      </div>
    </Modal>
  );
}

export function SectionsPanel(props: {
  sections: Section[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onToggleHidden: (id: string) => void;
  onAdd: () => void;
  onTemplates: () => void;
}) {
  const ids = () => props.sections.map((s) => s.id);
  return (
    <div class="flex h-full flex-col">
      <div class="flex-1 overflow-y-auto p-3">
        <Show
          when={props.sections.length > 0}
          fallback={
            <div class="grid justify-items-center gap-3 px-4 py-10 text-center">
              <p class="text-sm text-muted">{st("noSections")}</p>
              <Button variant="primary" onClick={props.onTemplates}>
                <IconWand class="size-4" aria-hidden="true" />
                {st("startWithTemplate")}
              </Button>
            </div>
          }
        >
          <SortableList items={props.sections} getId={(s) => s.id} onReorder={props.onReorder} class="space-y-1.5">
            {(section, handle) => {
              const def = () => defOf(section.type);
              const hidden = () => styleOf(section).hidden;
              return (
                <div
                  class={`group flex items-center gap-1 rounded-xl border bg-surface ps-1 pe-1 transition-colors ${
                    props.selectedId === section.id ? "border-focus ring-1 ring-focus" : "border-border hover:border-border-strong"
                  } ${hidden() ? "opacity-60" : ""}`}
                >
                  {handle}
                  <button type="button" class="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-start" aria-pressed={props.selectedId === section.id} onClick={() => props.onSelect(section.id)}>
                    <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
                      {(() => {
                        const Icon = def().icon;
                        return <Icon class="size-4" />;
                      })()}
                    </span>
                    <span class="min-w-0">
                      <span class="block text-[11px] text-muted">
                        {st(`s.${section.type}` as SKey)}
                        <Show when={hidden()}> · {st("hiddenBadge")}</Show>
                      </span>
                      <span class="block truncate text-sm font-medium">{sectionLabel(section)}</span>
                    </span>
                  </button>
                  <div class="flex opacity-60 transition-opacity group-hover:opacity-100">
                    <Button size="icon-sm" variant="ghost" aria-label={hidden() ? st("show") : st("hide")} onClick={() => props.onToggleHidden(section.id)}>
                      <Show when={hidden()} fallback={<IconEye class="size-3.5" />}>
                        <IconEyeOff class="size-3.5" />
                      </Show>
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={st("moveUp")} onClick={() => props.onReorder(moveId(ids(), section.id, -1))}>
                      <IconArrowUp class="size-3.5" />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={st("moveDown")} onClick={() => props.onReorder(moveId(ids(), section.id, 1))}>
                      <IconArrowDown class="size-3.5" />
                    </Button>
                  </div>
                </div>
              );
            }}
          </SortableList>
        </Show>
      </div>
      <div class="border-t border-border p-3">
        <Button class="w-full" variant="secondary" onClick={props.onAdd}>
          <IconPlus class="size-4" aria-hidden="true" />
          {st("addSection")}
        </Button>
        <p class="mt-2 text-center text-[11px] text-muted">{st("pickHint")}</p>
      </div>
    </div>
  );
}
