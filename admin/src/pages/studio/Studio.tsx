import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, Match, Show, Switch } from "solid-js";
import { api } from "~/api/client";
import type { SectionStyle, SectionType } from "~/api/types";
import { formatDateTime } from "~/lib/format";
import { createLoader } from "~/lib/query";
import { Button } from "~/components/ui/Button";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { ErrorState } from "~/components/ui/EmptyState";
import { Skeleton } from "~/components/ui/Skeleton";
import { TabStrip } from "~/components/ui/Tabs";
import { IconExternal, IconRedo, IconSpinner, IconSuccess, IconUndo, IconWand } from "~/components/ui/icons";
import { DEFAULT_STYLE, duplicateSection, newSection } from "./catalog";
import { createStudio } from "./createStudio";
import { DesignPanel } from "./DesignPanel";
import { HistoryList } from "./HistoryList";
import { DeviceSwitch, PreviewFrame, type Device } from "./PreviewFrame";
import { SectionEditor } from "./SectionEditor";
import { AddSectionDialog, SectionsPanel } from "./SectionsPanel";
import { st } from "./strings";
import { TemplateGallery } from "./TemplateGallery";

function SaveIndicator(props: { state: ReturnType<ReturnType<typeof createStudio>["saveState"]> }) {
  return (
    <span class="flex items-center gap-1.5 text-xs text-muted" role="status">
      <Switch>
        <Match when={props.state === "saving" || props.state === "dirty"}>
          <IconSpinner class="size-3.5 animate-spin" aria-hidden="true" />
          {st("saving")}
        </Match>
        <Match when={props.state === "saved"}>
          <IconSuccess class="size-3.5 text-success" aria-hidden="true" />
          {st("saved")}
        </Match>
        <Match when={props.state === "error"}>
          <span class="text-danger">{st("error")}</span>
        </Match>
      </Switch>
    </span>
  );
}

type Tab = "sections" | "design" | "history";

