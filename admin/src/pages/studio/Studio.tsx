import { createMemo, createSignal, Match, Show, Switch } from "solid-js";
import type { SectionType } from "~/api/types";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { Badge } from "~/components/ui/Badge";
import { Button } from "~/components/ui/Button";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { ErrorState } from "~/components/ui/EmptyState";
import { Skeleton } from "~/components/ui/Skeleton";
import { IconSpinner } from "~/components/ui/icons";
import { createStudio } from "./createStudio";
import { HistoryList } from "./HistoryList";
import { PreviewFrame } from "./PreviewFrame";
import { SectionForm } from "./SectionForm";
import { AddSectionMenu, SectionList } from "./SectionList";
import { duplicateSection, newSection } from "./sections";

function SaveIndicator(props: { state: ReturnType<ReturnType<typeof createStudio>["saveState"]> }) {
  return (
    <Switch>
      <Match when={props.state === "saving" || props.state === "dirty"}>
        <span class="flex items-center gap-1.5 text-xs text-muted">
          <IconSpinner class="size-3.5 animate-spin" aria-hidden="true" />
          {t("studio.saving")}
        </span>
      </Match>
      <Match when={props.state === "saved"}>
        <Badge tone="success">{t("studio.saved")}</Badge>
      </Match>
      <Match when={props.state === "error"}>
        <Badge tone="danger">{t("common.errorTitle")}</Badge>
      </Match>
    </Switch>
  );
}

export default function Studio() {
  const studio = createStudio();
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [deletingId, setDeletingId] = createSignal<string | null>(null);
  const selected = createMemo(() => studio.layout.sections.find((s) => s.id === selectedId()) ?? null);

  const add = (type: SectionType) => {
    const section = newSection(type);
    const at = studio.layout.sections.findIndex((s) => s.id === selectedId());
    studio.edit((d) => d.sections.splice(at >= 0 ? at + 1 : d.sections.length, 0, section));
    setSelectedId(section.id);
  };
  const duplicate = (id: string) => {
    const index = studio.layout.sections.findIndex((s) => s.id === id);
    const copy = duplicateSection(studio.layout.sections[index]);
    studio.edit((d) => d.sections.splice(index + 1, 0, copy));
    setSelectedId(copy.id);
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
  const update = (key: string, value: unknown) => {
    const id = selectedId();
    studio.edit((d) => {
      const section = d.sections.find((s) => s.id === id);
      if (section) section.props[key] = value;
    });
  };

  return (
    <>
      <PageHeader
        title={t("studio.title")}
        description={studio.meta().publishedAt ? t("studio.lastPublished", { date: formatDateTime(studio.meta().publishedAt) }) : t("studio.neverPublished")}
        actions={
          <>
            <SaveIndicator state={studio.saveState()} />
            <Button variant="primary" loading={studio.busy()} disabled={!studio.query.data()} onClick={() => void studio.publish()}>
              {t("studio.publish")}
            </Button>
          </>
        }
      />
      <Show when={!studio.query.error()} fallback={<ErrorState message={studio.query.error()?.message} onRetry={studio.query.refetch} />}>
        <Show when={studio.query.data()} fallback={<Skeleton class="h-[70vh] w-full rounded-card" />}>
          <div class="grid gap-5 xl:grid-cols-[300px_340px_1fr] lg:grid-cols-[320px_1fr]">
            <div class="space-y-5">
              <Card>
                <CardHeader title={t("studio.sections")} action={<AddSectionMenu onAdd={add} />} />
                <SectionList
                  sections={studio.layout.sections}
                  selectedId={selectedId()}
                  onSelect={setSelectedId}
                  onDuplicate={duplicate}
                  onDelete={setDeletingId}
                  onReorder={reorder}
                />
              </Card>
              <Card>
                <CardHeader title={t("studio.history")} />
                <HistoryList history={studio.meta().history} busy={studio.busy()} onRestore={studio.restore} />
              </Card>
            </div>
            <Card class="lg:max-xl:order-last lg:max-xl:col-span-2 xl:self-start">
              <Show when={selected()} fallback={<p class="py-10 text-center text-sm text-muted">{t("studio.selectSection")}</p>}>
                {(section) => (
                  <>
                    <CardHeader title={t(`section.${section().type}`)} />
                    <SectionForm section={section()} update={update} />
                  </>
                )}
              </Show>
            </Card>
            <PreviewFrame nonce={studio.previewNonce()} />
          </div>
        </Show>
      </Show>
      <ConfirmDialog
        open={deletingId() !== null}
        onOpenChange={(o) => !o && setDeletingId(null)}
        title={t("common.areYouSure")}
        description={t("studio.deleteSection")}
        confirmLabel={t("common.delete")}
        onConfirm={remove}
      />
    </>
  );
}
