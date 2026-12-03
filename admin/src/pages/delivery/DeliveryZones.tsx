import { createEffect, For, Show } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { api } from "~/api/client";
import type { DeliveryZone } from "~/api/types";
import { createAction } from "~/lib/action";
import { createLoader } from "~/lib/query";
import { GOVERNORATES } from "~/lib/governorates";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Card, PageHeader } from "~/components/ui/Card";
import { MoneyInput } from "~/components/ui/MoneyInput";
import { QueryView } from "~/components/ui/QueryView";
import { Switch } from "~/components/ui/Switch";

type Row = { governorate: string; fee: number | null; active: boolean };

/** Server list in canonical governorate order (the API covers all 19). */
function normalize(zones: DeliveryZone[]): Row[] {
  const byName = new Map(zones.map((z) => [z.governorate, z]));
  const known = GOVERNORATES.map((g) => byName.get(g) ?? { governorate: g, fee: 0, active: false });
  const extra = zones.filter((z) => !(GOVERNORATES as readonly string[]).includes(z.governorate));
  return [...known, ...extra].map((z) => ({ ...z }));
}

export default function DeliveryZones() {
  const query = createLoader(() => api.deliveryZones.list());
  const [rows, setRows] = createStore<Row[]>([]);

  createEffect(() => {
    const data = query.data();
    if (data) setRows(reconcile(normalize(data)));
  });

  const original = () => (query.data() ? normalize(query.data()!) : []);
  const dirty = () => JSON.stringify(rows) !== JSON.stringify(original());
  const invalid = () => rows.some((r) => r.fee === null);

  const save = createAction(
    () => api.deliveryZones.save(rows.map((r) => ({ governorate: r.governorate, fee: r.fee ?? 0, active: r.active }))),
    { success: () => t("delivery.saved"), onSuccess: (zones) => query.mutate(zones) },
  );

  return (
    <>
      <PageHeader
        title={t("delivery.title")}
        description={t("delivery.subtitle")}
        actions={
          <Button variant="primary" disabled={!dirty() || invalid()} loading={save.pending()} onClick={() => void save.run()}>
            {t("common.save")}
          </Button>
        }
      />
      <Card padded={false}>
        <QueryView query={query}>
          {() => (
            <>
              <Show when={dirty()}>
                <p class="border-b border-border bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{t("common.unsaved")}</p>
              </Show>
              <div class="hidden grid-cols-[1fr_220px_120px] gap-4 border-b border-border px-4 py-3 text-xs font-medium text-muted md:grid">
                <span>{t("orders.governorate")}</span>
                <span>{t("delivery.fee")}</span>
                <span>{t("delivery.enabled")}</span>
              </div>
              <ul class="divide-y divide-border">
                <For each={rows}>
                  {(row, i) => (
                    <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[1fr_220px_120px]">
                      <span class="font-medium">{row.governorate}</span>
                      <div class="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
                        <MoneyInput
                          aria-label={`${t("delivery.fee")} — ${row.governorate}`}
                          currency={storeCurrency()}
                          value={row.fee}
                          onChange={(fee) => setRows(i(), "fee", fee)}
                          error={row.fee === null && t("common.required")}
                        />
                      </div>
                      <Switch aria-label={`${t("delivery.enabled")} — ${row.governorate}`} checked={row.active} onChange={(v) => setRows(i(), "active", v)} />
                    </li>
                  )}
                </For>
              </ul>
            </>
          )}
        </QueryView>
      </Card>
    </>
  );
}
