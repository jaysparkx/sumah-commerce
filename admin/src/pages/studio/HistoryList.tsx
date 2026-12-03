import { createSignal, For, Show } from "solid-js";
import { formatDateTime } from "~/lib/format";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { ConfirmDialog } from "~/components/ui/Dialog";

export function HistoryList(props: { history: { version: number; publishedAt: string }[]; busy: boolean; onRestore: (version: number) => Promise<void> }) {
  const [target, setTarget] = createSignal<number | null>(null);
  const sorted = () => [...props.history].sort((a, b) => b.version - a.version);
  return (
    <>
      <ul class="divide-y divide-border">
        <For each={sorted()} fallback={<li class="py-4 text-center text-sm text-muted">{t("studio.neverPublished")}</li>}>
          {(entry) => (
            <li class="flex items-center justify-between gap-3 py-2.5">
              <div>
                <p class="text-sm font-medium tabular-nums">v{entry.version}</p>
                <p class="text-xs text-muted">{formatDateTime(entry.publishedAt)}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setTarget(entry.version)}>
                {t("studio.restore")}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Show when={target() !== null}>
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setTarget(null)}
          title={t("studio.restore")}
          description={t("studio.restoreConfirm", { v: target()! })}
          tone="primary"
          pending={props.busy}
          onConfirm={() => void props.onRestore(target()!).then(() => setTarget(null))}
        />
      </Show>
    </>
  );
}
