import type { Currency } from "~/api/types";
import { locale } from "~/i18n";

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Number of minor-unit digits for each currency. IQD has none, USD uses cents. */
export const MINOR_DIGITS: Record<Currency, number> = { IQD: 0, USD: 2 };

/**
 * Formats an integer amount of minor units. Integer-only: no float arithmetic on money.
 * IQD → "25,000 د.ع" (Arabic UI) / "25,000 IQD" (English UI); USD → "$12.50".
 */
export function formatMoney(minor: number, currency: Currency): string {
  const negative = minor < 0;
  const abs = Math.abs(Math.trunc(minor));
  let text: string;
  if (currency === "USD") {
    const dollars = Math.trunc(abs / 100);
    const cents = String(abs % 100).padStart(2, "0");
    text = `$${integer.format(dollars)}.${cents}`;
  } else {
    text = `${integer.format(abs)}\u00a0${locale() === "ar" ? "د.ع" : "IQD"}`;
  }
  return negative ? `-${text}` : text;
}

/** Converts minor units to the editable major-unit string, e.g. USD 1250 → "12.50". */
export function minorToInput(minor: number | null | undefined, currency: Currency): string {
  if (minor === null || minor === undefined) return "";
  if (MINOR_DIGITS[currency] === 0) return String(minor);
  const abs = Math.abs(minor);
  const text = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return minor < 0 ? `-${text}` : text;
}

/**
 * Parses a user-typed amount into integer minor units by string manipulation (never floats).
 * Returns null for empty input and NaN for invalid input.
 */
export function parseMoneyInput(raw: string, currency: Currency): number | null {
  const text = raw.replace(/[,\s]/g, "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (text === "") return null;
  const digits = MINOR_DIGITS[currency];
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{0,${digits}})?$`);
  if (!pattern.test(text)) return Number.NaN;
  const [whole, frac = ""] = text.split(".");
  return Number(whole + frac.padEnd(digits, "0"));
}

/** Compact axis label (e.g. 1.2M) — display only, never used for money arithmetic. */
export function formatCompact(minor: number, currency: Currency): string {
  const major = currency === "USD" ? minor / 100 : minor;
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(major);
}
