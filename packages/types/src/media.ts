import { z } from "zod";

/* =============================================================================
 * Sources
 * ========================================================================== */

/** Every provider built into Vestra. */
export const MEDIA_SOURCES = [
  "anilist",
  "tmdb",
  "youtube",
  "local",
  "mediaserver",
  "qbittorrent",
] as const;

export const firstPartySourceSchema = z.enum(MEDIA_SOURCES);
export type FirstPartySource = z.infer<typeof firstPartySourceSchema>;

/**
 * Prefix marking a source as belonging to a community extension.
 *
 * A hyphen, not a colon, because `mediaKey()` joins a ref with colons and
 * `parseMediaKey()` splits on them — a colon here would make "ext:kitsu"
 * parse back as source "ext", kind "kitsu", and every stored key for an
 * extension would round-trip into a different item.
 *
 * The prefix is applied by the host from the extension's id, never chosen by
 * the extension, so an extension cannot present itself as AniList and take
 * over routing for entries it did not provide.
 */
export const EXTENSION_SOURCE_PREFIX = "ext-";

export type ExtensionSource = `ext-${string}`;

/** Extension ids are already constrained by the manifest; mirror that here. */
const EXTENSION_SOURCE_PATTERN = /^ext-[a-zA-Z0-9._-]{1,100}$/;

export type MediaSource = FirstPartySource | ExtensionSource;

/**
 * Checked by hand rather than as a zod union.
 *
 * A union of an enum and a plain string collapses to `string` in TypeScript,
 * which would lose the discrimination every switch on a first-party source
 * relies on. A template literal type keeps them distinguishable.
 */
export const mediaSourceSchema = z.custom<MediaSource>(
  (value) =>
    typeof value === "string" &&
    ((MEDIA_SOURCES as readonly string[]).includes(value) ||
      EXTENSION_SOURCE_PATTERN.test(value)),
  { message: "Not a known provider or extension source" },
);

export function isExtensionSource(source: string): source is ExtensionSource {
  return EXTENSION_SOURCE_PATTERN.test(source);
}

/** The source an extension's results are published under. */
export function toExtensionSource(extensionId: string): ExtensionSource {
  return `${EXTENSION_SOURCE_PREFIX}${extensionId}`;
}

/** Inverse of `toExtensionSource`. Null when the source is first-party. */
export function extensionIdFromSource(source: string): string | null {
  return isExtensionSource(source)
    ? source.slice(EXTENSION_SOURCE_PREFIX.length)
    : null;
}

/** Content classification, used for routing and section grouping. */
export const MEDIA_KINDS = [
  "anime",
  "movie",
  "tv",
  "kdrama",
  "youtube-video",
  "local-video",
] as const;

export const mediaKindSchema = z.enum(MEDIA_KINDS);
export type MediaKind = z.infer<typeof mediaKindSchema>;

/**
 * Stable, globally unique pointer to a piece of media.
 * Serialised as `source:kind:sourceId` (see `mediaKey()` in @vestra/core).
 */
export const mediaRefSchema = z.object({
  source: mediaSourceSchema,
  kind: mediaKindSchema,
  sourceId: z.string().min(1),
});
export type MediaRef = z.infer<typeof mediaRefSchema>;

/** Serialise a ref to its canonical `source:kind:sourceId` string form. */
export function mediaKey(ref: MediaRef): string {
  return `${ref.source}:${ref.kind}:${ref.sourceId}`;
}

/** Inverse of `mediaKey`. Returns null when the key is malformed or unknown. */
export function parseMediaKey(key: string): MediaRef | null {
  const parts = key.split(":");
  if (parts.length < 3) return null;

  const [source, kind, ...rest] = parts;
  // sourceId may legitimately contain ":" (some provider ids do), so rejoin it.
  const sourceId = rest.join(":");

  const parsed = mediaRefSchema.safeParse({ source, kind, sourceId });
  return parsed.success ? parsed.data : null;
}

/** True when both refs point at the same item. */
export function isSameMedia(a: MediaRef, b: MediaRef): boolean {
  return (
    a.source === b.source && a.kind === b.kind && a.sourceId === b.sourceId
  );
}

/* =============================================================================
 * Supporting shapes
 * ========================================================================== */

export const imageSetSchema = z.object({
  poster: z.string().url().nullable().default(null),
  backdrop: z.string().url().nullable().default(null),
  thumbnail: z.string().url().nullable().default(null),
  /** Tiny blurred placeholder (data URI or colour hex) for smooth loading. */
  placeholder: z.string().nullable().default(null),
});
export type ImageSet = z.infer<typeof imageSetSchema>;

export const genreSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type Genre = z.infer<typeof genreSchema>;

export const castMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  japaneseVoiceActors: z.array(z.string()).optional(),
  role: z.string().nullable().default(null),
  image: z.string().url().nullable().default(null),
});
export type CastMember = z.infer<typeof castMemberSchema>;

/** Normalised 0–100 rating so AniList (0–100) and TMDb (0–10) are comparable. */
export const ratingSchema = z.object({
  score: z.number().min(0).max(100).nullable().default(null),
  votes: z.number().int().nonnegative().nullable().default(null),
});
export type Rating = z.infer<typeof ratingSchema>;

export const releaseStatusSchema = z.enum([
  "released",
  "airing",
  "upcoming",
  "cancelled",
  "unknown",
]);
export type ReleaseStatus = z.infer<typeof releaseStatusSchema>;

/* =============================================================================
 * The normalised media item — every provider maps into this shape.
 * ========================================================================== */