export default function Studio() {
  const studio = createStudio();
  const categories = createLoader(() => api.categories.list());
  const [params, setParams] = useSearchParams<{ tab?: string }>();
  const [tab, setTab] = createSignal<Tab>(params.tab === "design" ? "design" : "sections");
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [deletingId, setDeletingId] = createSignal<string | null>(null);
  const [adding, setAdding] = createSignal(false);
  const [gallery, setGallery] = createSignal(false);
  const [device, setDevice] = createSignal<Device>("desktop");
  const [manual, setManual] = createSignal(0);
  const selected = createMemo(() => studio.layout.sections.find((s) => s.id === selectedId()) ?? null);
  const indexOf = (id: string | null) => studio.layout.sections.findIndex((s) => s.id === id);

  const select = (id: string | null) => {
    setSelectedId(id);
    if (id) setTab("sections");
  };
  const changeTab = (v: string) => {
    setTab(v as Tab);
    setParams({ tab: v === "sections" ? undefined : v });
  };

  const add = (type: SectionType) => {
    const section = newSection(type);
    const at = indexOf(selectedId());
    studio.edit((d) => d.sections.splice(at >= 0 ? at + 1 : d.sections.length, 0, section));
    select(section.id);
  };
  const duplicate = (id: string) => {
    const index = indexOf(id);
    const copy = duplicateSection(studio.layout.sections[index]);
    studio.edit((d) => d.sections.splice(index + 1, 0, copy));
    select(copy.id);
  };
  const remove = () => {
    const id = deletingId();
    studio.edit((d) => {
      d.sections = d.sections.filter((s) => s.id !== id);
    });
    if (selectedId() === id) setSelectedId(null);
    setDeletingId(null);
  };
  const reorder = (ids: string[]) =>
    studio.edit((d) => {
      const byId = new Map(d.sections.map((s) => [s.id, s]));
      d.sections = ids.map((id) => byId.get(id)!);
    });
  const withSection = (id: string | null, fn: (s: (typeof studio.layout.sections)[number]) => void, key = "") =>
    studio.edit((d) => {
      const s = d.sections.find((x) => x.id === id);
      if (s) fn(s);
    }, key);
  const update = (key: string, value: unknown, coalesce?: boolean) =>
    withSection(selectedId(), (s) => (s.props[key] = value), coalesce ? `${selectedId()}:${key}` : "");
  const setStyle = (id: string | null, patch: Partial<SectionStyle>) => withSection(id, (s) => (s.style = { ...DEFAULT_STYLE, ...s.style, ...patch }));

  const preview = () => `/?preview=draft&v=${studio.previewNonce()}.${manual()}`;

  return (
    <div class="flex flex-col gap-4">
      <header class="flex flex-wrap items-center gap-3">
        <div class="min-w-0 flex-1">
          <h1 class="text-2xl font-bold">{st("title")}</h1>
          <p class="text-sm text-muted">
            {studio.meta().publishedAt ? st("lastPublished", { date: formatDateTime(studio.meta().publishedAt) }) : st("neverPublished")}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setGallery(true)} disabled={!studio.query.data()}>
            <IconWand class="size-4" aria-hidden="true" />
            {st("templates")}
          </Button>
          <div class="flex items-center rounded-full bg-surface-2 p-1">
            <Button size="icon-sm" variant="ghost" aria-label={st("undo")} title={`${st("undo")} (⌘Z)`} disabled={!studio.canUndo()} onClick={studio.undo}>
              <IconUndo class="size-4" />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label={st("redo")} title={`${st("redo")} (⇧⌘Z)`} disabled={!studio.canRedo()} onClick={studio.redo}>
              <IconRedo class="size-4" />
            </Button>
          </div>
          <SaveIndicator state={studio.saveState()} />
          <a href="/" target="_blank" rel="noopener" class="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text">
            <IconExternal class="size-4" aria-hidden="true" />
            {st("viewStore")}
          </a>
          <Button variant="primary" loading={studio.busy()} disabled={!studio.query.data()} onClick={() => void studio.publish()}>
            {st("publish")}
          </Button>
        </div>
      </header>

      <Show when={!studio.query.error()} fallback={<ErrorState message={studio.query.error()?.message} onRetry={studio.query.refetch} />}>
        <Show when={studio.query.data()} fallback={<Skeleton class="h-[75vh] w-full rounded-card" />}>
          <div class="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
            <aside class="flex h-[calc(100dvh-190px)] min-h-[560px] flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card max-lg:h-auto max-lg:max-h-none">
              <div class="border-b border-border px-3 pt-3 pb-2.5">
                <TabStrip
                  variant="pill"
                  aria-label={st("title")}
                  value={tab()}
                  onChange={changeTab}
                  items={[
                    { value: "sections", label: st("tabSections"), count: studio.layout.sections.length },
                    { value: "design", label: st("tabDesign") },
                    { value: "history", label: st("tabHistory") },
                  ]}
                />
              </div>
              <div class="min-h-0 flex-1">
                <Switch>
                  <Match when={tab() === "sections" && selected()}>
                    {(section) => (
                      <SectionEditor
                        section={section()}
                        theme={studio.layout.theme}
                        categories={() => categories.data() ?? []}
                        update={update}
                        setVariant={(v) => withSection(section().id, (s) => (s.variant = v))}
                        setStyle={(patch) => setStyle(section().id, patch)}
                        onBack={() => setSelectedId(null)}
                        onDuplicate={() => duplicate(section().id)}
                        onDelete={() => setDeletingId(section().id)}
                      />
                    )}
                  </Match>
                  <Match when={tab() === "sections"}>
                    <SectionsPanel
                      sections={studio.layout.sections}
                      selectedId={selectedId()}
                      onSelect={select}
                      onReorder={reorder}
                      onToggleHidden={(id) => setStyle(id, { hidden: !studio.layout.sections.find((s) => s.id === id)?.style?.hidden })}
                      onAdd={() => setAdding(true)}
                      onTemplates={() => setGallery(true)}
                    />
                  </Match>
                  <Match when={tab() === "design" && studio.layout.theme}>
                    {(theme) => <DesignPanel theme={theme()} set={studio.setTheme} />}
                  </Match>
                  <Match when={tab() === "history"}>
                    <HistoryList history={studio.meta().history} busy={studio.busy()} onRestore={studio.restore} />
                  </Match>
                </Switch>
              </div>
            </aside>
            <section class="flex h-[calc(100dvh-190px)] min-h-[560px] flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card max-lg:h-[78vh]">
              <div class="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <span class="text-sm font-bold">{st("preview")}</span>
                <span class="text-[11px] text-muted max-md:hidden">{st("shortcuts")}</span>
                <DeviceSwitch value={device()} onChange={setDevice} onReload={() => setManual((n) => n + 1)} />
              </div>
              <PreviewFrame src={preview()} device={device()} selectedId={selectedId()} onSelect={select} />
            </section>
          </div>
        </Show>
      </Show>

      <AddSectionDialog open={adding()} onOpenChange={setAdding} onAdd={add} />
      <Show when={gallery()}>
        <TemplateGallery
          open
          onOpenChange={setGallery}
          currentPreset={studio.layout.theme?.preset}
          onApply={(tpl) => {
            studio.applyTemplate(tpl);
            setSelectedId(null);
          }}
        />
      </Show>
      <ConfirmDialog
        open={deletingId() !== null}
        onOpenChange={(o) => !o && setDeletingId(null)}
        title={st("delete")}
        description={st("deleteConfirm")}
        confirmLabel={st("delete")}
        onConfirm={remove}
      />
    </div>
  );
}
