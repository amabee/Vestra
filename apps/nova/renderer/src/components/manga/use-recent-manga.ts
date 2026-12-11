import { useQueries, useQuery } from "@tanstack/react-query";

import { bridge } from "@/lib/bridge";
import type { ContinueTarget } from "../../../../shared/continue-shelf";

type MangaSource = { id: string; name: string };

export function useMangaSources() {
  return useQuery({
    queryKey: ["manga", "sources"],
    queryFn: bridge.manga.sources,
    refetchInterval: (query) => (query.state.data?.length ? false : 2000),
  });
}

export function useRecentManga(
  sources: MangaSource[],
  shelf: {
    isPending: boolean;
    hidden: (target: ContinueTarget, activity: number) => boolean;
  },
  enabled = true,
) {
  const queries = useQueries({
    queries: sources.map((source) => ({
      queryKey: ["manga", source.id, "recent"],
      queryFn: () => bridge.manga.recent(source.id),
      enabled,
      retry: false,
    })),
  });
  const entries = queries
    .flatMap((result, index) =>
      (result.data?.entries ?? []).map((entry) => ({
        ...entry,
        source: sources[index]!.id,
        sourceName: sources[index]!.name,
      })),
    )
    .filter(
      (entry) =>
        !shelf.hidden(
          { kind: "manga", source: entry.source, book: entry.book.id },
          Date.parse(entry.progress.updatedAt),
        ),
    )
    .sort(
      (a, b) =>
        Date.parse(b.progress.updatedAt) - Date.parse(a.progress.updatedAt),
    );
  return {
    data: {
      entries,
      unreadable: queries.reduce(
        (total, result) => total + (result.data?.unreadable ?? 0),
        0,
      ),
      truncated: queries.some((result) => result.data?.truncated),
    },
    isPending:
      shelf.isPending ||
      (queries.some((result) => result.isPending) && !entries.length),
    isFetching: queries.some((result) => result.isFetching),
    error: queries.find((result) => result.error)?.error,
    refetch: () => Promise.all(queries.map((result) => result.refetch())),
  };
}
