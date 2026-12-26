import { useQueries, useQuery } from "@tanstack/react-query";
import type { MediaItem } from "@vestra/types";
import { useEffect, useRef, useState } from "react";
import { bridge } from "@/lib/bridge";
import { useSearch, useSettings } from "@/lib/queries";

export function useDebounced<T>(value: T, delay: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** Manga from the catalogue, so it works before any source is added. */
export function useMangaSearch(query: string, enabled = true) {
  const { data: settings } = useSettings();
  return useQuery({
    queryKey: [
      "manga-title-search",
      query,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () =>
      bridge.manga.discover({
        sort: "popular",
        origin: "all",
        genre: "",
        status: "all",
        page: 1,
        search: query,
      }),
    enabled: enabled && !!settings && query.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Films and TV shows from the sources that were added as extensions. */
export function useScreenSearch(query: string, enabled = true) {
  const sources = useQueries({
    queries: (["movie", "tv"] as const).map((kind) => ({
      queryKey: ["screen-sources", kind],
      queryFn: () => bridge.screen.sources(kind),
      enabled,
    })),
  });
  // Two for each kind: more would make every letter typed a burst of requests.
  const targets = (["movie", "tv"] as const).flatMap((kind, index) =>
    (sources[index]?.data ?? [])
      .slice(0, 2)
      .map(({ id, name }) => ({ kind, id, name })),
  );
  const pages = useQueries({
    queries: targets.map(({ kind, id }) => ({
      queryKey: ["screen-title-search", kind, id, query],
      queryFn: () =>
        bridge.screen.browse({ kind, source: id, query, page: 1, limit: 6 }),
      enabled: enabled && query.length > 0,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  return {
    items: pages.flatMap((page) => page.data?.items ?? []),
    isPending:
      enabled &&
      (sources.some((row) => row.isLoading) ||
        pages.some((page) => page.isLoading)),
    failed: [
      ...new Set(
        targets.filter((_, i) => pages[i]?.isError).map(({ name }) => name),
      ),
    ],
    retry: () => {
      for (const page of pages) if (page.isError) void page.refetch();
    },
  };
}

/**
 * Whether a catalogue should be asked. Two Latin letters find nothing useful,
 * and AniList turns requests away when they come too often. Two characters can
 * be a whole title in Japanese, Korean or Chinese.
 */
export function worthAsking(query: string) {
  return (
    query.length > 2 || (query.length > 1 && !/^[\p{ASCII}]+$/u.test(query))
  );
}

/**
 * Adds what earlier searches found and still fits.
 *
 * AniList matches whole words, so "one" finds One Piece and "one p" does not.
 */
export function useKept<T extends { title: string }>(
  found: T[],
  keyOf: (row: T) => string,
  fits: (title: string) => boolean,
) {
  const kept = useRef(new Map<string, T>());
  for (const row of found) kept.current.set(keyOf(row), row);
  const fresh = new Set(found.map(keyOf));
  return [
    ...found,
    ...[...kept.current]
      .filter(([key, row]) => !fresh.has(key) && fits(row.title))
      .map(([, row]) => row),
  ];
}

/** Two catalogues often list the same title. The first one is kept. */
export function withoutRepeats(items: readonly MediaItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.kind}:${item.title.toLowerCase()}:${item.year ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every catalogue at once, split into the three things people look for. */
export function useTitleSearch(
  query: string,
  want: { anime: boolean; manga: boolean; screen: boolean },
) {
  const { data: settings } = useSettings();
  const everything = useSearch(want.anime || want.screen ? query : "");
  const manga = useMangaSearch(query, want.manga);
  const screen = useScreenSearch(query, want.screen);
  const visible = (item: MediaItem) =>
    !item.isAdult || settings?.privacy.showAdultContent === true;
  const groups = everything.data?.groups ?? [];
  const found = groups.flatMap((group) => group.items).filter(visible);
  const down = [
    ...(everything.error ? ["Anime and films"] : []),
    ...groups.filter((group) => group.error).map((group) => group.label),
    ...(manga.error ? ["Manga"] : []),
    ...screen.failed,
  ];
  return {
    anime: want.anime
      ? withoutRepeats(found.filter((item) => item.kind === "anime"))
      : [],
    manga: want.manga ? (manga.data?.items ?? []) : [],
    screen: want.screen
      ? withoutRepeats([
          ...found.filter(
            (item) => item.kind === "movie" || item.kind === "tv",
          ),
          ...screen.items.filter(visible),
        ])
      : [],
    isPending:
      everything.isLoading ||
      (want.manga && manga.isLoading) ||
      screen.isPending,
    down: [...new Set(down)],
    retry: () => {
      if (everything.error || groups.some((group) => group.error))
        void everything.refetch();
      if (manga.error) void manga.refetch();
      screen.retry();
    },
  };
}
