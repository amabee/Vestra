import type { Settings } from "@vestra/types";

type Switches<Group> = {
  [Key in keyof Group]: Group[Key] extends boolean ? Key : never;
}[keyof Group];
type Switch = {
  [Group in "appearance" | "privacy" | "playback" | "library" | "app"]: {
    group: Group;
    key: Switches<Settings[Group]> & string;
  };
}["appearance" | "privacy" | "playback" | "library" | "app"];

export interface SettingPlace {
  label: string;
  section: string;
  sectionName: string;
  /** Can be switched from the search itself. */
  toggle?: Switch;
}

export const PAGES: { label: string; to: string; also?: string }[] = [
  { label: "Home", to: "/" },
  { label: "Anime", to: "/anime" },
  { label: "Discover anime", to: "/discover" },
  { label: "Schedule", to: "/schedule", also: "calendar airing new episodes" },
  { label: "Manga", to: "/manga" },
  { label: "Films", to: "/films", also: "movies" },
  { label: "TV shows", to: "/series", also: "series" },
  { label: "Library", to: "/library", also: "my lists files" },
  { label: "Planned", to: "/library?list=planned", also: "watch later" },
  { label: "History", to: "/library?list=history", also: "watched" },
  { label: "Downloads", to: "/downloads", also: "offline torrents" },
  { label: "Extensions", to: "/extensions", also: "sources add-ons" },
  { label: "Plugins", to: "/plugins" },
  { label: "Settings", to: "/settings", also: "preferences options" },
  {
    label: "Accounts",
    to: "/settings?section=connections",
    also: "anilist tmdb sign in login",
  },
  {
    label: "Backups",
    to: "/settings?section=backups",
    also: "restore undo export copy move computer",
  },
  {
    label: "Media folders",
    to: "/settings?section=library",
    also: "local files",
  },
  {
    label: "Updates",
    to: "/settings?section=updates",
    also: "version what's new",
  },
];

const section =
  (id: string, name: string) =>
  (label: string, toggle?: Switch): SettingPlace => ({
    label,
    section: id,
    sectionName: name,
    toggle,
  });
const general = section("app", "General");
const look = section("interface", "Appearance");
const browsing = section("browsing", "Browsing");
const playback = section("playback", "Playback");
const library = section("library", "Library");
const backups = section("backups", "Backups");
const torrents = section("torrents", "Torrents");

/**
 * Settings by the name they carry on the Settings page.
 *
 * A switch works here only where flipping it by accident is harmless. Adult
 * content, history and security open their page instead. A test keeps the names
 * in step with the page.
 */
export const SETTINGS: SettingPlace[] = [
  general("Start page"),
  general("Show status bar", { group: "app", key: "showStatusBar" }),
  general("Set up Vestra again"),
  general("Pages in the top menu"),
  general("Hide search in the top menu", {
    group: "appearance",
    key: "hideTopNavbar",
  }),
  general("Load pages ahead"),
  general("Enable Extension Secure Mode"),
  look("Theme"),
  look("Text size"),
  look("Accent color"),
  look("Custom accent color"),
  look("Background color"),
  look("Background image"),
  look("Background image opacity"),
  look("Reduce motion", { group: "appearance", key: "reducedMotion" }),
  look("Glass effects", { group: "appearance", key: "glassEffects" }),
  look("Media card glassy background", {
    group: "appearance",
    key: "mediaCardGlass",
  }),
  browsing("Home banner"),
  browsing("Banner image"),
  browsing("Banner opacity"),
  browsing("Banner position"),
  browsing("Banner artwork"),
  browsing("Banner size"),
  browsing("Media screen blurred background", {
    group: "appearance",
    key: "mediaBlurredBackground",
  }),
  browsing("Episode pictures", { group: "appearance", key: "episodeCards" }),
  browsing("Smaller episode cards", {
    group: "appearance",
    key: "smallerEpisodeCards",
  }),
  browsing("Hide episode summaries", {
    group: "appearance",
    key: "hideEpisodeSummary",
  }),
  browsing("Hide episode file names", {
    group: "appearance",
    key: "hideEpisodeFilename",
  }),
  browsing("Hide anime spoilers", {
    group: "privacy",
    key: "hideAnimeSpoilers",
  }),
  browsing("Hide audience scores", {
    group: "privacy",
    key: "hideAudienceScores",
  }),
  browsing("Enable adult content"),
  browsing("Blur adult content"),
  browsing("Continue Watching order"),
  browsing("Anime library order"),
  browsing("Manga library order"),
  browsing("Anime card unwatched count", {
    group: "privacy",
    key: "animeUnwatchedCount",
  }),
  browsing("Manga card unread count", {
    group: "privacy",
    key: "mangaUnreadCount",
  }),
  browsing("Hide genre filter in Discover", {
    group: "appearance",
    key: "removeGenreSelector",
  }),
  playback("Default episode source"),
  playback("Play the next episode", { group: "playback", key: "autoplayNext" }),
  playback("Show opening and ending skips"),
  playback("Skip openings and endings automatically"),
  playback("Seek step"),
  playback("Hardware decoding"),
  playback("Remember playback position"),
  playback("Automatically update watch progress"),
  playback("Enable watch history"),
  library("Refresh library on startup", {
    group: "library",
    key: "scanOnStartup",
  }),
  library("Automatically refresh library", {
    group: "library",
    key: "autoRefresh",
  }),
  library("Match metadata automatically"),
  backups("Back up automatically"),
  backups("Save a backup file"),
  backups("Use a backup file"),
  torrents("Enable qBittorrent"),
  torrents("Download category"),
  torrents("Refresh transfers"),
];

/** Every word typed has to start a word of the text. */
export function matchesWords(text: string, query: string) {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((part) => words.some((word) => word.startsWith(part)));
}

/** Pages by name. Other words for them count when no name answers. */
export function findPages(query: string) {
  const named = PAGES.filter(({ label }) => matchesWords(label, query));
  if (named.length || SETTINGS.some(({ label }) => matchesWords(label, query)))
    return named;
  return PAGES.filter(({ label, also = "" }) =>
    matchesWords(`${label} ${also}`, query),
  );
}
