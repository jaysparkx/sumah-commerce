import type { RouteDefinition, RouteSectionProps } from "@solidjs/router";
import { lazy, Show, type Component } from "solid-js";
import type { Role } from "~/api/types";
import { can } from "~/lib/session";
import { t } from "~/i18n";
import { EmptyState } from "~/components/ui/EmptyState";
import { IconAlert } from "~/components/ui/icons";

/** Hides a page from roles below `min` (the server enforces the same rule). */
function guard(min: Role, Page: Component<RouteSectionProps>): Component<RouteSectionProps> {
  return (props) => (
    <Show when={can(min)} fallback={<EmptyState title={t("forbidden.title")} icon={<IconAlert class="size-7" />} />}>
      <Page {...props} />
    </Show>
  );
}

const page = (loader: () => Promise<{ default: Component<RouteSectionProps> }>) => lazy(loader);

const Dashboard = page(() => import("./pages/dashboard/Dashboard"));
const Orders = page(() => import("./pages/orders/OrdersList"));
const NewOrder = page(() => import("./pages/orders/NewOrder"));
const Products = page(() => import("./pages/products/ProductsList"));
const ProductEditor = page(() => import("./pages/products/ProductEditor"));
const Categories = page(() => import("./pages/categories/Categories"));
const Inventory = page(() => import("./pages/inventory/Inventory"));
const Customers = page(() => import("./pages/customers/Customers"));
const Promotions = page(() => import("./pages/promotions/Promotions"));
const Delivery = page(() => import("./pages/delivery/DeliveryZones"));
const Expenses = page(() => import("./pages/expenses/Expenses"));
const Activity = page(() => import("./pages/activity/Activity"));
const Reports = page(() => import("./pages/reports/Reports"));
const Notifications = page(() => import("./pages/notifications/Notifications"));
const Settings = page(() => import("./pages/settings/Settings"));
const Team = page(() => import("./pages/team/Team"));
const Studio = page(() => import("./pages/studio/Studio"));
const NotFound = page(() => import("./pages/NotFound"));

export const routes: RouteDefinition[] = [
  { path: "/login", component: lazy(() => import("./pages/login/Login")) },
  {
    path: "/",
    component: lazy(() => import("./components/layout/Shell")),
    children: [
      { path: "/", component: guard("sales", Dashboard) },
      { path: "/orders", component: guard("sales", Orders) },
      { path: "/orders/new", component: guard("sales", NewOrder) },
      { path: "/products", component: guard("sales", Products) },
      { path: "/products/:id", component: guard("sales", ProductEditor) },
      { path: "/categories", component: guard("sales", Categories) },
      { path: "/inventory", component: guard("sales", Inventory) },
      { path: "/customers", component: guard("sales", Customers) },
      { path: "/promotions", component: guard("manager", Promotions) },
      { path: "/delivery", component: guard("manager", Delivery) },
      { path: "/expenses", component: guard("manager", Expenses) },
      { path: "/activity", component: guard("manager", Activity) },
      { path: "/reports", component: guard("manager", Reports) },
      { path: "/notifications", component: guard("sales", Notifications) },
      { path: "/settings", component: guard("manager", Settings) },
      { path: "/team", component: guard("manager", Team) },
      { path: "/studio", component: guard("manager", Studio) },
      { path: "*404", component: NotFound },
    ],
  },
];
