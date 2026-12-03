import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import { notify } from "./Toast";
import { toApiError } from "~/lib/query";
import { t } from "~/i18n";
import { Button } from "./Button";
import { MediaLibrary } from "./MediaLibrary";
import { IconChevronEnd, IconChevronStart, IconImage, IconTrash, IconUpload } from "./icons";

const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

/** Validates and uploads files one by one; resolves with the uploaded URLs. */
async function uploadFiles(files: FileList | File[]): Promise<string[]> {
  const urls: string[] = [];
  for (const file of Array.from(files)) {
    if (!ACCEPT.includes(file.type)) {
      notify.error(t("images.badType"));
      continue;
    }
    if (file.size > MAX_BYTES) {
      notify.error(t("images.tooLarge"));
      continue;
    }
    try {
      urls.push((await api.media.upload(file)).url);
    } catch (e) {
      notify.error(toApiError(e).message);
    }
  }
  return urls;
}

function UploadButton(props: { multiple?: boolean; disabled?: boolean; onUploaded: (urls: string[]) => void }) {
  const [busy, setBusy] = createSignal(false);
  let input!: HTMLInputElement;
  const onChange = async () => {
    if (!input.files?.length) return;
    setBusy(true);
    const urls = await uploadFiles(input.files);
    setBusy(false);
    input.value = "";
    if (urls.length) props.onUploaded(urls);
  };
  return (
    <>
      <input ref={input} type="file" accept={ACCEPT.join(",")} multiple={props.multiple} class="sr-only" tabIndex={-1} onChange={onChange} />
      <Button size="sm" loading={busy()} disabled={props.disabled} onClick={() => input.click()}>
        <IconUpload class="size-4" aria-hidden="true" />
        {busy() ? t("images.uploading") : t("images.upload")}
      </Button>
    </>
  );
}

/** Ordered image list with upload, library pick, reorder and remove. */
export function ImageUploader(props: { value: string[]; onChange: (urls: string[]) => void; disabled?: boolean }) {
  const [libraryOpen, setLibraryOpen] = createSignal(false);
  const move = (index: number, delta: number) => {
    const next = [...props.value];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    props.onChange(next);
  };
  return (
    <div class="space-y-3">
      <Show when={props.value.length > 0}>
        <ul class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          <For each={props.value}>
            {(url, i) => (
              <li class="group relative aspect-square overflow-hidden rounded-xl border border-border bg-surface-2">
                <img src={url} alt="" class="size-full object-cover" />
                <Show when={i() === 0}>
                  <span class="absolute start-1.5 top-1.5 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-fg">
                    {t("images.cover")}
                  </span>
                </Show>
                <Show when={!props.disabled}>
                  <div class="absolute inset-x-1.5 bottom-1.5 flex justify-between gap-1">
                    <div class="flex gap-1">
                      <button type="button" class="grid size-7 place-items-center rounded-md bg-surface/90 text-text shadow disabled:opacity-40" disabled={i() === 0} onClick={() => move(i(), -1)} aria-label={t("common.moveUp")}>
                        <IconChevronStart class="size-4 ltr:rotate-180" />
                      </button>
                      <button type="button" class="grid size-7 place-items-center rounded-md bg-surface/90 text-text shadow disabled:opacity-40" disabled={i() === props.value.length - 1} onClick={() => move(i(), 1)} aria-label={t("common.moveDown")}>
                        <IconChevronEnd class="size-4 ltr:rotate-180" />
                      </button>
                    </div>
                    <button type="button" class="grid size-7 place-items-center rounded-md bg-surface/90 text-danger shadow" onClick={() => props.onChange(props.value.filter((_, j) => j !== i()))} aria-label={t("common.remove")}>
                      <IconTrash class="size-4" />
                    </button>
                  </div>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={!props.disabled}>
        <div class="flex flex-wrap items-center gap-2">
          <UploadButton multiple onUploaded={(urls) => props.onChange([...props.value, ...urls])} />
          <Button size="sm" variant="ghost" onClick={() => setLibraryOpen(true)}>
            <IconImage class="size-4" aria-hidden="true" />
            {t("images.library")}
          </Button>
          <span class="text-xs text-muted">{t("images.hint")}</span>
        </div>
        <MediaLibrary open={libraryOpen()} onOpenChange={setLibraryOpen} onPick={(url) => props.onChange([...props.value, url])} />
      </Show>
    </div>
  );
}

/** Single image field (logo, section images). Empty string / null means no image. */
export function ImageField(props: { label: string; value: string | null; onChange: (url: string | null) => void; disabled?: boolean }) {
  const [libraryOpen, setLibraryOpen] = createSignal(false);
  return (
    <div class="flex flex-col gap-1.5">
      <span class="text-sm font-medium text-text">{props.label}</span>
      <div class="flex items-center gap-3">
        <div class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-2">
          <Show when={props.value} fallback={<IconImage class="size-6 text-muted" aria-hidden="true" />}>
            {(src) => <img src={src()} alt="" class="size-full object-contain" />}
          </Show>
        </div>
        <Show when={!props.disabled}>
          <div class="flex flex-wrap gap-2">
            <UploadButton onUploaded={(urls) => props.onChange(urls[0])} />
            <Button size="sm" variant="ghost" onClick={() => setLibraryOpen(true)}>
              {t("images.library")}
            </Button>
            <Show when={props.value}>
              <Button size="sm" variant="ghost" class="text-danger" onClick={() => props.onChange(null)}>
                {t("common.remove")}
              </Button>
            </Show>
          </div>
        </Show>
      </div>
      <MediaLibrary open={libraryOpen()} onOpenChange={setLibraryOpen} onPick={(url) => props.onChange(url)} />
    </div>
  );
}
