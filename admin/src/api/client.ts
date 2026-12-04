import type * as T from "./types";

const API_BASE = "/api/v1";
const LOGIN_PATH = `${import.meta.env.BASE_URL}login`;

/** Error thrown for every non-2xx response, parsed from `{ error: { code, message, field } }`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

/** Arabic fallback used only when the server gives no message (network down, non-JSON body). */
const FALLBACK_MESSAGE = "تعذّر الاتصال بالخادم، حاول مرة أخرى.";

type QueryValue = string | number | boolean | null | undefined;
type Query = Record<string, QueryValue>;

/** Builds an absolute API URL with the empty query values dropped. */
export function apiUrl(path: string, query?: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries((query ?? {}) as Query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ""}`;
}

interface RequestOptions {
  query?: object;
  body?: unknown;
  form?: FormData;
}

function redirectToLogin(): void {
  const here = window.location.pathname;
  if (here.startsWith(LOGIN_PATH)) return;
  const next = encodeURIComponent(here + window.location.search);
  window.location.assign(`${LOGIN_PATH}?next=${next}`);
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const data = (await res.json()) as Partial<T.ApiErrorBody>;
    if (data.error?.message) {
      return new ApiError(res.status, data.error.code ?? "error", data.error.message, data.error.field ?? undefined);
    }
  } catch {
    /* body was not JSON — fall through */
  }
  return new ApiError(res.status, "http_error", FALLBACK_MESSAGE);
}

async function request<R>(method: string, path: string, opts: RequestOptions = {}): Promise<R> {
  const headers: Record<string, string> = { Accept: "application/json", "X-Requested-With": "sumah" };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(path, opts.query), { method, headers, body, credentials: "include" });
  } catch {
    throw new ApiError(0, "network", FALLBACK_MESSAGE);
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401) redirectToLogin();
    throw err;
  }
  if (res.status === 204) return undefined as R;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as R;
}

const get = <R>(path: string, query?: object) => request<R>("GET", path, { query });
const post = <R>(path: string, body?: unknown) => request<R>("POST", path, { body: body ?? {} });
const put = <R>(path: string, body: unknown) => request<R>("PUT", path, { body });
const patch = <R>(path: string, body: unknown) => request<R>("PATCH", path, { body });
const del = <R = unknown>(path: string) => request<R>("DELETE", path);
const id = encodeURIComponent;

/** Every admin endpoint from docs/API.md, typed. */
export const api = {
  auth: {
    login: (input: T.LoginInput) => post<T.Me>("/auth/login", input),
    logout: () => post<{ ok: true }>("/auth/logout"),
    me: () => get<T.Me>("/auth/me"),
    demoUrl: () => apiUrl("/auth/demo"),
  },

  dashboard: (range: T.DashboardRange) => get<T.Dashboard>("/admin/dashboard", { range }),

  orders: {
    list: (q: T.OrderListQuery) => get<T.OrderListResponse>("/admin/orders", q),
    get: (orderId: string) => get<T.Order>(`/admin/orders/${id(orderId)}`),
    create: (input: T.CreateOrderInput) => post<T.Order>("/admin/orders", input),
    transition: (orderId: string, input: T.TransitionInput) =>
      post<T.Order>(`/admin/orders/${id(orderId)}/transition`, input),
    update: (orderId: string, input: T.OrderPatch) => patch<T.Order>(`/admin/orders/${id(orderId)}`, input),
    receiptUrl: (orderId: string) => apiUrl(`/admin/orders/${id(orderId)}/receipt`),
  },

  categories: {
    list: () => get<T.Category[]>("/admin/categories"),
    create: (input: T.CategoryInput & { name: string }) => post<T.Category>("/admin/categories", input),
    update: (categoryId: string, input: T.CategoryInput) => patch<T.Category>(`/admin/categories/${id(categoryId)}`, input),
    remove: (categoryId: string) => del(`/admin/categories/${id(categoryId)}`),
    reorder: (ids: string[]) => post<unknown>("/admin/categories/reorder", { ids }),
  },

  products: {
    list: (q: T.ProductListQuery) => get<T.Paged<T.ProductSummary>>("/admin/products", q),
    get: (productId: string) => get<T.Product>(`/admin/products/${id(productId)}`),
    create: (input: T.ProductInput) => post<T.Product>("/admin/products", input),
    update: (productId: string, input: T.ProductInput) => put<T.Product>(`/admin/products/${id(productId)}`, input),
    archive: (productId: string) => del(`/admin/products/${id(productId)}`),
  },

  inventory: {
    list: (q: T.InventoryQuery) => get<T.Paged<T.InventoryItem>>("/admin/inventory", q),
    adjust: (variantId: string, input: T.AdjustInput) =>
      post<T.InventoryItem>(`/admin/inventory/${id(variantId)}/adjust`, input),
    movements: (variantId: string) => get<T.StockMovement[]>(`/admin/inventory/${id(variantId)}/movements`),
  },

  customers: {
    list: (q: { q?: string } & T.PageQuery) => get<T.Paged<T.CustomerSummary>>("/admin/customers", q),
    get: (customerId: string) => get<T.CustomerDetail>(`/admin/customers/${id(customerId)}`),
    update: (customerId: string, input: T.CustomerPatch) =>
      patch<T.CustomerSummary>(`/admin/customers/${id(customerId)}`, input),
  },

  promotions: {
    list: () => get<T.Promotion[]>("/admin/promotions"),
    create: (input: T.PromotionInput) => post<T.Promotion>("/admin/promotions", input),
    update: (promoId: string, input: Partial<T.PromotionInput>) =>
      patch<T.Promotion>(`/admin/promotions/${id(promoId)}`, input),
    remove: (promoId: string) => del(`/admin/promotions/${id(promoId)}`),
  },

  deliveryZones: {
    list: () => get<T.DeliveryZone[]>("/admin/delivery-zones"),
    save: (zones: T.DeliveryZone[]) => put<T.DeliveryZone[]>("/admin/delivery-zones", zones),
  },

  expenses: {
    list: (q: T.ExpenseQuery) => get<T.ExpenseListResponse>("/admin/expenses", q),
    create: (input: T.ExpenseInput) => post<T.Expense>("/admin/expenses", input),
    update: (expenseId: string, input: Partial<T.ExpenseInput>) =>
      patch<T.Expense>(`/admin/expenses/${id(expenseId)}`, input),
    remove: (expenseId: string) => del(`/admin/expenses/${id(expenseId)}`),
  },

  activity: {
    list: (q: T.ActivityQuery) => get<T.Paged<T.ActivityEntry>>("/admin/activity", q),
  },

  reports: {
    get: (q: T.ReportQuery) => get<T.Report>("/admin/reports", q),
    csvUrl: (q: T.ReportQuery) => apiUrl("/admin/reports/orders.csv", q),
  },

  notifications: {
    list: () => get<T.NotificationsResponse>("/admin/notifications"),
    markRead: (input: T.MarkReadInput) => post<unknown>("/admin/notifications/read", input),
  },

  settings: {
    get: () => get<T.StoreSettings>("/admin/settings"),
    save: (input: T.StoreSettings) => put<T.StoreSettings>("/admin/settings", input),
  },

  team: {
    list: () => get<T.TeamMember[]>("/admin/team"),
    add: (input: T.TeamMemberInput) => post<T.TeamMember>("/admin/team", input),
    setRole: (userId: string, role: T.Role) => patch<T.TeamMember>(`/admin/team/${id(userId)}`, { role }),
    remove: (userId: string) => del(`/admin/team/${id(userId)}`),
  },

  studio: {
    get: () => get<T.StudioState>("/admin/studio"),
    saveDraft: (layout: T.Layout, version: number) => put<T.StudioState>("/admin/studio/draft", { layout, version }),
    publish: () => post<T.StudioState>("/admin/studio/publish"),
    restore: (version: number) => post<T.StudioState>("/admin/studio/restore", { version }),
    templates: () => get<{ templates: T.StudioTemplate[] }>("/admin/studio/templates"),
  },

  media: {
    list: () => get<T.MediaItem[]>("/admin/media"),
    upload: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<T.UploadedMedia>("POST", "/admin/media", { form });
    },
  },

  store: {
    quote: (input: T.QuoteInput) => post<T.Quote>("/store/quote", input),
  },
};
