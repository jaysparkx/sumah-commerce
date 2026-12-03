import { Dialog } from "@kobalte/core/dialog";
import { useNavigate } from "@solidjs/router";
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { api } from "~/api/client";
import { debounce } from "~/lib/debounce";
import { formatMoney } from "~/lib/money";
import { t } from "~/i18n";
import { IconCustomers, IconOrders, IconProducts, IconSearch, IconSpinner } from "~/components/ui/icons";

interface Hit {
  id: string;
  group: "orders" | "products" | "customers";
  title: string;
  meta: string;
  href: string;
}

const [open, setOpen] = createSignal(false);
export const openPalette = () => setOpen(true);

const groupIcon = { orders: IconOrders, products: IconProducts, customers: IconCustomers };
const groupLabel = { orders: "nav.orders", products: "nav.products", customers: "nav.customers" } as const;

async function search(q: string): Promise<Hit[]> {
  const [orders, products, customers] = await Promise.allSettled([
    api.orders.list({ q, pageSize: 5 }),
    api.products.list({ q, pageSize: 5 }),
    api.customers.list({ q, pageSize: 5 }),
  ]);
  const hits: Hit[] = [];
  if (orders.status === "fulfilled")
    for (const o of orders.value.items)
      hits.push({ id: o.id, group: "orders", title: `#${o.number} · ${o.customerName}`, meta: formatMoney(o.total, o.currency), href: `/orders?id=${o.id}` });
  if (products.status === "fulfilled")
    for (const p of products.value.items)
      hits.push({ id: p.id, group: "products", title: p.title, meta: formatMoney(p.priceMin, p.currency), href: `/products/${p.id}` });
  if (customers.status === "fulfilled")
    for (const c of customers.value.items)
      hits.push({ id: c.id, group: "customers", title: c.name, meta: c.phone, href: `/customers?id=${c.id}` });
  return hits;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal("");
  const [hits, setHits] = createSignal<Hit[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [active, setActive] = createSignal(0);
  let seq = 0;

  const run = debounce(async (q: string) => {
    const id = ++seq;
    if (!q.trim()) {
      setHits([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    const result = await search(q.trim());
    if (id !== seq) return;
    setHits(result);
    setActive(0);
    setBusy(false);
  }, 250);

  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    setOpen(false);
    navigate(hit.href);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(hits().length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(hits()[active()]);
    }
  };

  onMount(() => {
    const onGlobal = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onGlobal);
    onCleanup(() => window.removeEventListener("keydown", onGlobal));
  });

  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) {
      setQuery("");
      setHits([]);
    }
  };

  return (
    <Dialog open={open()} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay class="anim-overlay fixed inset-0 z-40 bg-slate-950/40" />
        <div class="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[12vh]">
          <Dialog.Content class="anim-pop w-full max-w-xl overflow-hidden rounded-card border border-border bg-surface shadow-pop outline-none">
            <Dialog.Title class="sr-only">{t("top.search")}</Dialog.Title>
            <div class="flex items-center gap-3 border-b border-border px-4">
              <IconSearch class="size-5 text-muted" aria-hidden="true" />
              <input
                type="search"
                autofocus
                value={query()}
                placeholder={t("top.searchHint")}
                class="h-14 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
                role="combobox"
                aria-expanded={hits().length > 0}
                aria-controls="palette-results"
                aria-activedescendant={hits()[active()] ? `hit-${active()}` : undefined}
                onInput={(e) => {
                  setQuery(e.currentTarget.value);
                  run(e.currentTarget.value);
                }}
                onKeyDown={onKey}
              />
              <Show when={busy()}>
                <IconSpinner class="size-4 animate-spin text-muted" aria-hidden="true" />
              </Show>
            </div>
            <ul id="palette-results" role="listbox" class="max-h-[50vh] overflow-y-auto p-2">
              <For each={hits()}>
                {(hit, i) => {
                  const Icon = groupIcon[hit.group];
                  return (
                    <>
                      <Show when={i() === 0 || hits()[i() - 1].group !== hit.group}>
                        <li role="presentation" class="px-3 pt-2 pb-1 text-xs font-medium text-muted">
                          {t(groupLabel[hit.group])}
                        </li>
                      </Show>
                      <li
                        id={`hit-${i()}`}
                        role="option"
                        aria-selected={active() === i()}
                        class="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 aria-selected:bg-surface-2"
                        onMouseMove={() => setActive(i())}
                        onClick={() => go(hit)}
                      >
                        <Icon class="size-4 shrink-0 text-muted" />
                        <span class="flex-1 truncate text-sm">{hit.title}</span>
                        <span class="text-xs text-muted tabular-nums">{hit.meta}</span>
                      </li>
                    </>
                  );
                }}
              </For>
              <Show when={query().trim() && !busy() && hits().length === 0}>
                <li class="px-3 py-8 text-center text-sm text-muted">{t("top.noResults")}</li>
              </Show>
            </ul>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog>
  );
}
