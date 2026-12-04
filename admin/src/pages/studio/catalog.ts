import type { Component } from "solid-js";
import type { Section, SectionStyle, SectionType } from "~/api/types";
import {
  IconAward,
  IconBanner,
  IconCategories,
  IconHelp,
  IconHero,
  IconImage,
  IconImages,
  IconOrders,
  IconPlay,
  IconQuote,
  IconReports,
  IconSeparator,
  IconSlides,
  IconSparkles,
  IconSteps,
  IconTimer,
  IconType,
  IconWhatsapp,
} from "~/components/ui/icons";
import { st, type SKey } from "./strings";

/** One editable field of a section (or of a repeated item). */
export type FieldSpec =
  | { kind: "text" | "textarea"; key: string; label: SKey; hint?: SKey; ltr?: boolean }
  | { kind: "image" | "link" | "datetime" | "category" | "icon" | "rating"; key: string; label: SKey; hint?: SKey }
  | { kind: "toggle"; key: string; label: SKey }
  | { kind: "number"; key: string; label: SKey; min: number; max: number; step?: number }
  | { kind: "choice"; key: string; label: SKey; options: { value: string | number; label: SKey | string }[] }
  | { kind: "items"; key: string; label: SKey; max: number; fields: FieldSpec[]; make: () => Record<string, unknown>; title: string };

export type Group = "intro" | "products" | "promo" | "content" | "trust" | "layout";

export interface SectionDef {
  type: SectionType;
  icon: Component<{ class?: string }>;
  group: Group;
  variants: string[];
  fields: FieldSpec[];
  defaults: () => Record<string, unknown>;
  style?: Partial<SectionStyle>;
}

export const GROUPS: Group[] = ["intro", "products", "promo", "content", "trust", "layout"];

export const ICON_CHOICES = [
  "truck", "cash", "shield", "star", "clock", "phone", "chat", "pin", "tag", "gift", "heart", "leaf",
  "sparkle", "return", "award", "users", "percent", "check", "box", "home", "lock", "calendar", "store", "flag",
] as const;

const cta = (label: SKey = "f.ctaLabel", href: SKey = "f.ctaHref", k = "cta"): FieldSpec[] => [
  { kind: "text", key: `${k}Label`, label },
  { kind: "link", key: `${k}Href`, label: href },
];
const title: FieldSpec = { kind: "text", key: "title", label: "f.title" };
const eyebrow: FieldSpec = { kind: "text", key: "eyebrow", label: "f.eyebrow", hint: "f.eyebrowHint" };