export const mediaItemSchema = mediaRefSchema.extend({
  isAdult: z.boolean().optional(),
  title: z.string(),
  /** Original-language or alternate title, when it differs from `title`. */
  originalTitle: z.string().nullable().default(null),
  year: z.number().int().nullable().default(null),
  overview: z.string().nullable().default(null),
  images: imageSetSchema,
  rating: ratingSchema,
  genres: z.array(genreSchema).default([]),
  status: releaseStatusSchema.default("unknown"),
  /** Runtime in seconds for a single playable item. */
  durationSeconds: z.number().int().positive().nullable().default(null),
  /** True when the item has episodes (series, anime, K-drama). */
  isSeries: z.boolean().default(false),
  /** Deep link back to the provider (AniList page, TMDb page, YouTube watch URL). */
  sourceUrl: z.string().url().nullable().default(null),
});
export type MediaItem = z.infer<typeof mediaItemSchema>;

/* =============================================================================
 * Episodes & seasons
 * ========================================================================== */

export const episodeSchema = z.object({
  id: z.string(),
  seasonNumber: z.number().int().nonnegative(),
  episodeNumber: z.number().int().nonnegative(),
  title: z.string().nullable().default(null),
  overview: z.string().nullable().default(null),
  still: z.string().url().nullable().default(null),
  airDate: z.string().nullable().default(null),
  durationSeconds: z.number().int().positive().nullable().default(null),
});
export type Episode = z.infer<typeof episodeSchema>;

export const seasonSchema = z.object({
  id: z.string(),
  seasonNumber: z.number().int().nonnegative(),
  title: z.string().nullable().default(null),
  episodeCount: z.number().int().nonnegative().default(0),
  poster: z.string().url().nullable().default(null),
  episodes: z.array(episodeSchema).default([]),
});
export type Season = z.infer<typeof seasonSchema>;

/* =============================================================================
 * Full details page payload
 * ========================================================================== */

/* =============================================================================
 * Official streaming availability
 * ========================================================================== */

/** How a service grants access to a title. */
export const streamingAccessSchema = z.enum([
  "subscription",
  "free",
  "ads",
  "rent",
  "buy",
  "unknown",
]);
export type StreamingAccess = z.infer<typeof streamingAccessSchema>;

/**
 * A licensed place to watch something.
 *
 * Sourced from AniList's `streamingEpisodes` (direct official episode URLs) and
 * TMDb's JustWatch-backed `watch/providers`. These are deep links out to
 * services the user subscribes to — Vestra never proxies or re-hosts the video.
 */
export const streamingLinkSchema = z.object({
  /** Display name, e.g. "Crunchyroll". */
  service: z.string(),
  url: z.string().url(),
  access: streamingAccessSchema.default("unknown"),
  logo: z.string().url().nullable().default(null),
  /** Set when the link points at a specific episode rather than the series. */
  episodeTitle: z.string().nullable().default(null),
  /** ISO 3166-1 region the availability applies to. */
  region: z.string().nullable().default(null),
});
export type StreamingLink = z.infer<typeof streamingLinkSchema>;

export const mediaDetailsSchema = mediaItemSchema.extend({
  tagline: z.string().nullable().default(null),
  /** Age/content rating for the user's region, e.g. "TV-MA", "PG-13". */
  certification: z.string().nullable().default(null),
  cast: z.array(castMemberSchema).default([]),
  seasons: z.array(seasonSchema).default([]),
  related: z.array(mediaItemSchema).default([]),
  recommendations: z.array(mediaItemSchema).optional(),
  studios: z.array(z.string()).default([]),
  countries: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
  /** Licensed services carrying this title. */
  streaming: z.array(streamingLinkSchema).default([]),
  /** Provider-specific extras kept intact for future features. */
  external: z.record(z.string(), z.string()).default({}),
});
export type MediaDetails = z.infer<typeof mediaDetailsSchema>;

/* =============================================================================
 * Playback
 * ========================================================================== */

/** How a given item can actually be played. */
export const playbackKindSchema = z.enum([
  /** Local file on disk (Nova only). */
  "file",
  /** Embedded YouTube iframe. */
  "youtube",
  /** HTTP(S) stream from the user's own media server. */
  "stream",
  /** No in-app playback; deep-link out to the provider. */
  "external",
]);
export type PlaybackKind = z.infer<typeof playbackKindSchema>;

export const playbackSourceSchema = z.object({
  kind: playbackKindSchema,
  /** File path, stream URL, YouTube video id, or external URL. */
  locator: z.string(),
  mimeType: z.string().nullable().default(null),
  /** Short human label — an episode designation, not a filename. */
  label: z.string().nullable().default(null),
  /** Higher wins when several sources exist for one item. */
  priority: z.number().int().default(0),
  /**
   * Where this sits in a series, when it is one episode of one.
   *
   * Carried as numbers rather than left to be read back out of the label.
   * The label is a release filename, and parsing it at each point of use put
   * the same brittle regex in the player, the episode list and the skip-time
   * lookup — three copies that were free to disagree, and did.
   *
   * Absent rather than null-by-default: a film, a trailer and a deep link have
   * no episode to describe, and should not have to say so.
   */
  season: z.number().int().nullish(),
  episode: z.number().nonnegative().max(10000).nullish(),
  /** Library file id for local sources — the key progress is stored under. */
  fileId: z.string().nullish(),
  /** Stable streaming-episode identity, independent of expiring playback handles. */
  progressId: z.string().max(200).optional(),
  /** Provider that supplied this streaming entry. */
  streamingProvider: z.string().optional(),
  /** Original filename, so a particular release is still identifiable. */
  fileName: z.string().nullish(),
});
export type PlaybackSource = z.infer<typeof playbackSourceSchema>;
