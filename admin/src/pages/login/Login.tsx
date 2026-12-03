import { useNavigate, useSearchParams } from "@solidjs/router";
import { createSignal, For, Show } from "solid-js";
import { api } from "~/api/client";
import { setMe } from "~/lib/session";
import { createAction } from "~/lib/action";
import { theme, toggleTheme } from "~/lib/theme";
import { t, toggleLocale, type DictKey } from "~/i18n";
import { Button, buttonClass } from "~/components/ui/Button";
import { Input } from "~/components/ui/Input";
import { IconChart, IconInfo, IconLanguages, IconMoon, IconOrders, IconSun, IconTruck } from "~/components/ui/icons";
import { Logo } from "~/components/layout/Logo";
import { LoginPreview } from "./LoginPreview";

const FEATURES: { icon: typeof IconOrders; title: DictKey; body: DictKey }[] = [
  { icon: IconOrders, title: "login.f1.title", body: "login.f1.body" },
  { icon: IconTruck, title: "login.f2.title", body: "login.f2.body" },
  { icon: IconChart, title: "login.f3.title", body: "login.f3.body" },
];

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [touched, setTouched] = createSignal(false);

  const login = createAction(() => api.auth.login({ username: username().trim(), password: password() }), {
    toastError: false,
    onSuccess: (me) => {
      setMe(me);
      const next = typeof params.next === "string" ? params.next : "";
      const base = import.meta.env.BASE_URL;
      // Only follow same-app redirects.
      const target = next.startsWith(base) ? `/${next.slice(base.length)}` : "/";
      navigate(target, { replace: true });
    },
  });

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!username().trim() || !password()) return;
    void login.run();
  };

  return (
    <div class="min-h-dvh bg-bg p-0 md:p-4">
      <div class="mx-auto flex min-h-dvh max-w-[1440px] overflow-hidden bg-surface md:min-h-[calc(100dvh-2rem)] md:rounded-[28px] md:shadow-card">
        <div class="flex w-full flex-col px-6 py-6 sm:px-10 lg:w-[540px] lg:shrink-0 lg:px-14 lg:py-10">
          <div class="flex items-center justify-between">
            <Logo class="h-10 w-auto" />
            <div class="flex gap-1">
              <button type="button" class={buttonClass("ghost", "sm")} onClick={toggleLocale}>
                <IconLanguages class="size-4" aria-hidden="true" />
                {t("top.language")}
              </button>
              <button type="button" class={buttonClass("ghost", "icon-sm")} onClick={toggleTheme} aria-label={theme() === "dark" ? t("top.themeLight") : t("top.themeDark")}>
                {theme() === "dark" ? <IconSun class="size-4" /> : <IconMoon class="size-4" />}
              </button>
            </div>
          </div>

          <div class="my-auto pt-10 pb-6">
            <h1 class="text-[28px] leading-tight font-bold tracking-tight md:text-[32px]">{t("login.welcome")}</h1>
            <p class="mt-3 text-[15px] leading-relaxed text-muted">{t("login.intro")}</p>

            <ul class="mt-8 space-y-5">
              <For each={FEATURES}>
                {(f) => (
                  <li class="flex gap-4">
                    <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-text">
                      <f.icon class="size-[18px]" />
                    </span>
                    <div>
                      <p class="text-[15px] font-bold">{t(f.title)}</p>
                      <p class="text-sm leading-relaxed text-muted">{t(f.body)}</p>
                    </div>
                  </li>
                )}
              </For>
            </ul>

            <form class="mt-9 space-y-4" onSubmit={submit} novalidate aria-label={t("login.title")}>
              <Input
                label={t("login.username")}
                autocomplete="username"
                dir="ltr"
                value={username()}
                onInput={(e) => setUsername(e.currentTarget.value)}
                error={touched() && !username().trim() && t("common.required")}
                required
              />
              <Input
                label={t("login.password")}
                type="password"
                autocomplete="current-password"
                dir="ltr"
                value={password()}
                onInput={(e) => setPassword(e.currentTarget.value)}
                error={touched() && !password() && t("common.required")}
                required
              />
              <Show
                when={login.error()}
                fallback={
                  <p class="flex items-start gap-2.5 rounded-xl border-s-4 border-link bg-sky-500/8 px-4 py-3 text-sm leading-relaxed text-text">
                    <IconInfo class="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />
                    {t("login.callout")}
                  </p>
                }
              >
                <p class="rounded-xl border-s-4 border-danger bg-rose-500/8 px-4 py-3 text-sm text-danger" role="alert">
                  {login.error()?.message}
                </p>
              </Show>
              <Button type="submit" variant="primary" class="h-12 w-full text-[15px]" loading={login.pending()}>
                {t("login.submit")}
              </Button>
              <a href={api.auth.demoUrl()} class={buttonClass("secondary", "md", "h-12 w-full")}>
                {t("login.demo")}
              </a>
            </form>
          </div>

          <p class="text-center text-xs text-muted">{t("login.footnote")}</p>
        </div>

        <div class="relative hidden flex-1 items-center justify-center overflow-hidden bg-surface-2 lg:flex">
          <div class="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_40%,color-mix(in_srgb,var(--emerald)_12%,transparent),transparent)]" aria-hidden="true" />
          <div class="translate-y-[-20px] scale-[0.82] xl:scale-95">
            <LoginPreview />
          </div>
        </div>
      </div>
    </div>
  );
}
