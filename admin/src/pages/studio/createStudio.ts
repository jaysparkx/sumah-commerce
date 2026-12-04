import { createEffect, createSignal, onCleanup } from "solid-js";
import { createStore, produce, reconcile, unwrap } from "solid-js/store";
import { api } from "~/api/client";
import type { Layout, StudioState, StudioTemplate, StudioTheme } from "~/api/types";
import { debounce } from "~/lib/debounce";
import { createLoader, toApiError } from "~/lib/query";
import { notify } from "~/components/ui/Toast";
import { st } from "./strings";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const HISTORY_LIMIT = 60;
/** Edits to the same field within this window become one undo step (typing). */
const COALESCE_MS = 900;

/**
 * Studio draft state: local layout (theme + sections), undo/redo history, debounced
 * version-aware autosave (409 → reload latest), publish, restore and templates.
 */
export function createStudio() {
  const query = createLoader(() => api.studio.get());
  const [layout, setLayout] = createStore<Layout>({ sections: [] });
  const [version, setVersion] = createSignal(0);
  const [meta, setMeta] = createSignal<Pick<StudioState, "publishedAt" | "history">>({ publishedAt: null, history: [] });
  const [saveState, setSaveState] = createSignal<SaveState>("idle");
  const [previewNonce, setPreviewNonce] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  const [past, setPast] = createSignal<Layout[]>([]);
  const [future, setFuture] = createSignal<Layout[]>([]);
  let lastKey = "";
  let lastAt = 0;
  let inFlight = false;
  let queued = false;

  const snapshot = (): Layout => structuredClone(unwrap(layout));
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
      setPast([]);
      setFuture([]);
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
      // Only version/meta come from the response so edits made meanwhile are kept.
      applyMeta(await api.studio.saveDraft(snapshot(), version()));
      setSaveState(queued ? "dirty" : "saved");
      bumpPreview();
      return true;
    } catch (e) {
      const err = toApiError(e);
      setSaveState("error");
      queued = false;
      if (err.status === 409) {
        notify.error(st("conflict"));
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
  const scheduleSave = debounce(() => void save(), 700);

  const changed = () => {
    setSaveState("dirty");
    scheduleSave();
  };

  /**
   * Mutates the draft and schedules an autosave. `key` groups rapid edits of the same
   * field (typing) into a single undo step.
   */
  const edit = (fn: (draft: Layout) => void, key = "") => {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastAt > COALESCE_MS) {
      setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), snapshot()]);
    }
    lastKey = key;
    lastAt = now;
    setFuture([]);
    setLayout(produce(fn));
    changed();
  };

  const jump = (from: () => Layout[], setFrom: (v: Layout[]) => void, setTo: (fn: (v: Layout[]) => Layout[]) => void) => {
    const stack = from();
    const target = stack[stack.length - 1];
    if (!target) return;
    setTo((v) => [...v, snapshot()]);
    setFrom(stack.slice(0, -1));
    setLayout(reconcile(structuredClone(target)));
    lastKey = "";
    changed();
  };
  const undo = () => jump(past, setPast, setFuture);
  const redo = () => jump(future, setFuture, setPast);

  const onKey = (e: KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
    const target = e.target as HTMLElement | null;
    // Inside text fields the browser's own undo is more natural.
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  };
  window.addEventListener("keydown", onKey);
  onCleanup(() => window.removeEventListener("keydown", onKey));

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

  const setTheme = (patch: Partial<StudioTheme>, key = "") =>
    edit((d) => {
      if (d.theme) Object.assign(d.theme, patch, { preset: patch.preset ?? d.theme.preset });
    }, key);

  const applyTemplate = (template: StudioTemplate) => {
    edit((d) => {
      d.theme = { ...structuredClone(template.theme), preset: template.id };
      // Fresh ids so a template can be applied twice without clashing.
      d.sections = template.sections.map((s) => ({ ...structuredClone(s), id: crypto.randomUUID() }));
    });
    notify.success(st("templateApplied", { name: template.name }));
  };

  return {
    query,
    layout,
    edit,
    setTheme,
    applyTemplate,
    undo,
    redo,
    canUndo: () => past().length > 0,
    canRedo: () => future().length > 0,
    saveState,
    previewNonce,
    meta,
    busy,
    publish: () => run(() => api.studio.publish(), st("published")),
    restore: (v: number) => {
      scheduleSave.cancel();
      setSaveState("idle");
      return run(() => api.studio.restore(v), st("restored")).then(() => {
        setPast([]);
        setFuture([]);
      });
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;
