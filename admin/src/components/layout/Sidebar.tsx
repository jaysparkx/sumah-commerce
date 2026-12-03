import { A, useLocation } from "@solidjs/router";
import { For, Show, type ParentProps } from "solid-js";
import { can } from "~/lib/session";
import { t } from "~/i18n";
import { me } from "~/lib/session";
import { setTheme, theme, type Theme } from "~/lib/theme";
import { IconExternal, IconMoon, IconSun } from "~/components/ui/icons";
import { Logo } from "./Logo";
import { NAV } from "./nav";

export const navLinkClass =
  "flex h-[38px] items-center gap-3 rounded-full px-4 text-[15px] text-muted transition-colors hover:bg-surface-2 hover:text-text";
/** Active item: solid ink pill (near-black → navy; light in dark mode). */
export const navActiveClass = "bg-ink !text-ink-fg font-medium shadow-card";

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
    <nav aria-label={t("nav.mainMenu")} class="space-y-4">
      <For each={NAV}>
        {(group) => {
          const items = () => group.items.filter((item) => can(item.min));
          return (
            <Show when={items().length > 0}>
              <div>
                <Show when={group.label}>
                  {(label) => <p class="mb-2 px-4 text-[11px] font-medium tracking-wide text-muted/70">{t(label())}</p>}
                </Show>
                <ul class="space-y-0.5">
                  <For each={items()}>
                    {(item) => (
                      <li>
                        <NavLink href={item.href} end={item.end} class={navLinkClass} activeClass={navActiveClass} onClick={() => props.onNavigate?.()}>
                          <item.icon class="size-[18px] shrink-0 stroke-[1.6]" />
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

/** Dark gradient card linking to the live storefront. */
function StoreCard() {
  return (
    <div class="relative overflow-hidden rounded-[20px] bg-[radial-gradient(120%_90%_at_100%_0%,#1d3b6e_0%,#0b1220_55%,#05080f_100%)] p-4 text-white">
      <div class="pointer-events-none absolute -end-10 -bottom-12 size-40 rounded-full bg-emerald-400/15 blur-2xl" aria-hidden="true" />
      <p class="relative text-lg font-bold">{t("sidebar.storeTitle")}</p>
      <p class="relative mt-1.5 text-[13px] leading-relaxed text-white/70 [@media(max-height:900px)]:hidden">{t("sidebar.storeBody")}</p>
      <a
        href={me()?.store.storefrontUrl ?? "/"}
        target="_blank"
        rel="noopener"
        class="relative mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-[#0b1220] hover:bg-white/90"
      >
        {t("top.viewStore")}
        <IconExternal class="size-3.5" aria-hidden="true" />
      </a>
    </div>
  );
}

/** Segmented Light / Dark switch. */
export function ThemeSwitch() {
  const option = (value: Theme, label: string, Icon: typeof IconSun) => (
    <button
      type="button"
      aria-pressed={theme() === value}
      onClick={() => setTheme(value)}
      class="flex h-10 flex-1 items-center justify-center gap-2 rounded-full text-sm text-muted transition-colors aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:text-text aria-pressed:shadow-card"
    >
      <Icon class="size-4" aria-hidden="true" />
      {label}
    </button>
  );
  return (
    <div class="flex gap-1 rounded-full bg-surface-2 p-1" role="group" aria-label={t("top.theme")}>
      {option("light", t("top.light"), IconSun)}
      {option("dark", t("top.dark"), IconMoon)}
    </div>
  );
}

export function Sidebar() {
  return (
    <aside class="sticky top-0 hidden h-dvh w-[272px] shrink-0 flex-col bg-surface md:flex">
      <div class="px-6 pt-6 pb-4">
        <A href="/" aria-label={t("nav.dashboard")}>
          <Logo class="h-10 w-auto" />
        </A>
        <p class="mt-3 flex items-center gap-2 truncate text-sm text-muted">
          <span class="size-2 shrink-0 rounded-full bg-emerald" aria-hidden="true" />
          {me()?.store.name}
        </p>
      </div>
      <div class="flex-1 overflow-y-auto px-4 pt-2 pb-6">
        <NavList />
      </div>
      <div class="space-y-3 p-4">
        <StoreCard />
        <ThemeSwitch />
      </div>
    </aside>
  );
}
