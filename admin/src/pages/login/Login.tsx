import { useNavigate, useSearchParams } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import { api } from "~/api/client";
import { setMe } from "~/lib/session";
import { createAction } from "~/lib/action";
import { theme, toggleTheme } from "~/lib/theme";
import { t, toggleLocale } from "~/i18n";
import { Button, buttonClass } from "~/components/ui/Button";
import { Input } from "~/components/ui/Input";
import { IconLanguages, IconMoon, IconSun } from "~/components/ui/icons";
import { Logo } from "~/components/layout/Logo";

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
    <div class="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div class="fixed end-4 top-4 flex gap-1">
        <button type="button" class={buttonClass("ghost", "sm")} onClick={toggleLocale}>
          <IconLanguages class="size-4" aria-hidden="true" />
          {t("top.language")}
        </button>
        <button type="button" class={buttonClass("ghost", "icon-sm")} onClick={toggleTheme} aria-label={theme() === "dark" ? t("top.themeLight") : t("top.themeDark")}>
          {theme() === "dark" ? <IconSun class="size-4" /> : <IconMoon class="size-4" />}
        </button>
      </div>
      <div class="w-full max-w-sm">
        <div class="mb-8 flex justify-center">
          <Logo class="h-14 w-auto" />
        </div>
        <div class="rounded-card border border-border bg-surface p-6 shadow-card md:p-8">
          <h1 class="text-xl font-bold">{t("login.title")}</h1>
          <p class="mt-1 text-sm text-muted">{t("login.subtitle")}</p>
          <form class="mt-6 space-y-4" onSubmit={submit} novalidate>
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
            <Show when={login.error()}>
              <p class="rounded-control bg-red-50 px-3 py-2 text-sm text-danger dark:bg-red-500/10" role="alert">
                {login.error()?.message}
              </p>
            </Show>
            <Button type="submit" variant="primary" class="w-full" loading={login.pending()}>
              {t("login.submit")}
            </Button>
          </form>
          <div class="my-5 flex items-center gap-3 text-xs text-muted">
            <span class="h-px flex-1 bg-border" />
            {t("login.or")}
            <span class="h-px flex-1 bg-border" />
          </div>
          <a href={api.auth.demoUrl()} class={buttonClass("secondary", "md", "w-full")}>
            {t("login.demo")}
          </a>
        </div>
      </div>
    </div>
  );
}
