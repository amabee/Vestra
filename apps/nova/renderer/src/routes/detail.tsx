import { useParams } from "react-router";

import { AnimeDetails } from "@/components/media/anime-details";
import { ScreenDetails } from "@/components/media/screen-details";

/**
 * Detail view, reached from any catalogue row. Films and TV shows remount for
 * each title, so nothing from the last one lingers.
 */
export function DetailRoute() {
  const { source, kind, id } = useParams();
  return kind === "anime" ? (
    <AnimeDetails />
  ) : (
    <ScreenDetails key={JSON.stringify([source, kind, id])} />
  );
}
