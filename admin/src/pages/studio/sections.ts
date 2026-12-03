import type { FeatureIcon, Section, SectionPropsMap, SectionType } from "~/api/types";
import { t } from "~/i18n";

export const FEATURE_ICONS: FeatureIcon[] = ["truck", "shield", "cash", "star", "clock", "phone"];

/** Default props per section type, matching the API.md props table. */
export function defaultProps<K extends SectionType>(type: K): SectionPropsMap[K] {
  const title = t(`section.${type}`);
  const defaults: SectionPropsMap = {
    hero: { title, subtitle: "", image: "", ctaLabel: "", ctaHref: "/products", align: "center" },
    categories: { title },
    products: { title, source: "latest", limit: 8 },
    banner: { title, text: "", image: "", ctaLabel: "", ctaHref: "" },
    features: { items: [{ icon: "truck", title: "", text: "" }] },
    testimonials: { title, items: [] },
    faq: { title, items: [] },
    text: { title, body: "" },
  };
  return defaults[type];
}

export function newSection(type: SectionType): Section {
  return { id: crypto.randomUUID(), type, props: { ...defaultProps(type) } as Record<string, unknown> };
}

export function duplicateSection(section: Section): Section {
  return { id: crypto.randomUUID(), type: section.type, props: structuredClone(section.props) };
}

/** Safe readers for the loosely typed `props` record. */
export const str = (props: Record<string, unknown>, key: string): string => {
  const v = props[key];
  return typeof v === "string" ? v : "";
};
export const num = (props: Record<string, unknown>, key: string, fallback: number): number => {
  const v = props[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
};
export const items = (props: Record<string, unknown>): Record<string, string>[] => {
  const v = props.items;
  return Array.isArray(v) ? (v as Record<string, string>[]) : [];
};

/** Short label for the section list. */
export function sectionLabel(section: Section): string {
  return str(section.props, "title") || t(`section.${section.type}`);
}
