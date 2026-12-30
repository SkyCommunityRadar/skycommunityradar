import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/hooks";
import { tr, trServer } from "@/lib/i18n";

/** The page could not get its data: said plainly, with a button, never an empty list that looks like « there is nothing ». */
export default function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm" data-testid="load-error">
      <TriangleAlert className="h-5 w-5 shrink-0 text-red-300" />
      <p className="min-w-0 flex-1 text-red-200">{trServer(errMsg(error))}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>{tr("Réessayer")}</Button>
    </div>
  );
}