export const SECTION_DEFS: SectionDef[] = [
  {
    type: "hero",
    icon: IconHero,
    group: "intro",
    variants: ["split", "centered", "cover", "minimal"],
    fields: [
      eyebrow,
      title,
      { kind: "textarea", key: "subtitle", label: "f.subtitle" },
      { kind: "image", key: "image", label: "f.image" },
      ...cta(),
      ...cta("f.cta2Label", "f.cta2Href", "cta2"),
      { kind: "number", key: "overlay", label: "f.overlay", min: 0, max: 90, step: 5 },
    ],
    defaults: () => ({ eyebrow: "", title: "عنوان جذاب لمتجرك", subtitle: "اكتب جملة قصيرة تشرح ماذا تبيع", image: "", ctaLabel: "تسوّق الآن", ctaHref: "/products", cta2Label: "", cta2Href: "/products", overlay: 45 }),
  },
  {
    type: "slideshow",
    icon: IconSlides,
    group: "intro",
    variants: ["full", "card"],
    fields: [
      { kind: "toggle", key: "autoplay", label: "f.autoplay" },
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 6,
        title: "title",
        make: () => ({ title: "شريحة جديدة", text: "", image: "", ctaLabel: "تسوّق الآن", ctaHref: "/products" }),
        fields: [title, { kind: "text", key: "text", label: "f.text" }, { kind: "image", key: "image", label: "f.image" }, ...cta()],
      },
    ],
    defaults: () => ({
      autoplay: true,
      items: [
        { title: "تشكيلة جديدة", text: "اكتشف أحدث المنتجات", image: "", ctaLabel: "تسوّق الآن", ctaHref: "/products" },
        { title: "عروض الأسبوع", text: "خصومات على منتجات مختارة", image: "", ctaLabel: "شوف العروض", ctaHref: "/products" },
      ],
    }),
  },
  {
    type: "categories",
    icon: IconCategories,
    group: "products",
    variants: ["tiles", "circles", "chips", "cards"],
    fields: [title, { kind: "number", key: "limit", label: "f.limit", min: 1, max: 24 }],
    defaults: () => ({ title: "تسوّق حسب القسم", limit: 12 }),
  },
  {
    type: "products",
    icon: IconOrders,
    group: "products",
    variants: ["grid", "carousel"],
    fields: [
      title,
      { kind: "text", key: "subtitle", label: "f.subtitle" },
      {
        kind: "choice",
        key: "source",
        label: "f.source",
        options: [
          { value: "latest", label: "f.source.latest" },
          { value: "best", label: "f.source.best" },
          { value: "sale", label: "f.source.sale" },
          { value: "category", label: "f.source.category" },
        ],
      },
      { kind: "category", key: "categoryId", label: "f.category" },
      { kind: "number", key: "limit", label: "f.limit", min: 1, max: 24 },
      { kind: "toggle", key: "showMore", label: "f.showMore" },
    ],
    defaults: () => ({ title: "وصل حديثاً", subtitle: "", source: "latest", limit: 8, showMore: true }),
  },
  {
    type: "banner",
    icon: IconBanner,
    group: "promo",
    variants: ["overlay", "split", "gradient"],
    fields: [eyebrow, title, { kind: "textarea", key: "text", label: "f.text" }, { kind: "image", key: "image", label: "f.image" }, ...cta()],
    defaults: () => ({ eyebrow: "", title: "عرض خاص", text: "اكتب تفاصيل العرض هنا", image: "", ctaLabel: "اكتشف الآن", ctaHref: "/products" }),
  },
  {
    type: "offer",
    icon: IconTimer,
    group: "promo",
    variants: ["dark", "accent", "light"],
    fields: [eyebrow, title, { kind: "textarea", key: "text", label: "f.text" }, { kind: "datetime", key: "endsAt", label: "f.endsAt", hint: "f.endsAtHint" }, ...cta()],
    defaults: () => ({ eyebrow: "عرض محدود", title: "خصم ٢٠٪ على كل شيء", text: "العرض ينتهي قريباً — لا تفوّته", endsAt: "", ctaLabel: "احصل على العرض", ctaHref: "/products" }),
  },
  {
    type: "features",
    icon: IconSparkles,
    group: "trust",
    variants: ["cards", "row", "centered"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 8,
        title: "title",
        make: () => ({ icon: "star", title: "ميزة جديدة", text: "" }),
        fields: [{ kind: "icon", key: "icon", label: "f.icon" }, title, { kind: "text", key: "text", label: "f.text" }],
      },
    ],
    defaults: () => ({
      title: "",
      items: [
        { icon: "cash", title: "الدفع عند الاستلام", text: "ادفع نقداً عند وصول طلبك" },
        { icon: "truck", title: "توصيل لكل المحافظات", text: "نوصل لجميع محافظات العراق" },
        { icon: "shield", title: "منتجات أصلية", text: "ضمان على جميع المنتجات" },
      ],
    }),
  },
  {
    type: "testimonials",
    icon: IconQuote,
    group: "trust",
    variants: ["cards", "centered"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 12,
        title: "name",
        make: () => ({ name: "", city: "", text: "", rating: 5 }),
        fields: [
          { kind: "text", key: "name", label: "f.name" },
          { kind: "text", key: "city", label: "f.city" },
          { kind: "textarea", key: "text", label: "f.text" },
          { kind: "rating", key: "rating", label: "f.rating" },
        ],
      },
    ],
    defaults: () => ({ title: "ماذا يقول زبائننا", items: [{ name: "زبون سعيد", city: "بغداد", text: "تجربة رائعة والتوصيل سريع.", rating: 5 }] }),
  },
  {
    type: "faq",
    icon: IconHelp,
    group: "trust",
    variants: ["list", "columns"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 20,
        title: "q",
        make: () => ({ q: "", a: "" }),
        fields: [
          { kind: "text", key: "q", label: "f.q" },
          { kind: "textarea", key: "a", label: "f.a" },
        ],
      },
    ],
    defaults: () => ({ title: "أسئلة شائعة", items: [{ q: "كم يستغرق التوصيل؟", a: "داخل بغداد خلال ٢٤ ساعة، وباقي المحافظات من ٢ إلى ٣ أيام." }] }),
  },
  {
    type: "text",
    icon: IconType,
    group: "content",
    variants: ["plain", "panel"],
    fields: [eyebrow, title, { kind: "textarea", key: "body", label: "f.body" }, ...cta()],
    defaults: () => ({ eyebrow: "", title: "عن متجرنا", body: "اكتب هنا قصة متجرك وما يميزك.", ctaLabel: "", ctaHref: "/products" }),
  },
  {
    type: "image",
    icon: IconImage,
    group: "content",
    variants: ["rounded", "plain"],
    fields: [
      { kind: "image", key: "image", label: "f.image" },
      { kind: "text", key: "alt", label: "f.alt" },
      { kind: "text", key: "caption", label: "f.caption" },
      { kind: "link", key: "href", label: "f.href" },
    ],
    defaults: () => ({ image: "", alt: "", caption: "", href: "" }),
  },
  {
    type: "gallery",
    icon: IconImages,
    group: "content",
    variants: ["grid", "mosaic"],
    fields: [
      title,
      { kind: "choice", key: "columns", label: "f.columns", options: [2, 3, 4].map((n) => ({ value: n, label: String(n) })) },
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 16,
        title: "caption",
        make: () => ({ image: "", caption: "", href: "" }),
        fields: [{ kind: "image", key: "image", label: "f.image" }, { kind: "text", key: "caption", label: "f.caption" }, { kind: "link", key: "href", label: "f.href" }],
      },
    ],
    defaults: () => ({ title: "من أعمالنا", columns: 3, items: [] }),
  },
  {
    type: "video",
    icon: IconPlay,
    group: "content",
    variants: ["wide", "split"],
    fields: [title, { kind: "textarea", key: "text", label: "f.text" }, { kind: "text", key: "url", label: "f.url", hint: "f.urlHint", ltr: true }],
    defaults: () => ({ title: "شاهد كيف نعمل", text: "", url: "" }),
  },
  {
    type: "stats",
    icon: IconReports,
    group: "trust",
    variants: ["plain", "cards"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 6,
        title: "value",
        make: () => ({ value: "+١٠٠", label: "" }),
        fields: [
          { kind: "text", key: "value", label: "f.value" },
          { kind: "text", key: "label", label: "f.label" },
        ],
      },
    ],
    defaults: () => ({ title: "", items: [{ value: "+٥٠٠٠", label: "زبون سعيد" }, { value: "١٨", label: "محافظة نوصل لها" }, { value: "٢٤ ساعة", label: "توصيل بغداد" }] }),
  },
  {
    type: "logos",
    icon: IconAward,
    group: "trust",
    variants: ["row", "grid"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 16,
        title: "name",
        make: () => ({ name: "", image: "", href: "" }),
        fields: [{ kind: "text", key: "name", label: "f.name" }, { kind: "image", key: "image", label: "f.image" }, { kind: "link", key: "href", label: "f.href" }],
      },
    ],
    defaults: () => ({ title: "علامات نبيعها", items: [{ name: "Apple", image: "", href: "" }, { name: "Samsung", image: "", href: "" }, { name: "Anker", image: "", href: "" }] }),
  },
  {
    type: "steps",
    icon: IconSteps,
    group: "trust",
    variants: ["numbered", "timeline"],
    fields: [
      title,
      {
        kind: "items",
        key: "items",
        label: "items",
        max: 6,
        title: "title",
        make: () => ({ title: "", text: "" }),
        fields: [title, { kind: "text", key: "text", label: "f.text" }],
      },
    ],
    defaults: () => ({
      title: "كيف تطلب؟",
      items: [
        { title: "اختر منتجك", text: "تصفح وأضف ما يعجبك للسلة" },
        { title: "أكمل الطلب", text: "اكتب اسمك ورقمك وعنوانك فقط" },
        { title: "استلم وادفع", text: "يوصلك الطلب وتدفع عند الاستلام" },
      ],
    }),
  },
  {
    type: "contact",
    icon: IconWhatsapp,
    group: "trust",
    variants: ["card", "band"],
    fields: [title, { kind: "textarea", key: "text", label: "f.text", hint: "f.contactHint" }, { kind: "text", key: "buttonLabel", label: "f.buttonLabel" }],
    defaults: () => ({ title: "عندك سؤال؟ كلّمنا", text: "فريقنا يرد عليك بسرعة على واتساب.", buttonLabel: "راسلنا على واتساب" }),
  },
  {
    type: "spacer",
    icon: IconSeparator,
    group: "layout",
    variants: ["space", "line"],
    fields: [{ kind: "choice", key: "size", label: "f.size", options: [1, 2, 3].map((n) => ({ value: n, label: `f.size.${n}` as SKey })) }],
    defaults: () => ({ size: 2 }),
  },
];

