import { createEffect, createSignal } from "solid-js";
import { createStore, produce, reconcile, unwrap } from "solid-js/store";
import { api } from "~/api/client";
import type { Layout, StudioState } from "~/api/types";
import { debounce } from "~/lib/debounce";
import { createLoader, toApiError } from "~/lib/query";
import { notify } from "~/components/ui/Toast";
import { t } from "~/i18n";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/**
 * Studio draft state: local layout store, debounced (1.2s) version-aware autosave,
 * 409 → reload latest, publish and restore.
 */
export function createStudio() {
  const query = createLoader(() => api.studio.get());
  const [layout, setLayout] = createStore<Layout>({ sections: [] });
  const [version, setVersion] = createSignal(0);
  const [meta, setMeta] = createSignal<Pick<StudioState, "publishedAt" | "history">>({ publishedAt: null, history: [] });
  const [saveState, setSaveState] = createSignal<SaveState>("idle");
  const [previewNonce, setPreviewNonce] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  let inFlight = false;
  let queued = false;

  const bumpPreview = () => setPreviewNonce((n) => n + 1);
  const applyMeta = (s: StudioState) => {
    setVersion(s.version);
    setMeta({ publishedAt: s.publishedAt, history: s.history });
  };
  const applyAll = (s: StudioState) => {
    setLayout(reconcile(structuredClone(s.draft)));
    applyMeta(s);
    setSaveState("idle");
    bumpPreview();
  };

  createEffect(() => {
    const data = query.data();
    if (data) applyAll(data);
  });

  const reloadLatest = async () => {
    try {
      applyAll(await api.studio.get());
    } catch (e) {
      notify.error(toApiError(e).message);
    }
  };

  const save = async (): Promise<boolean> => {
    if (inFlight) {
      queued = true;
      return false;
    }
    inFlight = true;
    setSaveState("saving");
    try {
      // Only version/meta are taken from the response so edits made meanwhile are kept.
      applyMeta(await api.studio.saveDraft(structuredClone(unwrap(layout)), version()));
      setSaveState(queued ? "dirty" : "saved");
      bumpPreview();
      return true;
    } catch (e) {
      const err = toApiError(e);
      setSaveState("error");
      queued = false;
      if (err.status === 409) {
        notify.error(t("studio.conflict"));
        await reloadLatest();
      } else notify.error(err.message);
      return false;
    } finally {
      inFlight = false;
      if (queued) {
        queued = false;
        void save();
      }
    }
  };
  const scheduleSave = debounce(() => void save(), 1200);

  /** Mutates the draft and schedules an autosave. */
  const edit = (fn: (draft: Layout) => void) => {
    setLayout(produce(fn));
    setSaveState("dirty");
    scheduleSave();
  };

  const flush = async () => {
    if (saveState() !== "dirty" && saveState() !== "error") return true;
    scheduleSave.cancel();
    return save();
  };

  const run = async (fn: () => Promise<StudioState>, success: string) => {
    setBusy(true);
    try {
      if (!(await flush())) return;
      applyAll(await fn());
      notify.success(success);
    } catch (e) {
      notify.error(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return {
    query,
    layout,
    edit,
    saveState,
    previewNonce,
    meta,
    busy,
    publish: () => run(() => api.studio.publish(), t("studio.published")),
    restore: (v: number) => {
      scheduleSave.cancel();
      setSaveState("idle");
      return run(() => api.studio.restore(v), t("studio.restored"));
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;
