import { useNavigate } from "@solidjs/router";
import { createSignal, For, Show, type Component } from "solid-js";
import type { Role } from "~/api/types";
import { can } from "~/lib/session";
import { t, type DictKey } from "~/i18n";
import { Sheet } from "~/components/ui/Sheet";
import {
  IconBell,
  IconHome,
  IconInventory,
  IconMore,
  IconOrders,
  IconPlus,
  IconProducts,
  IconWallet,
} from "~/components/ui/icons";
import { NavLink, NavList, navActiveClass, navLinkClass } from "./Sidebar";

interface QuickAction {
  label: DictKey;
  href: string;
  icon: Component<{ class?: string }>;
  min: Role;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: "nav.newOrder", href: "/orders/new", icon: IconOrders, min: "sales" },
  { label: "nav.newProduct", href: "/products/new", icon: IconProducts, min: "manager" },
  { label: "nav.adjustStock", href: "/inventory", icon: IconInventory, min: "manager" },
  { label: "nav.newExpense", href: "/expenses?new=1", icon: IconWallet, min: "manager" },
];

const tabClass =
  "flex flex-1 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium text-muted transition-colors";

/** Mobile-only 5-item tab bar: Home, Orders, +, Products, More. */
export function BottomBar() {
  const navigate = useNavigate();
  const [quickOpen, setQuickOpen] = createSignal(false);
  const [moreOpen, setMoreOpen] = createSignal(false);

  return (
    <>
      <nav
        aria-label={t("nav.mainMenu")}
        class="pb-safe fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface/95 backdrop-blur md:hidden"
      >
        <NavLink href="/" end class={tabClass} activeClass="!text-primary">
          <IconHome class="size-5" />
          {t("nav.home")}
        </NavLink>
        <NavLink href="/orders" class={tabClass} activeClass="!text-primary">
          <IconOrders class="size-5" />
          {t("nav.orders")}
        </NavLink>
        <div class="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            class="-mt-5 grid size-14 place-items-center rounded-full bg-primary text-primary-fg shadow-pop ring-4 ring-bg"
            aria-label={t("nav.quickActions")}
          >
            <IconPlus class="size-6" />
          </button>
        </div>
        <NavLink href="/products" class={tabClass} activeClass="!text-primary">
          <IconProducts class="size-5" />
          {t("nav.products")}
        </NavLink>
        <button type="button" class={tabClass} onClick={() => setMoreOpen(true)}>
          <IconMore class="size-5" />
          {t("nav.more")}
        </button>
      </nav>

      <Sheet open={quickOpen()} onOpenChange={setQuickOpen} title={t("nav.quickActions")}>
        <ul class="grid grid-cols-2 gap-3">
          <For each={QUICK_ACTIONS.filter((a) => can(a.min))}>
            {(action) => (
              <li>
                <button
                  type="button"
                  class="flex w-full flex-col items-center gap-2 rounded-card border border-border bg-surface-2 px-3 py-5 text-sm font-medium hover:border-border-strong"
                  onClick={() => {
                    setQuickOpen(false);
                    navigate(action.href);
                  }}
                >
                  <action.icon class="size-6 text-primary" />
                  {t(action.label)}
                </button>
              </li>
            )}
          </For>
        </ul>
      </Sheet>

      <Sheet open={moreOpen()} onOpenChange={setMoreOpen} title={t("nav.more")}>
        <NavList onNavigate={() => setMoreOpen(false)} />
        <Show when={can("sales")}>
          <NavLink href="/notifications" class={`${navLinkClass} mt-4`} activeClass={navActiveClass} onClick={() => setMoreOpen(false)}>
            <IconBell class="size-[18px]" />
            {t("nav.notifications")}
          </NavLink>
        </Show>
      </Sheet>
    </>
  );
}
