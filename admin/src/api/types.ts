// Types for SUMAH Commerce API v1 — mirrors docs/API.md exactly.
// Money is always an integer in minor units of `currency` (IQD has no minor unit, USD is cents).

export type Currency = "IQD" | "USD";
export type Role = "owner" | "manager" | "sales";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rejected"
  | "returned";
export type PaymentStatus = "unpaid" | "paid" | "refunded";
export type Channel = "web" | "staff";

export const ORDER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "rejected",
  "returned",
];

// ---------- Conventions ----------

export interface ApiErrorBody {
  error: { code: string; message: string; field?: string | null };
}

export interface Paged<T> {
  items: T[];
  total: number;
}

export interface PageQuery {
  page?: number;
  pageSize?: number;
}

// ---------- Auth ----------

export interface Me {
  user: { id: string; name: string; username: string };
  role: Role;
  store: {
    id: string;
    name: string;
    slug: string;
    hostname: string;
    currency: Currency;
    logoUrl: string | null;
    storefrontUrl: string;
  };
}

export interface LoginInput {
  username: string;
  password: string;
}

// ---------- Orders ----------

export interface OrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  customerName: string;
  phone: string;
  governorate: string;
  total: number;
  currency: Currency;
  itemCount: number;
  channel: Channel;
  createdAt: string;
}

export interface OrderLine {
  id: string;
  variantId: string | null;
  productTitle: string;
  variantTitle: string;
  sku: string;
  unitPrice: number;
  unitCost: number;
  quantity: number;
  lineTotal: number;
  image: string | null;
}

export type OrderEventKind = "created" | "status" | "edited" | "note";

export interface OrderEvent {
  id: string;
  kind: OrderEventKind;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  actorName: string;
  note: string;
  createdAt: string;
}

export interface Order extends OrderSummary {
  publicId: string;
  address: string;
  notes: string;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  promoCode: string | null;
  deliveryCost: number;
  extraCost: number;
  cogs: number;
  grossProfit: number;
  lines: OrderLine[];
  events: OrderEvent[];
  allowedTransitions: OrderStatus[];
  trackingUrl: string;
  whatsapp: { customer: string; courier: string };
  version: number;
  updatedAt: string;
}

export interface OrderListQuery extends PageQuery {
  status?: OrderStatus;
  q?: string;
  from?: string;
  to?: string;
  channel?: Channel;
}

export interface OrderListResponse extends Paged<OrderSummary> {
  statusCounts: Record<OrderStatus, number>;
}

export interface OrderLineInput {
  variantId: string;
  quantity: number;
}

export interface CreateOrderInput {
  customerName: string;
  phone: string;
  governorate: string;
  address: string;
  notes: string;
  lines: OrderLineInput[];
  promoCode?: string;
  deliveryFee?: number;
  idempotencyKey: string;
}

export interface TransitionInput {
  to: OrderStatus;
  note?: string;
  version: number;
}

export interface OrderPatch {
  address?: string;
  notes?: string;
  deliveryCost?: number;
  extraCost?: number;
  version: number;
}

// ---------- Catalog ----------

export type ProductStatus = "draft" | "active" | "archived";

export interface ProductOption {
  name: string;
  values: string[];
}

