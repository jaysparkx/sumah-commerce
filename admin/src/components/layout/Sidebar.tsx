import { A, useLocation } from "@solidjs/router";
import { For, Show, type ParentProps } from "solid-js";
import { can } from "~/lib/session";
import { t } from "~/i18n";
import { Logo } from "./Logo";
import { NAV } from "./nav";

export const navLinkClass =
  "flex h-9 items-center gap-3 rounded-control px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-text";
export const navActiveClass = "bg-primary/10 !text-primary dark:bg-primary/15";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const trimSlash = (p: string) => p.replace(/\/+$/, "") || "/";

/**
 * Link with active state computed from the location (A's own check misses the
 * trailing slash of /admin/). The router intercepts clicks on same-origin anchors.
 */
export function NavLink(props: ParentProps<{ href: string; end?: boolean; class: string; activeClass: string; onClick?: () => void }>) {
  const location = useLocation();
  // useHref does not apply the router base for these paths, so prefix it explicitly
  // (keeps middle-click / open-in-new-tab on the admin, not the storefront).
  const href = () => `${BASE}${props.href === "/" ? "/" : props.href}`;
  const active = () => {
    const raw = trimSlash(location.pathname);
    const current = raw.startsWith(BASE) ? trimSlash(raw.slice(BASE.length)) : raw;
    const target = trimSlash(props.href);
    return props.end ? current === target : current === target || current.startsWith(`${target}/`);
  };
  return (
    <a href={href()} class={`${props.class} ${active() ? props.activeClass : ""}`} aria-current={active() ? "page" : undefined} onClick={() => props.onClick?.()}>
      {props.children}
    </a>
  );
}

/** Grouped, role-filtered navigation. Rendered at the inline start (right in RTL). */
export function NavList(props: { onNavigate?: () => void }) {
  return (
    <nav aria-label={t("nav.mainMenu")} class="space-y-5">
      <For each={NAV}>
        {(group) => {
          const items = () => group.items.filter((item) => can(item.min));
          return (
            <Show when={items().length > 0}>
              <div>
                <Show when={group.label}>
                  {(label) => <p class="mb-1.5 px-3 text-xs font-medium text-muted/80">{t(label())}</p>}
                </Show>
                <ul class="space-y-0.5">
                  <For each={items()}>
                    {(item) => (
                      <li>
                        <NavLink href={item.href} end={item.end} class={navLinkClass} activeClass={navActiveClass} onClick={() => props.onNavigate?.()}>
                          <item.icon class="size-[18px] shrink-0" />
                          {t(item.label)}
                        </NavLink>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            </Show>
          );
        }}
      </For>
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-border bg-surface md:flex">
      <div class="flex h-16 items-center px-5">
        <A href="/" aria-label={t("nav.dashboard")}>
          <Logo />
        </A>
      </div>
      <div class="flex-1 overflow-y-auto px-3 pt-2 pb-6">
        <NavList />
      </div>
    </aside>
  );
}
