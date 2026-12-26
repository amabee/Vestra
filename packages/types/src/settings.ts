import { z } from "zod";

import { mediaSourceSchema } from "./media";
import { localFolderSchema } from "./library";
import { mediaServerConnectionSchema } from "./torrent";

/* =============================================================================
 * Appearance
 * ========================================================================== */

export const themeModeSchema = z.enum(["dark", "light", "system"]);
export type ThemeMode = z.infer<typeof themeModeSchema>;

export const ACCENT_PRESETS = [
  "vestra",
  "violet",
  "electric",
  "emerald",
  "rose",
  "amber",
  "cyan",
] as const;

export const accentPresetSchema = z.enum(ACCENT_PRESETS);
export type AccentPreset = z.infer<typeof accentPresetSchema>;

export const appearanceSettingsSchema = z.object({
  backgroundColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  backgroundImage: z.string().max(4096).default(""),
  backgroundOpacity: z.number().min(0).max(1).default(0.15),
  bannerImage: z.string().max(4096).default(""),
  bannerPosition: z.enum(["top", "center", "bottom"]).default("center"),
  bannerOpacity: z.number().min(0).max(1).default(0.65),
  homeBanner: z.enum(["dynamic", "custom", "none"]).default("dynamic"),
  mediaBannerAppearance: z
    .enum([
      "default",
      "blur-available",
      "dim-unavailable",
      "hide-unavailable",
      "dim",
      "blur",
      "hide",
    ])
    .default("default"),
  mediaBannerSize: z.enum(["large", "medium", "small"]).default("large"),
  navigationLayout: z.enum(["dock", "sidebar"]).default("dock"),
  expandSidebarOnHover: z.boolean().default(false),
  opaqueSidebar: z.boolean().default(false),
  hideTopNavbar: z.boolean().default(false),
  unpinnedMenuItems: z
    .array(
      z.enum([
        "/discover",
        "/schedule",
        "/anime",
        "/manga",
        "/films",
        "/series",
        "/downloads",
        "/library",
        "/watchlist",
        "/history",
        "/extensions",
      ]),
    )
    .max(11)
    .default([]),
  removeGenreSelector: z.boolean().default(false),
  mediaBlurredBackground: z.boolean().default(false),
  mediaCardGlass: z.boolean().default(false),
  episodeCards: z.boolean().default(true),
  hideEpisodeSummary: z.boolean().default(false),
  hideEpisodeFilename: z.boolean().default(false),
  smallerEpisodeCards: z.boolean().default(false),
  navigationPreloading: z
    .enum(["disabled", "intent", "faster-intent", "viewport"])
    .default("intent"),
  continueWatchingSort: z.enum(["updated", "alphabetical"]).default("updated"),
  animeLibrarySort: z
    .enum(["added", "alphabetical", "release"])
    .default("added"),
  mangaLibrarySort: z.enum(["updated", "alphabetical"]).default("updated"),
  theme: themeModeSchema.default("dark"),
  accent: accentPresetSchema.default("violet"),
  /** Overrides `accent` when set. Hex, e.g. #7C3AED. */
  customAccent: z
    .string()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
    .nullable()
    .default(null),
  customizeAccent: z.boolean().default(false),
  textScale: z.enum(["small", "default", "large"]).default("default"),
  sidebarLabels: z.boolean().default(false),
  glassEffects: z.boolean().default(true),
  reducedMotion: z.boolean().default(false),
  sidebarCollapsed: z.boolean().default(false),
});
export type AppearanceSettings = z.infer<typeof appearanceSettingsSchema>;

/* =============================================================================
 * Sources
 * ========================================================================== */

export const sourceSettingsSchema = z.object({
  anilistClientId: z
    .string()
    .regex(/^(?:[1-9]\d{0,11})?$/)
    .default(""),
  anilistAutoBackup: z.boolean().default(false),
  enabled: z
    .array(mediaSourceSchema)
    .default(["tmdb", "anilist", "youtube", "local"]),
  /** Ordering of result groups in universal search. */
  order: z
    .array(mediaSourceSchema)
    .default(["tmdb", "anilist", "youtube", "local"]),
  /** Set once the user has completed AniList OAuth (token lives in keytar/httpOnly cookie). */
  anilistConnected: z.boolean().default(false),
  anilistUsername: z.string().nullable().default(null),
});
export type SourceSettings = z.infer<typeof sourceSettingsSchema>;

/* =============================================================================
 * Playback
 * ========================================================================== */

/**
 * Which decoder plays the file.
 *
 * `builtin` is Chromium's `<video>`: no extra install, but a narrow codec set
 * that excludes HEVC, 10-bit, AC-3 and anything in a Matroska container it
 * dislikes. `mpv` is an external player driven over a socket and handles
 * essentially everything, including ASS subtitles with embedded fonts.
 *
 * `auto` probes the file and picks — builtin when it will work, mpv when it
 * won't. That is the useful default: it avoids launching a second process for
 * files Chromium can already play.
 */
