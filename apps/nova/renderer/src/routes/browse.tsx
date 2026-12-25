import { useSearchParams } from "react-router";

import { AnimeWorkspace } from "@/components/media/anime-workspace";
import { ScreenCatalogue } from "@/components/media/screen-catalogue";
import { ScreenWorkspace } from "@/components/media/screen-workspace";

/** Browse a single kind. Films and TV shows share one page. */
export function BrowseRoute({ kind }: { kind: "anime" | "movie" | "tv" }) {
  const [params] = useSearchParams();
  if (kind === "anime") return <AnimeWorkspace />;
  return params.get("view") === "catalogue" ? (
    <ScreenCatalogue key={kind} kind={kind} />
  ) : (
    <ScreenWorkspace key={kind} kind={kind} />
  );
}
