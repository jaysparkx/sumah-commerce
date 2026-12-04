import type { Component } from "solid-js";
import type { Role } from "~/api/types";
import type { DictKey } from "~/i18n";
import {
  IconCategories,
  IconCustomers,
  IconDashboard,
  IconInventory,
  IconOrders,
  IconProducts,
  IconPromotions,
  IconReports,
  IconSettings,
  IconStudio,
  IconTeam,
  IconHistory,
  IconTruck,
  IconWallet,
} from "~/components/ui/icons";

export interface NavItem {
  href: string;
  label: DictKey;
  icon: Component<{ class?: string }>;
  /** Lowest role that can open the page (see API.md roles). */
  min: Role;
  end?: boolean;
}

export interface NavGroup {
  label?: DictKey;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { items: [{ href: "/", label: "nav.dashboard", icon: IconDashboard, min: "sales", end: true }] },
  {
    label: "nav.group.sales",
    items: [
      { href: "/orders", label: "nav.orders", icon: IconOrders, min: "sales" },
      { href: "/customers", label: "nav.customers", icon: IconCustomers, min: "sales" },
      { href: "/promotions", label: "nav.promotions", icon: IconPromotions, min: "manager" },
    ],
  },
  {
    label: "nav.group.catalog",
    items: [
      { href: "/products", label: "nav.products", icon: IconProducts, min: "sales" },
      { href: "/categories", label: "nav.categories", icon: IconCategories, min: "sales" },
      { href: "/inventory", label: "nav.inventory", icon: IconInventory, min: "sales" },
    ],
  },
  {
    label: "nav.group.finance",
    items: [
      { href: "/expenses", label: "nav.expenses", icon: IconWallet, min: "manager" },
      { href: "/reports", label: "nav.reports", icon: IconReports, min: "manager" },
    ],
  },
  {
    label: "nav.group.store",
    items: [
      { href: "/studio", label: "nav.studio", icon: IconStudio, min: "manager" },
      { href: "/delivery", label: "nav.delivery", icon: IconTruck, min: "manager" },
      { href: "/team", label: "nav.team", icon: IconTeam, min: "manager" },
      { href: "/activity", label: "nav.activity", icon: IconHistory, min: "manager" },
      { href: "/settings", label: "nav.settings", icon: IconSettings, min: "manager" },
    ],
  },
];
