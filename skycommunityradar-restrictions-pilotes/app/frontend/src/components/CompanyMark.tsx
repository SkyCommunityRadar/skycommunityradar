import { cn } from "@/lib/utils";
import type { CompanyCard } from "@/lib/types";

/** Black or white, whichever reads best on the colour of the company. */
export const inkOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? "#0B1220" : "#FFFFFF";
};

/** Square mark of a company: its logo, or its three letters on its colour. */
export function CompanyLogo({ c, className }: { c: Pick<CompanyCard, "name" | "code" | "color" | "logo_url">; className?: string }) {
  const box = cn("flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg", className);
  return c.logo_url ? (
    <span className={cn(box, "bg-white")}><img src={c.logo_url} alt="" className="h-full w-full object-contain" data-testid="company-logo" /></span>
  ) : (
    <span className={cn(box, "font-mono text-sm font-bold")} style={{ background: c.color, color: inkOn(c.color) }}>{c.code}</span>
  );
}