export const playbackEngineSchema = z.enum(["auto", "builtin", "mpv"]);
export type PlaybackEngine = z.infer<typeof playbackEngineSchema>;

export const playbackSettingsSchema = z.object({
  autoUpdateProgress: z.boolean().default(true),
  defaultEpisodeSource: z.string().max(200).nullable().default(null),
  autoplayNext: z.boolean().default(true),
  /** Begin playing as soon as a file is opened, rather than waiting. */
  autoPlay: z.boolean().default(true),
  /** Offer a skip control when an opening or ending is known. */
  skipSegments: z.boolean().default(true),
  /**
   * Jump past openings and endings without asking.
   *
   * Off by default: skipping on someone's behalf is irreversible in the moment
   * and the timings are community-submitted, so a wrong one would cut into the
   * episode.
   */
  autoSkipSegments: z.boolean().default(false),
  /**
   * Replace the styling authored into ASS subtitles with a plain one.
   *
   * Off by default: fansubbed releases typeset signs and dialogue deliberately,
   * and overriding discards that work.
   */
  subtitleStyleOverride: z.boolean().default(false),
  /** Fraction of runtime after which an item counts as watched. */
  markWatchedAt: z.number().min(0.5).max(1).default(0.9),
  /** Skip-forward/back step in seconds. */
  seekStepSeconds: z.number().int().positive().default(10),
  defaultVolume: z.number().min(0).max(1).default(1),
  preferredSubtitleLanguage: z.string().default("en"),
  preferredAudioLanguage: z.string().default("en"),
  /** Resume rather than restart when progress is between 1% and `markWatchedAt`. */
  rememberPosition: z.boolean().default(true),
  engine: playbackEngineSchema.default("auto"),
  /**
   * Explicit path to an `mpv` executable.
   *
   * mpv is not bundled: the usual Windows builds are GPL, and shipping them
   * would impose that licence on the whole application. It is located on PATH
   * or pointed at here instead, which keeps it a separate program.
   */
  mpvPath: z.string().default(""),
  /** Explicit path to `ffprobe`, used to inspect files before playing them. */
  ffprobePath: z.string().default(""),
  /** Hardware decoding for mpv. `no` is the escape hatch for driver trouble. */
  hardwareDecoding: z.enum(["auto-safe", "auto", "no"]).default("auto-safe"),
});
export type PlaybackSettings = z.infer<typeof playbackSettingsSchema>;

/* =============================================================================
 * Library
 * ========================================================================== */

export const scannerConfigSchema = z
  .object({
    maxDepth: z.number().int().min(1).max(20).default(8),
    maxFiles: z.number().int().min(1).max(100000).default(20000),
    excludedDirectories: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(100)
          .refine((v) => !/[\\/]/.test(v), "Use directory names, not paths"),
      )
      .max(100)
      .default([]),
  })
  .strict();
export const librarySettingsSchema = z.object({
  autoRefresh: z.boolean().default(false),
  scanner: scannerConfigSchema.prefault({}),
  folders: z.array(localFolderSchema).default([]),
  /** Extensions treated as video, lowercase and without the leading dot. */
  videoExtensions: z
    .array(z.string())
    .default(["mp4", "mkv", "avi", "mov", "webm", "m4v", "wmv", "flv", "ts"]),
  scanOnStartup: z.boolean().default(true),
  generateThumbnails: z.boolean().default(true),
  /** Attempt automatic TMDb/AniList matching for scanned files. */
  autoMatchMetadata: z.boolean().default(true),
});
export type LibrarySettings = z.infer<typeof librarySettingsSchema>;

/* =============================================================================
 * Downloads (qBittorrent)
 * ========================================================================== */

export const downloadSettingsSchema = z.object({
  qbittorrentEnabled: z.boolean().default(false),
  qbittorrentUrl: z.string().default("http://localhost:8080"),
  /** Category applied to torrents Vestra adds, so it only manages its own. */
  category: z.string().default("vestra"),
  /** Poll interval for the downloads view, in ms. */
  pollIntervalMs: z.number().int().min(1000).default(3000),
  /** Import completed downloads into the local library automatically. */
  autoImportCompleted: z.boolean().default(true),
});
export type DownloadSettings = z.infer<typeof downloadSettingsSchema>;

/* =============================================================================
 * Privacy
 * ========================================================================== */

export const privacySettingsSchema = z.object({
  animeUnwatchedCount: z.boolean().default(false),
  mangaUnreadCount: z.boolean().default(false),
  hideAnimeSpoilers: z.boolean().default(false),
  hideAudienceScores: z.boolean().default(false),
  trackHistory: z.boolean().default(true),
  /** 0 = keep forever. */
  historyRetentionDays: z.number().int().nonnegative().default(0),
  shareAnonymousUsage: z.boolean().default(false),
  /** Blur posters flagged as adult content. */
  blurAdultContent: z.boolean().default(true),
  showAdultContent: z.boolean().default(false),
});
export type PrivacySettings = z.infer<typeof privacySettingsSchema>;

/* =============================================================================
 * Extensions
 * ========================================================================== */

