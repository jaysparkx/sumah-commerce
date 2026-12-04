import { createSignal, For, Show } from "solid-js";
import { formatDateTime } from "~/lib/format";
import { Button } from "~/components/ui/Button";
import { ConfirmDialog } from "~/components/ui/Dialog";
import { st } from "./strings";

export function HistoryList(props: { history: { version: number; publishedAt: string }[]; busy: boolean; onRestore: (version: number) => Promise<void> }) {
  const [target, setTarget] = createSignal<number | null>(null);
  const sorted = () => [...props.history].sort((a, b) => b.version - a.version);
  return (
    <div class="h-full overflow-y-auto p-3">
      <ul class="space-y-1.5">
        <For each={sorted()} fallback={<li class="py-10 text-center text-sm text-muted">{st("historyEmpty")}</li>}>
          {(entry, i) => (
            <li class="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
              <div>
                <p class="flex items-center gap-2 text-sm font-medium">
                  {st("version", { v: entry.version })}
                  <Show when={i() === 0}>
                    <span class="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold text-success">{st("live")}</span>
                  </Show>
                </p>
                <p class="text-xs text-muted">{formatDateTime(entry.publishedAt)}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setTarget(entry.version)}>
                {st("restore")}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Show when={target() !== null}>
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setTarget(null)}
          title={st("restore")}
          description={st("restoreConfirm", { v: target()! })}
          tone="primary"
          pending={props.busy}
          onConfirm={() => void props.onRestore(target()!).then(() => setTarget(null))}
        />
      </Show>
    </div>
  );
}
