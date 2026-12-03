import { Show } from "solid-js";
import { formatNumber } from "~/lib/format";
import { t } from "~/i18n";
import { Button } from "./Button";
import { IconChevronEnd, IconChevronStart } from "./icons";

export function Pagination(props: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = () => Math.max(1, Math.ceil(props.total / props.pageSize));
  const from = () => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1);
  const to = () => Math.min(props.total, props.page * props.pageSize);
  return (
    <Show when={props.total > 0}>
      <nav class="flex items-center justify-between gap-3 border-t border-border px-4 py-3" aria-label="pagination">
        <p class="text-sm text-muted tabular-nums">
          {t("pagination.summary", { from: formatNumber(from()), to: formatNumber(to()), total: formatNumber(props.total) })}
        </p>
        <div class="flex gap-2">
          <Button size="icon-sm" disabled={props.page <= 1} onClick={() => props.onPage(props.page - 1)} aria-label={t("pagination.prev")}>
            <IconChevronStart class="size-4 ltr:rotate-180" />
          </Button>
          <Button size="icon-sm" disabled={props.page >= pages()} onClick={() => props.onPage(props.page + 1)} aria-label={t("pagination.next")}>
            <IconChevronEnd class="size-4 ltr:rotate-180" />
          </Button>
        </div>
      </nav>
    </Show>
  );
}