export interface Variant {
  id: string;
  sku: string;
  title: string;
  optionValues: string[];
  price: number;
  compareAtPrice: number | null;
  cost: number;
  available: number;
  lowStockThreshold: number;
  position: number;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  status: ProductStatus;
  categoryId: string | null;
  images: string[];
  options: ProductOption[];
  variants: Variant[];
  currency: Currency;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSummary {
  id: string;
  title: string;
  slug: string;
  status: ProductStatus;
  categoryId: string | null;
  categoryName: string | null;
  image: string | null;
  priceMin: number;
  priceMax: number;
  variantCount: number;
  totalStock: number;
  currency: Currency;
}

export interface ProductVariantInput {
  id?: string;
  sku: string;
  optionValues: string[];
  price: number;
  compareAtPrice: number | null;
  cost: number;
  lowStockThreshold: number;
  initialStock?: number;
}

export interface ProductInput {
  title: string;
  slug?: string;
  description: string;
  status: ProductStatus;
  categoryId: string | null;
  images: string[];
  options: ProductOption[];
  variants: ProductVariantInput[];
}

export interface ProductListQuery extends PageQuery {
  q?: string;
  categoryId?: string;
  status?: ProductStatus;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  position: number;
  hidden: boolean;
  image: string | null;
  productCount: number;
}

export interface CategoryInput {
  name?: string;
  slug?: string;
  hidden?: boolean;
  image?: string | null;
}

// ---------- Inventory ----------

export type AdjustReason = "restock" | "correction" | "damage" | "return";

export interface InventoryItem {
  variantId: string;
  productId: string;
  productTitle: string;
  variantTitle: string;
  sku: string;
  available: number;
  lowStockThreshold: number;
  cost: number;
  image: string | null;
}

export interface InventoryQuery extends PageQuery {
  q?: string;
  low?: 1;
}

export interface AdjustInput {
  delta: number;
  reason: AdjustReason;
}

export interface StockMovement {
  id: string;
  delta: number;
  reason: string;
  orderNumber: number | null;
  actorName: string;
  createdAt: string;
}

// ---------- Customers ----------

export interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  notes: string;
}

export interface CustomerDetail extends CustomerSummary {
  orders: OrderSummary[];
}

export interface CustomerPatch {
  name?: string;
  notes?: string;
}

// ---------- Promotions ----------

export type PromotionKind = "percent" | "fixed";
export type PromotionScope = "all" | "category" | "product";

export interface Promotion {
  id: string;
  name: string;
  /** null = automatic promotion */
  code: string | null;
  kind: PromotionKind;
  /** percent 1–100, or money in minor units */
  value: number;
  scope: PromotionScope;
  targetId: string | null;
  minSubtotal: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
}

export type PromotionInput = Omit<Promotion, "id" | "usageCount">;

// ---------- Delivery zones ----------

export interface DeliveryZone {
  governorate: string;
  fee: number;
  active: boolean;
}

// ---------- Expenses ----------

export type ExpenseCategory = "rent" | "salaries" | "utilities" | "marketing" | "supplies" | "delivery" | "other";

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "rent",
  "salaries",
  "utilities",
  "marketing",
  "supplies",
  "delivery",
  "other",
];

export interface Expense {
  id: string;
  name: string;
  category: ExpenseCategory;
  amount: number;
  /** YYYY-MM-DD */
  spentOn: string;
  note: string;
}

export type ExpenseInput = Omit<Expense, "id">;

export interface ExpenseQuery extends PageQuery {
  from?: string;
  to?: string;
}

export interface ExpenseListResponse extends Paged<Expense> {
  sum: number;
  currency: Currency;
}

// ---------- Dashboard ----------

export type DashboardRange = "today" | "7d" | "30d" | "month";

export interface Dashboard {
  currency: Currency;
  range: DashboardRange;
  kpis: {
    revenue: number;
    orders: number;
    avgOrderValue: number;
    grossProfit: number;
    expenses: number;
    netProfit: number;
    newCustomers: number;
    pendingOrders: number;
  };
  series: { date: string; revenue: number; orders: number }[];
  statusCounts: Record<OrderStatus, number>;
  topProducts: { productId: string; title: string; image: string | null; quantity: number; revenue: number }[];
  lowStock: {
    variantId: string;
    productId: string;
    productTitle: string;
    variantTitle: string;
    available: number;
    lowStockThreshold: number;
  }[];
  recentOrders: OrderSummary[];
}

// ---------- Reports ----------

export interface ReportQuery {
  from?: string;
  to?: string;
}

export interface Report {
  currency: Currency;
  from: string;
  to: string;
  revenue: number;
  orders: number;
  delivered: number;
  cancelled: number;
  returned: number;
  avgOrderValue: number;
  cogs: number;
  deliveryCosts: number;
  extraCosts: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  series: { date: string; revenue: number; orders: number; profit: number }[];
  byCategory: { name: string; revenue: number; quantity: number }[];
  topProducts: { productId: string; title: string; quantity: number; revenue: number }[];
  topCustomers: { customerId: string; name: string; phone: string; orders: number; total: number }[];
  byChannel: { channel: Channel; orders: number; revenue: number }[];
  byGovernorate: { governorate: string; orders: number; revenue: number }[];
}

// ---------- Notifications ----------

