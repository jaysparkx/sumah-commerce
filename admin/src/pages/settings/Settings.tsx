import { createEffect, Show } from "solid-js";
import { createStore, reconcile, unwrap } from "solid-js/store";
import { api } from "~/api/client";
import type { Currency, StoreSettings } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader } from "~/lib/query";
import { isHexColor } from "~/lib/contrast";
import { t } from "~/i18n";
import { Button, LinkButton } from "~/components/ui/Button";
import { Card, CardHeader, PageHeader } from "~/components/ui/Card";
import { ImageField } from "~/components/ui/ImageUploader";
import { Input, Textarea } from "~/components/ui/Input";
import { QueryView } from "~/components/ui/QueryView";
import { Select } from "~/components/ui/Select";
import { Switch } from "~/components/ui/Switch";
import { IconPalette } from "~/components/ui/icons";

export default function Settings() {
  const query = createLoader(() => api.settings.get());
  const [s, setS] = createStore<StoreSettings>({} as StoreSettings);

  createEffect(() => {
    const data = query.data();
    if (data) setS(reconcile(structuredClone(data)));
  });

  const dirty = () => !!query.data() && JSON.stringify(unwrap(s)) !== JSON.stringify(query.data());
  const valid = () =>
    !!s.name?.trim() && [s.theme?.primary, s.theme?.accent, s.theme?.background, s.theme?.foreground].every((c) => c && isHexColor(c));

  const save = createAction(() => api.settings.save(structuredClone(unwrap(s))), {
    success: () => t("common.saved"),
    onSuccess: (saved) => query.mutate(saved),
  });

  return (
    <>
      <PageHeader
        title={t("settings.title")}
        actions={
          <Button variant="primary" disabled={!dirty() || !valid()} loading={save.pending()} onClick={() => void save.run()}>
            {t("common.save")}
          </Button>
        }
      />
      <QueryView query={query}>
        {() => (
          <Show when={s.theme}>
            <div class="space-y-5">
              <Card>
                <CardHeader title={t("settings.store")} />
                <div class="grid gap-4 md:grid-cols-2">
                  <Input label={t("settings.storeName")} required value={s.name} onInput={(e) => setS("name", e.currentTarget.value)} error={!s.name.trim() && t("common.required")} />
                  <Input label={t("settings.tagline")} value={s.tagline} onInput={(e) => setS("tagline", e.currentTarget.value)} />
                  <Textarea wrapperClass="md:col-span-2" label={t("settings.description")} value={s.description} onInput={(e) => setS("description", e.currentTarget.value)} />
                  <Input label={t("common.phone")} type="tel" dir="ltr" value={s.phone} onInput={(e) => setS("phone", e.currentTarget.value)} />
                  <Input label={t("settings.whatsapp")} type="tel" dir="ltr" value={s.whatsapp} onInput={(e) => setS("whatsapp", e.currentTarget.value)} />
                  <Input label={t("settings.email")} type="email" dir="ltr" value={s.email} onInput={(e) => setS("email", e.currentTarget.value)} />
                  <Input label={t("settings.address")} value={s.address} onInput={(e) => setS("address", e.currentTarget.value)} />
                  <Select
                    label={t("settings.currency")}
                    hint={t("settings.currencyHint")}
                    value={s.currency}
                    onChange={(v) => setS("currency", v as Currency)}
                    options={[
                      { value: "IQD", label: "IQD — دينار عراقي" },
                      { value: "USD", label: "USD — US Dollar" },
                    ]}
                  />
                  <ImageField label={t("settings.logo")} value={s.logoUrl} onChange={(url) => setS("logoUrl", url)} />
                </div>
              </Card>
              <Card>
                <div class="flex flex-wrap items-center gap-4">
                  <span class="grid size-12 place-items-center rounded-2xl bg-surface-2">
                    <IconPalette class="size-6" aria-hidden="true" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="font-bold">{t("settings.theme")}</p>
                    <p class="text-sm text-muted">{t("settings.themeMoved")}</p>
                  </div>
                  <LinkButton href="/studio?tab=design" variant="primary">
                    {t("settings.openStudio")}
                  </LinkButton>
                </div>
              </Card>
              <div class="grid gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader title={t("settings.orders")} />
                  <div class="space-y-4">
                    <Switch class="w-full" label={t("settings.acceptingOrders")} checked={s.acceptingOrders} onChange={(v) => setS("acceptingOrders", v)} />
                    <Switch class="w-full" label={t("settings.eway")} description={t("settings.ewayHint")} checked={s.eway?.enabled ?? false} onChange={(v) => setS("eway", { enabled: v })} />
                    <Input
                      label={t("settings.dailyCap")}
                      hint={t("settings.dailyCapHint")}
                      type="number"
                      min="1"
                      inputMode="numeric"
                      value={s.dailyOrderCap ?? ""}
                      onInput={(e) => setS("dailyOrderCap", e.currentTarget.value === "" ? null : Math.max(1, Math.trunc(Number(e.currentTarget.value))))}
                    />
                  </div>
                </Card>
                <Card>
                  <CardHeader title={t("settings.announcement")} />
                  <div class="space-y-4">
                    <Switch class="w-full" label={t("settings.announcementEnabled")} checked={s.announcement.enabled} onChange={(v) => setS("announcement", "enabled", v)} />
                    <Input aria-label={t("settings.announcement")} value={s.announcement.text} onInput={(e) => setS("announcement", "text", e.currentTarget.value)} />
                  </div>
                </Card>
              </div>
              <Card>
                <CardHeader title={t("settings.socials")} />
                <div class="grid gap-4 md:grid-cols-3">
                  <Input label="Instagram" dir="ltr" value={s.socials.instagram} onInput={(e) => setS("socials", "instagram", e.currentTarget.value)} />
                  <Input label="Facebook" dir="ltr" value={s.socials.facebook} onInput={(e) => setS("socials", "facebook", e.currentTarget.value)} />
                  <Input label="TikTok" dir="ltr" value={s.socials.tiktok} onInput={(e) => setS("socials", "tiktok", e.currentTarget.value)} />
                </div>
              </Card>
            </div>
          </Show>
        )}
      </QueryView>
    </>
  );
}
