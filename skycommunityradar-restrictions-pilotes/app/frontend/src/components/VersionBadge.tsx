import { APP_VERSION } from "@/lib/siteConfig";
import { tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** « Version 2.0 » in its blue frame: the same in the top bar and on the login page. */
export default function VersionBadge({ className, testId }: { className?: string; testId: string }) {
  return (
    <span
      className={cn("whitespace-nowrap rounded-md border border-[color:var(--sc-accent)]/40 bg-[color:color-mix(in_oklab,var(--sc-accent)_10%,var(--sc-deep))] px-2 py-0.5 text-[11px] font-semibold text-[color:var(--sc-accent-soft)]", className)}
      data-testid={testId}
    >
      {tr("Version {0}", [APP_VERSION])}
    </span>
  );
}
