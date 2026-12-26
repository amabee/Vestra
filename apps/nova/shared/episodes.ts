import type { Episode, PlaybackSource, WatchProgress } from "@vestra/types";

/**
 * One episode as a person thinks of it, whichever source ends up playing it.
 *
 * The catalogue says which episodes exist. A source says which it can play.
 * Either can be missing.
 */
export interface EpisodeRow {
  key: string;
  season: number;
  /** Null for a special or an unnumbered file. */
  number: number | null;
  info: Episode | null;
  /** What the current source has for it, and where in that source's queue. */
  entry: PlaybackSource | null;
  index: number;
}

export const episodeKey = (season: number, number: number) =>
  `episode-s${season}-e${number}`;

const seasonsIn = (queue: readonly PlaybackSource[]) => [
  ...new Set(queue.map((entry) => entry.season ?? 1)),
];

/**
 * Anime catalogues list each season as its own title, while files are often
 * labelled S02 or S03. When everything carries one season, the number alone
 * says which episode it is.
 */
function sameSeason(
  entry: PlaybackSource,
  season: number,
  queue: readonly PlaybackSource[],
  anime: boolean,
) {
  return (
    (entry.season ?? 1) === season || (anime && seasonsIn(queue).length === 1)
  );
}

export function episodeRows(
  catalogue: readonly Episode[],
  queue: readonly PlaybackSource[],
  anime: boolean,
): EpisodeRow[] {
  const rows = new Map<string, EpisodeRow>();
  for (const info of catalogue) {
    const key = episodeKey(info.seasonNumber, info.episodeNumber);
    rows.set(key, {
      key,
      season: info.seasonNumber,
      number: info.episodeNumber,
      info,
      entry: null,
      index: -1,
    });
  }
  const oneSeason = anime && seasonsIn(queue).length === 1;
  const seasonOf = (entry: PlaybackSource) =>
    oneSeason && catalogue.length
      ? catalogue[0]!.seasonNumber
      : (entry.season ?? 1);
  // A source that counts straight on from an earlier season shares no numbers
  // with the catalogue. Guessing how they line up would play the wrong episode.
  const lineUp =
    !catalogue.length ||
    queue.some(
      (entry) =>
        entry.episode != null &&
        rows.has(episodeKey(seasonOf(entry), entry.episode)),
    );
  const described = new Set(catalogue.map((info) => info.seasonNumber));
  queue.forEach((entry, index) => {
    const season = seasonOf(entry);
    if (entry.episode != null) {
      const key = episodeKey(season, entry.episode);
      const row = rows.get(key);
      if (row && !row.entry) {
        rows.set(key, { ...row, entry, index });
        return;
      }
      if (!row && (lineUp || !described.has(season))) {
        rows.set(key, {
          key,
          season,
          number: entry.episode,
          info: null,
          entry,
          index,
        });
        return;
      }
      if (!row) return;
    } else if (!lineUp) return;
    const key = `${entry.progressId ?? entry.fileId ?? entry.locator}`;
    rows.set(key, { key, season, number: null, info: null, entry, index });
  });
  return [...rows.values()].sort(
    (a, b) =>
      a.season - b.season || (a.number ?? Infinity) - (b.number ?? Infinity),
  );
}

export type EpisodeMatch =
  | { index: number }
  /** It has the title, but its numbering does not say which one this is. */
  | "unclear"
  | "missing";

/** Find an episode in another source's queue, without guessing. */
export function matchEpisode(
  row: Pick<EpisodeRow, "season" | "number">,
  queue: readonly PlaybackSource[],
  anime: boolean,
  /** The catalogue has only this one, as with a film or an OVA. */
  only = false,
): EpisodeMatch {
  if (!queue.length) return "missing";
  if (only && queue.length === 1) return { index: 0 };
  if (row.number == null) return "missing";
  const matches = queue.flatMap((entry, index) =>
    entry.episode === row.number && sameSeason(entry, row.season, queue, anime)
      ? [index]
      : [],
  );
  if (matches.length === 1) return { index: matches[0]! };
  if (matches.length > 1) return "unclear";
  const numbers = queue.flatMap((entry) =>
    entry.episode != null && sameSeason(entry, row.season, queue, anime)
      ? [entry.episode]
      : [],
  );
  if (!numbers.length)
    return queue.every((entry) => entry.episode == null)
      ? "unclear"
      : "missing";
  // Every number it has is past this one, so it counts from an earlier season.
  return anime && row.number > 0 && Math.min(...numbers) > row.number + 1
    ? "unclear"
    : "missing";
}

/**
 * The newest saved position for an episode, from any source.
 *
 * Positions are stored under a source's own episode id, so the number is what
 * carries "watched" from one source to the next. Older records have no season;
 * those count only where there is a single season to mean.
 */
export function watchLookup(
  saved: readonly WatchProgress[],
  oneSeason: boolean,
) {
  const byId = new Map<string, WatchProgress>();
  const byNumber = new Map<string, WatchProgress>();
  const keep = (
    map: Map<string, WatchProgress>,
    key: string,
    row: WatchProgress,
  ) => {
    const known = map.get(key);
    if (!known || known.updatedAt < row.updatedAt) map.set(key, row);
  };
  for (const row of saved) {
    if (row.episodeId) keep(byId, row.episodeId, row);
    if (row.episodeNumber == null) continue;
    if (oneSeason) keep(byNumber, `:${row.episodeNumber}`, row);
    else if (row.seasonNumber != null)
      keep(byNumber, `${row.seasonNumber}:${row.episodeNumber}`, row);
  }
  return (
    row: Pick<EpisodeRow, "key" | "season" | "number" | "entry">,
  ): WatchProgress | null => {
    const id = row.entry?.fileId ?? row.entry?.progressId;
    const found = [
      id ? byId.get(id) : undefined,
      byId.get(row.key),
      row.number == null
        ? undefined
        : byNumber.get(
            oneSeason ? `:${row.number}` : `${row.season}:${row.number}`,
          ),
    ].filter((entry): entry is WatchProgress => !!entry);
    return found.sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  };
}

/**
 * Which source to try first.
 *
 * The one that last worked for this title, then one asked for by a link, then
 * the default from Settings, then the person's own files, then everything else in
 * the order it was installed.
 */
export function sourceOrder(
  installed: readonly { id: string }[],
  local: string | null,
  preferred: readonly (string | null | undefined)[],
): string[] {
  const all = [
    ...(local ? [local] : []),
    ...installed.map((source) => source.id),
  ];
  return [
    ...new Set([
      ...preferred.filter((id): id is string => !!id && all.includes(id)),
      ...all,
    ]),
  ];
}
