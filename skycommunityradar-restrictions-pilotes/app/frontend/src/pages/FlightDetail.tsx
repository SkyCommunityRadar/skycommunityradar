import { Navigate, useParams } from "react-router-dom";
import type { RadarTarget } from "@/components/TopSearch";

/** /flights/:id (history, notifications, Discord messages, replay): the flight opens on the radar, its panel on the
 * right like everywhere else. */
export default function FlightDetail() {
  const { id } = useParams();
  return <Navigate to={`/?f=${id}`} replace state={{ show: id } satisfies RadarTarget} />;
}
