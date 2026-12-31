import { Plane } from "lucide-react";

/** Nothing on the radar, in the lists of flights and of strips. */
export default function NoFlight({ title, text, testId }: { title: string; text?: string; testId: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-10 text-center" data-testid={testId}>
      <Plane className="mb-2 h-6 w-6 text-muted-foreground/60" aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      {text && <p className="max-w-[30ch] text-xs leading-relaxed text-muted-foreground">{text}</p>}
    </div>
  );
}
