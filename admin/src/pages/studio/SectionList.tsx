import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import { For, Show } from "solid-js";
import { SECTION_TYPES, type Section, type SectionType } from "~/api/types";
import { t } from "~/i18n";
import { Button, buttonClass } from "~/components/ui/Button";
import { moveId, SortableList } from "~/components/ui/SortableList";
import { IconArrowDown, IconArrowUp, IconCopy, IconPlus, IconTrash } from "~/components/ui/icons";
import { sectionLabel } from "./sections";

interface Props {
  sections: Section[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onReorder: (ids: string[]) => void;
}

export function AddSectionMenu(props: { onAdd: (type: SectionType) => void }) {
  return (
    <DropdownMenu gutter={6} placement="bottom-end">
      <DropdownMenu.Trigger class={buttonClass("secondary", "sm")}>
        <IconPlus class="size-4" aria-hidden="true" />
        {t("studio.addSection")}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content class="anim-pop z-50 w-52 rounded-xl border border-border bg-surface p-1 shadow-pop outline-none">
          <For each={SECTION_TYPES}>
            {(type) => (
              <DropdownMenu.Item class="cursor-pointer rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2" onSelect={() => props.onAdd(type)}>
                {t(`section.${type}`)}
              </DropdownMenu.Item>
            )}
          </For>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  );
}

export function SectionList(props: Props) {
  const ids = () => props.sections.map((s) => s.id);
  return (
    <Show when={props.sections.length > 0} fallback={<p class="py-8 text-center text-sm text-muted">{t("studio.noSections")}</p>}>
      <SortableList items={props.sections} getId={(s) => s.id} onReorder={props.onReorder} class="space-y-1.5">
        {(section, handle) => (
          <div
            class={`group flex items-center gap-1 rounded-xl border bg-surface ps-1 pe-1.5 transition-colors ${
              props.selectedId === section.id ? "border-focus ring-1 ring-focus" : "border-border hover:border-border-strong"
            }`}
          >
            {handle}
            <button type="button" class="min-w-0 flex-1 py-2.5 text-start" aria-pressed={props.selectedId === section.id} onClick={() => props.onSelect(section.id)}>
              <span class="block text-[11px] text-muted">{t(`section.${section.type}`)}</span>
              <span class="block truncate text-sm font-medium">{sectionLabel(section)}</span>
            </button>
            <div class="flex opacity-70 group-hover:opacity-100">
              <Button size="icon-sm" variant="ghost" aria-label={t("common.moveUp")} onClick={() => props.onReorder(moveId(ids(), section.id, -1))}>
                <IconArrowUp class="size-3.5" />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={t("common.moveDown")} onClick={() => props.onReorder(moveId(ids(), section.id, 1))}>
                <IconArrowDown class="size-3.5" />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={t("common.duplicate")} onClick={() => props.onDuplicate(section.id)}>
                <IconCopy class="size-3.5" />
              </Button>
              <Button size="icon-sm" variant="ghost" class="text-danger" aria-label={t("common.delete")} onClick={() => props.onDelete(section.id)}>
                <IconTrash class="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </SortableList>
    </Show>
  );
}
