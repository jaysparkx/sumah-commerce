import { For } from "solid-js";
import type { OrderStatus } from "~/api/types";
import { dir, t } from "~/i18n";
import { Avatar } from "~/components/ui/Avatar";
import { StatusPill } from "~/components/ui/StatusPill";
import { IconCustomers, IconDashboard, IconInventory, IconOrders, IconProducts, IconTruck } from "~/components/ui/icons";
import { ShieldIcon } from "~/components/layout/Logo";

/** Illustrative sample rows for the decorative preview (not real data). */
const ROWS: { n: number; name: string; gov: string; status: OrderStatus }[] = [
  { n: 1042, name: "زينب علي", gov: "بغداد", status: "delivered" },
  { n: 1041, name: "أحمد كريم", gov: "البصرة", status: "out_for_delivery" },
  { n: 1040, name: "سارة حسن", gov: "أربيل", status: "preparing" },
  { n: 1039, name: "علي جواد", gov: "النجف", status: "confirmed" },
  { n: 1038, name: "مريم سعد", gov: "بابل", status: "pending" },
  { n: 1037, name: "حسين ماجد", gov: "كربلاء", status: "delivered" },
  { n: 1036, name: "نور عباس", gov: "ديالى", status: "returned" },
];

const NAV = [IconDashboard, IconOrders, IconProducts, IconInventory, IconCustomers];

/** Tilted mini-dashboard built from real DOM (mini sidebar, orders table, fulfillment card). */
export function LoginPreview() {
  const tilt = () =>
    dir() === "rtl"
      ? "perspective(1800px) rotateY(16deg) rotateX(8deg) rotateZ(4deg)"
      : "perspective(1800px) rotateY(-16deg) rotateX(8deg) rotateZ(-4deg)";
  return (
    <div class="pointer-events-none relative w-[760px] select-none" style={{ transform: tilt() }} aria-hidden="true">
      <div class="flex overflow-hidden rounded-[22px] bg-surface shadow-pop ring-1 ring-border">
        <div class="w-44 shrink-0 space-y-1 border-e border-border p-4">
          <div class="mb-4 flex items-center gap-2">
            <ShieldIcon class="size-7 rounded-lg" />
            <span class="text-sm font-bold">SUMAH</span>
          </div>
          <For each={NAV}>
            {(Icon, i) => (
              <div class={`flex h-8 items-center gap-2 rounded-full px-3 text-xs ${i() === 1 ? "bg-ink" : "text-muted"}`}>
                <Icon class="size-3.5" />
                <span class="h-1.5 w-14 rounded-full bg-current opacity-40" />
              </div>
            )}
          </For>
        </div>
        <div class="min-w-0 flex-1 p-4">
          <p class="mb-3 text-sm font-bold">{t("orders.title")}</p>
          <div class="mb-3 flex gap-1.5">
            <span class="rounded-full bg-ink px-3 py-1 text-[11px]">{t("common.all")}</span>
            <For each={["pending", "preparing", "delivered"] as OrderStatus[]}>
              {(s) => <span class="rounded-full px-3 py-1 text-[11px] text-muted ring-1 ring-border">{t(`status.${s}`)}</span>}
            </For>
          </div>
          <div class="rounded-xl bg-surface-2 px-3 py-2 text-[11px] text-muted">{t("orders.customer")}</div>
          <For each={ROWS}>
            {(row) => (
              <div class="flex items-center gap-2.5 border-b border-border px-3 py-2 text-xs last:border-0">
                <Avatar name={row.name} class="size-6 text-[10px]" />
                <span class="flex-1 truncate font-medium">{row.name}</span>
                <span class="w-12 text-muted">#{row.n}</span>
                <span class="w-14 truncate text-muted">{row.gov}</span>
                <StatusPill status={row.status} />
              </div>
            )}
          </For>
        </div>
      </div>
      <div class="absolute -bottom-16 start-[-48px] w-[520px] rounded-[20px] bg-surface p-4 shadow-pop ring-1 ring-border">
        <div class="flex items-center gap-3">
          <span class="grid size-10 place-items-center rounded-2xl bg-surface-2">
            <IconTruck class="size-5 text-emerald-600" />
          </span>
          <div>
            <p class="text-[11px] font-bold text-emerald-600">{t("status.out_for_delivery")}</p>
            <p class="text-sm font-bold">{t("tracker.out_for_delivery")}</p>
          </div>
        </div>
        <div class="mt-4 flex items-center">
          <For each={[0, 1, 2, 3, 4, 5]}>
            {(i) => (
              <>
                {i > 0 && <span class={`h-1 flex-1 rounded-full ${i <= 4 ? "bg-emerald" : "bg-border"}`} />}
                <span class={`size-4 rounded-full ring-4 ring-surface ${i <= 4 ? "bg-emerald" : "bg-border"}`} />
              </>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
