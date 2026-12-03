import { createEffect, createRoot, createSignal } from "solid-js";
import { ar } from "./ar";
import { en } from "./en";

export type Locale = "ar" | "en";
export type DictKey = keyof typeof ar;
export type Dict = Record<DictKey, string>;

const STORAGE_KEY = "sumah.locale";
const dictionaries: Record<Locale, Dict> = { ar, en };

function readStored(): Locale {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

const [locale, setLocaleSignal] = createSignal<Locale>(readStored());
export { locale };

export const dir = () => (locale() === "ar" ? "rtl" : "ltr");

export function setLocale(next: Locale): void {
  setLocaleSignal(next);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable — keep in memory only */
  }
}

export const toggleLocale = () => setLocale(locale() === "ar" ? "en" : "ar");

/** Translate a key, replacing `{name}` placeholders. Reactive on the current locale. */
export function t(key: DictKey, vars?: Record<string, string | number>): string {
  let text = dictionaries[locale()][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
  return text;
}

createRoot(() => {
  createEffect(() => {
    const html = document.documentElement;
    html.lang = locale();
    html.dir = dir();
  });
});
