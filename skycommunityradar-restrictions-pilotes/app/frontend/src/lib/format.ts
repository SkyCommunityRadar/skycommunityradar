import { locale, tr } from "@/lib/i18n";

/** « 15,3 » in French, "15.3" in English. */
export const num = (n: number, digits = 1): string => n.toLocaleString(locale(), { maximumFractionDigits: digits });

/** A note always has its decimal: « 5,0 ». */
export const note = (n: number): string => n.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Hours in the words one uses: 0.8 -> « 48 min », 1.25 -> « 1 h 15 », 12 -> « 12 h ». */
export function hours(h: number): string {
  const m = Math.round(h * 60);
  if (m > 0 && m < 60) return tr("{0} min", [m]);
  const whole = Math.floor(m / 60).toLocaleString(locale());
  return m % 60 ? `${whole} h ${String(m % 60).padStart(2, "0")}` : `${whole} h`;
}

/** « 1re », « 2e »; "1st", "2nd"… */
export function place(n: number): string {
  if (locale() === "fr-FR") return n === 1 ? "1re" : `${n}e`;
  const s = n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}