export const defOf = (type: SectionType): SectionDef => SECTION_DEFS.find((d) => d.type === type) ?? SECTION_DEFS[0];

export const DEFAULT_STYLE: SectionStyle = { bg: "none", pad: "m", width: "normal", align: "start", hideMobile: false, hideDesktop: false, hidden: false };
export const styleOf = (section: Section): SectionStyle => ({ ...DEFAULT_STYLE, ...(section.style ?? {}) });
export const variantOf = (section: Section): string => {
  const variants = defOf(section.type).variants;
  if (section.variant && variants.includes(section.variant)) return section.variant;
  if (section.type === "hero" && section.props.align === "center") return "centered";
  return variants[0];
};

export function newSection(type: SectionType): Section {
  const def = defOf(type);
  return { id: crypto.randomUUID(), type, variant: def.variants[0], style: { ...DEFAULT_STYLE, ...def.style }, props: def.defaults() };
}

export function duplicateSection(section: Section): Section {
  return { ...structuredClone(section), id: crypto.randomUUID() };
}

/** Field visibility rules that depend on other props / the variant. */
export function fieldVisible(section: Section, field: FieldSpec): boolean {
  if (field.key === "categoryId") return section.props.source === "category";
  if (field.key === "overlay") return variantOf(section) === "cover";
  if (field.key === "image" && section.type === "hero") return variantOf(section) !== "minimal";
  return true;
}

/** Short label for lists: the section's own title when it has one. */
export function sectionLabel(section: Section): string {
  const p = section.props;
  const own = [p.title, p.eyebrow].find((v) => typeof v === "string" && v.trim());
  if (typeof own === "string") return own;
  const first = Array.isArray(p.items) ? (p.items[0] as Record<string, unknown> | undefined) : undefined;
  if (first && typeof first.title === "string" && first.title) return first.title;
  return st(`s.${section.type}` as SKey);
}