export type NotificationKind = "new_order" | "low_stock" | "order_status";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  orderId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsResponse {
  items: AppNotification[];
  unread: number;
}

export interface MarkReadInput {
  ids?: string[];
  all?: boolean;
}

// ---------- Settings ----------

export type ThemeRadius = "none" | "sm" | "md" | "lg";
export type ThemeFont = "tajawal" | "ibm-plex" | "cairo";

export interface StoreTheme {
  primary: string;
  accent: string;
  background: string;
  foreground: string;
  radius: ThemeRadius;
  font: ThemeFont;
}

export interface StoreSettings {
  name: string;
  tagline: string;
  description: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  currency: Currency;
  logoUrl: string | null;
  theme: StoreTheme;
  announcement: { enabled: boolean; text: string };
  acceptingOrders: boolean;
  dailyOrderCap: number | null;
  /** eWAY instalments at checkout (demo). */
  eway?: { enabled: boolean };
  socials: { instagram: string; facebook: string; tiktok: string };
}

// ---------- Team ----------

export interface TeamMember {
  userId: string;
  name: string;
  username: string;
  role: Role;
  createdAt: string;
}

export interface TeamMemberInput {
  name: string;
  username: string;
  password: string;
  role: Role;
}

// ---------- Studio ----------

export type SectionType =
  | "hero"
  | "slideshow"
  | "categories"
  | "products"
  | "banner"
  | "offer"
  | "features"
  | "testimonials"
  | "faq"
  | "text"
  | "image"
  | "gallery"
  | "video"
  | "stats"
  | "logos"
  | "steps"
  | "contact"
  | "spacer";

export interface SectionStyle {
  bg: "none" | "card" | "soft" | "tint" | "primary" | "accent" | "dark";
  pad: "none" | "s" | "m" | "l";
  width: "normal" | "narrow" | "wide" | "full";
  align: "start" | "center";
  hideMobile: boolean;
  hideDesktop: boolean;
  hidden: boolean;
}

export interface Section {
  id: string;
  type: SectionType;
  variant?: string;
  style?: Partial<SectionStyle>;
  props: Record<string, unknown>;
}

export type FontId =
  | "tajawal"
  | "cairo"
  | "ibm-plex"
  | "almarai"
  | "noto-kufi"
  | "readex"
  | "el-messiri"
  | "amiri"
  | "changa"
  | "reem-kufi";

export interface StudioTheme {
  preset: string;
  colors: { primary: string; accent: string; background: string; foreground: string; card: string | null };
  font: FontId;
  headingFont: FontId;
  radius: "none" | "sm" | "md" | "lg" | "xl";
  buttons: "pill" | "rounded" | "square";
  buttonFill: "gradient" | "solid" | "outline";
  cards: "shadow" | "border" | "flat";
  density: "compact" | "normal" | "airy";
  header: "pill" | "bar" | "centered";
  headerSearch: boolean;
  productRatio: "square" | "portrait" | "landscape";
  productFit: "contain" | "cover";
  productColumns: number;
  mobileColumns: number;
  headingSize: "s" | "m" | "l";
}

export interface Layout {
  theme?: StudioTheme;
  sections: Section[];
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  theme: StudioTheme;
  sections: Section[];
}

export interface StudioState {
  draft: Layout;
  published: Layout | null;
  version: number;
  publishedAt: string | null;
  history: { version: number; publishedAt: string }[];
}

// ---------- Media ----------

export interface UploadedMedia {
  id: string;
  url: string;
}

export interface MediaItem extends UploadedMedia {
  createdAt: string;
}

// ---------- Storefront ----------

export interface QuoteInput {
  lines: OrderLineInput[];
  promoCode?: string;
  governorate?: string;
}

export interface QuoteLine {
  variantId: string;
  productId: string;
  productTitle: string;
  variantTitle: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  available: number;
  ok: boolean;
}

export interface Quote {
  currency: Currency;
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  promo: { code: string; applied: boolean; message: string } | null;
  acceptingOrders: boolean;
}

// ---------- activity log ----------
export interface ActivityQuery extends PageQuery {
  entity?: string;
}

export interface ActivityEntry {
  id: number;
  actorId: string | null;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  data: Record<string, unknown> | null;
  createdAt: string;
}