export const FOUNDRY_REGISTRY_URL =
  "https://raw.githubusercontent.com/amabee/Foundry/main/extensions/registry.json";
export const LEGACY_VESTRA_REGISTRY_URL =
  "https://raw.githubusercontent.com/amabee/Vestra/main/extensions/registry.json";

export const extensionSettingsSchema = z.object({
  secureMode: z.boolean().default(false),
  /**
   * Registry URLs the user has added.
   *
   * New profiles start with Vestra's published catalogue. Saved custom lists,
   * including an explicitly empty list, remain the user's choice.
   */
  registries: z.array(z.string().url()).default([FOUNDRY_REGISTRY_URL]),
  /** Extension ids the user has enabled. */
  enabled: z.array(z.string()).default([]),
});
export type ExtensionSettings = z.infer<typeof extensionSettingsSchema>;

/* =============================================================================
 * Root settings document
 * ========================================================================== */

/**
 * Root settings document.
 *
 * Nested sections use `.prefault({})` rather than `.default({})`: in Zod 4,
 * `.default()` expects the fully-populated OUTPUT type, whereas `.prefault()`
 * feeds the value through the schema so each section's own defaults apply.
 */
export const appSettingsSchema = z.object({
  startupPage: z
    .enum([
      "/",
      "/discover",
      "/anime",
      "/manga",
      "/films",
      "/series",
      "/library",
    ])
    .default("/"),
  showStatusBar: z.boolean().default(true),
  /** Make a copy of lists, progress and settings once a day. */
  autoBackup: z.boolean().default(true),
  /**
   * How first-run setup went. "skipped" and "ready" each leave a card on Home;
   * "hidden" is for people who put that away, or were here before setup was.
   */
  setup: z.enum(["new", "skipped", "ready", "hidden"]).default("new"),
});

export const settingsSchema = z.object({
  version: z.literal(1).default(1),
  app: appSettingsSchema.prefault({}),
  appearance: appearanceSettingsSchema.prefault({}),
  sources: sourceSettingsSchema.prefault({}),
  playback: playbackSettingsSchema.prefault({}),
  library: librarySettingsSchema.prefault({}),
  downloads: downloadSettingsSchema.prefault({}),
  privacy: privacySettingsSchema.prefault({}),
  extensions: extensionSettingsSchema.prefault({}),
  mediaServer: mediaServerConnectionSchema.prefault({}),
});
export type Settings = z.infer<typeof settingsSchema>;

/** Fully-populated defaults, produced by the schema itself so they never drift. */
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

/** Optional patch fields must remove defaults before optional(), including in Zod 4. */
function patchSection<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  type Shape = {
    [K in keyof T]: z.ZodOptional<
      T[K] extends z.ZodDefault<infer Inner> ? Inner : T[K]
    >;
  };
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, value]) => [
      key,
      z.optional(value instanceof z.ZodDefault ? value.removeDefault() : value),
    ]),
  ) as Shape;
  return z.object(shape).strict();
}
export const settingsPatchSchema = z
  .object({
    app: patchSection(appSettingsSchema).optional(),
    appearance: patchSection(appearanceSettingsSchema).optional(),
    playback: patchSection(playbackSettingsSchema).optional(),
    downloads: patchSection(downloadSettingsSchema)
      .extend({ category: z.string().trim().min(1).max(100).optional() })
      .optional(),
    privacy: patchSection(privacySettingsSchema).optional(),
    sources: patchSection(sourceSettingsSchema)
      .pick({ anilistClientId: true, anilistAutoBackup: true })
      .optional(),
    library: patchSection(librarySettingsSchema)
      .omit({ folders: true })
      .optional(),
    extensions: patchSection(extensionSettingsSchema)
      .pick({ secureMode: true })
      .optional(),
  })
  .strict();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/** Recover individual invalid fields while retaining every valid saved preference. */
export function recoverSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return settingsSchema.parse({});
  const source = raw as Record<string, unknown>;
  const recovered: Record<string, unknown> = { version: 1 };
  for (const [section, schema] of Object.entries(settingsSchema.shape)) {
    if (section === "version") continue;
    const fallback = DEFAULT_SETTINGS[section as keyof Settings];
    const sectionSchema =
      schema instanceof z.ZodPrefault ? schema.unwrap() : schema;
    if (!(sectionSchema instanceof z.ZodObject)) continue;
    const value = source[section];
    const fields =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    recovered[section] = Object.fromEntries(
      Object.entries(sectionSchema.shape).map(([key, validator]) => {
        const parsed = (validator as z.ZodType).safeParse(fields[key]);
        return [
          key,
          parsed.success
            ? parsed.data
            : (fallback as Record<string, unknown>)[key],
        ];
      }),
    );
  }
  return settingsSchema.parse(recovered);
}
/** Portable local configuration deliberately excludes credentials, accounts and extension grants. */
export const localConfigurationSchema = z
  .object({
    format: z.literal("vestra-local-config"),
    version: z.literal(1),
    library: librarySettingsSchema.omit({ folders: true }).strict(),
  })
  .strict();
