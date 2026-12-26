import type {
  BackupInfo,
  BackupOverview,
  BackupPart,
} from "../../../shared/backups";
import { z } from "zod";
import type {
  AnimePlayerProviders,
  AnimeProviderChoice,
} from "../../../shared/anime";
import {
  pluginSummarySchema,
  pluginPanelSchema,
} from "@vestra/extension-host/plugin";
import {
  continueDismissalsSchema,
  type ContinueTarget,
} from "../../../shared/continue-shelf";
import type {
  ExtensionUpdateReview,
  ExtensionUpdateSummary,
} from "../../../shared/extension-updates";
import type { PlaybackDiagnostic, SourceHealth } from "../../../shared/health";
import { unwrapPlaybackReply } from "../../../shared/playback-errors";
import type { AppUpdateState } from "../../../shared/updates";
import type { AnimePlaylist, PlaylistCommand } from "../../../shared/playlists";
import type {
  EpisodeBookmark,
  HistoryEntry,
  LocalFolder,
  LocalMediaFile,
  MediaDetails,
  MediaItem,
  MediaKind,
  MediaRef,
  PlaybackSource,
  SearchResponse,
  Settings,
  WatchlistEntry,
  WatchlistStatus,
  WatchProgress,
} from "@vestra/types";
import type {
  InstallCandidate,
  InstallPlan,
  InstalledExtension,
} from "@vestra/extension-host/install";
import type { MarketplaceEntry } from "@vestra/provider-sdk/marketplace";
import type {
  PickedSource,
  SourceOptions,
  SourceSummary,
} from "../../../shared/sources";

export type {
  InstallCandidate,
  InstallPlan,
  InstalledExtension,
  MarketplaceEntry,
};

/** A registry listing, tagged with the index it came from. */
export type BrowseEntry = MarketplaceEntry & { registryUrl: string };

export interface BrowseResult {
  entries: BrowseEntry[];
  /** Registries that could not be read, rather than a failed browse. */
  errors: { registryUrl: string; message: string }[];
  /** Listings the registry supplied that did not validate. */
  rejected: number;
}

/**
 * The preload bridge, typed.
 *
 * `preload.ts` deliberately types everything as `unknown` — importing zod into
 * a privileged pre-sandbox context to validate what the main process just sent
 * us would be wasted work. The narrowing happens here instead, in the one place
 * that knows what each channel returns.
 *
 * These casts are assertions about a contract the main process already
 * enforces: it validates every inbound payload and builds every response from
 * schema-checked repositories. If a shape is wrong, the bug is there, not here.
 */

interface RawBridge {
  startup: {
    ready: (warnings: number) => Promise<unknown>;
    onSourcesReady: (listener: () => void) => () => void;
  };
  screen: {
    sources: (kind: string) => Promise<unknown>;
    browse: (query: unknown) => Promise<unknown>;
    season: (ref: unknown, season: number) => Promise<unknown>;
  };
  playlists: {
    list: () => Promise<unknown>;
    mutate: (command: unknown) => Promise<unknown>;
  };
  anime: {
    inventories: () => Promise<unknown>;
    snapshots: (ids: number[]) => Promise<unknown>;
    explore: (query: unknown) => Promise<unknown>;
    schedule: (query: unknown) => Promise<unknown>;
    browse: (id: string, query: unknown) => Promise<unknown>;
    open: (id: string, item: unknown) => Promise<unknown>;
    resolve: (id: string, ref: unknown) => Promise<unknown>;
    sources: () => Promise<unknown>;
    search: (id: string, query: string) => Promise<unknown>;
    title: (handle: string) => Promise<unknown>;
    episodes: (handle: string) => Promise<unknown>;
  };
  sources: {
    prepareRemote: (url: string) => Promise<unknown>;
    checkUpdates: (id: string) => Promise<unknown>;
    applyRemote: (token: string, hosts: string[]) => Promise<unknown>;
    rollback: (
      id: string,
      revision: string,
      expectedHash: string,
    ) => Promise<unknown>;
    list: () => Promise<unknown>;
    pick: () => Promise<unknown>;
    replace: (
      id: string,
      token: string,
      expectedHash: string,
    ) => Promise<unknown>;
    install: (token: string, options: unknown) => Promise<unknown>;
    update: (id: string, options: unknown) => Promise<unknown>;
    remove: (id: string) => Promise<unknown>;
    check: (id: string) => Promise<unknown>;
  };
  manga: {
    unread: (p: string, b: string, c: boolean) => Promise<unknown>;
    markChapters: (p: string, b: string, r: boolean) => Promise<unknown>;
    bookmarks: () => Promise<unknown>;
    bookmark: (
      kind: string,
      source: string,
      id: string,
      saved: boolean,
    ) => Promise<unknown>;
    book: (p: string, id: string, title?: string) => Promise<unknown>;
    resolve: (p: string, selection: unknown) => Promise<unknown>;
    info: (p: string, id: string) => Promise<unknown>;
    details: (id: number) => Promise<unknown>;
    discover: (filters: unknown) => Promise<unknown>;
    catalogueCover: (id: number) => Promise<unknown>;
    sources: () => Promise<unknown>;
    recent: (p: string) => Promise<unknown>;
    search: (p: string, q: string) => Promise<unknown>;
    searchPage: (p: string, q: string, page: number) => Promise<unknown>;
    chapters: (p: string, b: string) => Promise<unknown>;
    pages: (p: string, b: string, c: string) => Promise<unknown>;
    downloadChapter: (request: unknown) => Promise<unknown>;
    image: (h: string) => Promise<unknown>;
    cover: (p: string, b: string, refresh: boolean) => Promise<unknown>;
    progress: (p: string, b: string) => Promise<unknown>;
    save: (p: string, b: string, c: string, n: number) => Promise<unknown>;
  };
  window: {
    minimize: () => Promise<unknown>;
    toggleMaximize: () => Promise<unknown>;
    close: () => Promise<unknown>;
    setFullscreen: (value: boolean) => Promise<unknown>;
    isFullscreen: () => Promise<unknown>;
  };
  updates: {
    state: () => Promise<unknown>;
    installedNotes: () => Promise<unknown>;
    check: () => Promise<unknown>;
    download: () => Promise<unknown>;
    install: () => Promise<unknown>;
    onChanged: (listener: (state: unknown) => void) => () => void;
  };
  app: {
    getVersion: () => Promise<unknown>;
    getDataDir: () => Promise<unknown>;
    diagnostics: () => Promise<unknown>;
    playbackDiagnostics: () => Promise<unknown>;
    copyPlaybackDiagnostics: () => Promise<unknown>;
    sourceHealth: () => Promise<unknown>;
  };
  shell: {
    copyText: (text: string) => Promise<unknown>;
    openExternal: (url: string) => Promise<unknown>;
  };
  torrents: {
    lstStatus: () => Promise<unknown>;
    saveLst: (token: string | null) => Promise<unknown>;
    torrentClawStatus: () => Promise<unknown>;
    saveTorrentClaw: (key: string | null) => Promise<unknown>;
    configuration: () => Promise<unknown>;
    save: (value: unknown) => Promise<unknown>;
    test: () => Promise<unknown>;
    list: () => Promise<unknown>;
    downloadEpisode: (value: unknown) => Promise<unknown>;
    offlineList: () => Promise<unknown>;
    offlineVideo: (id: string) => Promise<unknown>;
    offlineRemove: (value: unknown) => Promise<unknown>;
    offlineClearMissing: () => Promise<unknown>;
    searchPlugins: () => Promise<unknown>;
    search: (value: unknown) => Promise<unknown>;
    verifyOffline: (hash: string) => Promise<unknown>;
    add: (urls: string[]) => Promise<unknown>;
    pause: (hash: string) => Promise<unknown>;
    resume: (hash: string) => Promise<unknown>;
  };
  anilistAccount: {
    sync: () => Promise<unknown>;
    lists: () => Promise<unknown>;
    change: (value: unknown) => Promise<unknown>;
    status: () => Promise<unknown>;
    signIn: () => Promise<unknown>;
    cancelSignIn: () => Promise<unknown>;
    onChanged: (listener: (value: unknown) => void) => () => void;
    disconnect: () => Promise<unknown>;
    backup: () => Promise<unknown>;
    exportLatest: () => Promise<unknown>;
  };
  backups: {
    list: () => Promise<unknown>;
    create: () => Promise<unknown>;
    exportFile: () => Promise<unknown>;
    chooseFile: () => Promise<unknown>;
    restore: (request: unknown) => Promise<unknown>;
    onChanged: (listener: () => void) => () => void;
  };
  settings: {
    pickImage: () => Promise<unknown>;
    exportLocal: () => Promise<unknown>;
    importLocal: () => Promise<unknown>;
    folderStatus: () => Promise<unknown>;
    patch: (value: unknown) => Promise<unknown>;
    onChanged: (listener: (value: unknown) => void) => () => void;
    tmdbStatus: () => Promise<unknown>;
    saveTmdb: (value: unknown) => Promise<unknown>;
    get: () => Promise<unknown>;
    save: (settings: unknown) => Promise<unknown>;
  };
  media: {
    streamQualities: (locator: string) => Promise<unknown>;
    search: (query: unknown) => Promise<unknown>;
    trending: (kind: unknown) => Promise<unknown>;
    details: (item: unknown) => Promise<unknown>;
    resolvePlayback: (item: unknown, source?: string) => Promise<unknown>;
    probe: (fileId: string) => Promise<unknown>;
    probeAvailable: () => Promise<unknown>;
    skipTimes: (request: unknown) => Promise<unknown>;
    reportSkip: (skipId: string) => Promise<unknown>;
  };
  watchlist: {
    list: () => Promise<unknown>;
    add: (input: unknown) => Promise<unknown>;
    remove: (ref: unknown) => Promise<unknown>;
  };
  continueShelf: {
    list: () => Promise<unknown>;
    dismiss: (target: unknown) => Promise<unknown>;
    restore: (target: unknown) => Promise<unknown>;
  };
  progress: {
    all: () => Promise<unknown>;
    save: (input: unknown) => Promise<unknown>;
    clear: (ref: unknown) => Promise<unknown>;
  };
  bookmarks: {
    all: () => Promise<unknown>;
    toggle: (input: unknown) => Promise<unknown>;
  };
  history: {
    list: () => Promise<unknown>;
    add: (input: unknown) => Promise<unknown>;
    clear: () => Promise<unknown>;
  };
  library: {
    files: () => Promise<unknown>;
    entries: () => Promise<unknown>;
    folders: () => Promise<unknown>;
    pickFolder: () => Promise<unknown>;
    removeFolder: (id: string) => Promise<unknown>;
    scan: () => Promise<unknown>;
    rematch: () => Promise<unknown>;
    onChanged: (listener: () => void) => () => void;
  };
  plugins: {
    list: () => Promise<unknown>;
    panel: (
      id: string,
      panel: string,
      animeId?: number,
      mangaId?: number,
    ) => Promise<unknown>;
    preview: (id: string, panel: string, item: string) => Promise<unknown>;
    action: (id: string, panel: string, action: string) => Promise<unknown>;
  };
  extensions: {
    checkUpdates: () => Promise<unknown>;
    prepareUpdate: (id: string) => Promise<unknown>;
    applyUpdate: (token: string, granted: string[]) => Promise<unknown>;
    setEnabled: (id: string, enabled: boolean) => Promise<unknown>;
    list: () => Promise<unknown>;
    call: (
      extensionId: string,
      method: string,
      args: unknown[],
    ) => Promise<unknown>;
    installed: () => Promise<unknown>;
    registries: () => Promise<unknown>;
    setRegistries: (urls: unknown) => Promise<unknown>;
    browse: () => Promise<unknown>;
    prepare: (candidate: unknown) => Promise<unknown>;
    install: (request: unknown) => Promise<unknown>;
    uninstall: (id: string) => Promise<unknown>;
    pickUnpacked: () => Promise<unknown>;
    installUnpacked: (request: unknown) => Promise<unknown>;
  };
  subtitleFonts: {
    search: (query: string) => Promise<string[]>;
    install: (family: string) => Promise<string>;
    installed: () => Promise<string[]>;
  };
  mpv: {
    status: () => Promise<unknown>;
    subscribe: () => Promise<unknown>;
    open: (request: unknown) => Promise<unknown>;
    setRect: (rect: unknown) => Promise<unknown>;
    play: () => Promise<unknown>;
    pause: () => Promise<unknown>;
    seek: (seconds: number) => Promise<unknown>;
    seekBy: (delta: number) => Promise<unknown>;
    setVolume: (volume: number) => Promise<unknown>;
    setMuted: (muted: boolean) => Promise<unknown>;
    setSpeed: (speed: number) => Promise<unknown>;
    setSubtitleDelay: (seconds: number) => Promise<unknown>;
    setSubtitleScale: (scale: number) => Promise<unknown>;
    setSubtitlePosition: (position: number) => Promise<unknown>;
    setSubtitleStyleOverride: (enabled: boolean) => Promise<unknown>;
    setSubtitleFont: (family: string | null) => Promise<unknown>;
    setSubtitleColor: (color: string | null) => Promise<unknown>;
    setSurfaceVisible: (visible: boolean) => Promise<unknown>;
    selectTrack: (selection: unknown) => Promise<unknown>;
    setSubtitleVisible: (visible: boolean) => Promise<unknown>;
    close: () => Promise<unknown>;
    onState: (listener: (state: unknown) => void) => () => void;
  };
  player: {
    setNowPlaying: (value: unknown) => Promise<unknown>;
    getNowPlaying: () => Promise<unknown>;
    send: (command: string) => Promise<unknown>;
    focus: () => Promise<unknown>;
    drag: (payload: unknown) => Promise<unknown>;
    toggleMaximize: () => Promise<unknown>;
    setInteractive: (interactive: boolean) => Promise<unknown>;
    setQuality: (locator: string) => Promise<unknown>;
    onQuality: (listener: (locator: string) => void) => () => void;
    setAnimeProvider: (choice: AnimeProviderChoice) => Promise<unknown>;
    onAnimeProvider: (listener: (choice: unknown) => void) => () => void;
    onNowPlaying: (listener: (value: unknown) => void) => () => void;
    onCommand: (listener: (command: string) => void) => () => void;
  };
  platform: string;
}

declare global {
  interface Window {
    vestra?: RawBridge;
  }
}

export class BridgeUnavailableError extends Error {
  constructor() {
    super(
      "The Vestra bridge is unavailable. The preload script failed to load — " +
        "check the terminal for a [renderer:error] line.",
    );
    this.name = "BridgeUnavailableError";
  }
}

function raw(): RawBridge {
  const bridge = window.vestra;
  // Fail loudly. A silently missing bridge presents as an app where nothing
  // loads and nothing explains why.
  if (!bridge) throw new BridgeUnavailableError();
  return bridge;
}

export interface TrendingGroup {
  providerId: string;
  providerName: string;
  items: MediaItem[];
  error: string | null;
}

export interface Diagnostics {
  dataDir: string;
  providers: { id: string; name: string; available: boolean }[];
  adapters: string[];
  extensions: string[];
  counts: { watchlist: number; localFiles: number };
  theme: string;
}

export interface ScanSummary {
  scanned: number;
  added: number;
  removed: number;
  errors: string[];
  matched: number;
  unmatched: number;
}

/** A work in the local library, with the files that make it up. */
export interface LibraryEntry {
  item: MediaItem;
  matched: boolean;
  files: LocalMediaFile[];
  totalBytes: number;
}

export interface MediaStreamInfo {
  index: number;
  codec: string;
  language: string | null;
  title: string | null;
  isDefault: boolean;
  isForced: boolean;
}

export interface ChapterInfo {
  startSeconds: number;
  endSeconds: number;
  title: string | null;
}

export interface SkipPoint {
  kind: "opening" | "ending";
  startSeconds: number;
  endSeconds: number;
}

export interface ProbeResult {
  durationSeconds: number | null;
  container: string | null;
  video: (MediaStreamInfo & {
    width: number | null;
    height: number | null;
    bitDepth: number | null;
  })[];
  audio: (MediaStreamInfo & { channels: number | null })[];
  subtitles: MediaStreamInfo[];
  chapters: ChapterInfo[];
  playable: { video: boolean; audio: boolean; reasons: string[] };
  skipPoints: SkipPoint[];
}

/** A track mpv is aware of, muxed or external. */
export interface MpvTrack {
  id: number;
  type: "video" | "audio" | "sub";
  title: string | null;
  language: string | null;
  codec: string | null;
  selected: boolean;
  external: boolean;
}

export interface MpvChapter {
  title: string | null;
  startSeconds: number;
}

export interface MpvState {
  loading?: boolean;
  buffering?: boolean;
  bufferedSeconds?: number | null;
  downloadBytesPerSecond?: number | null;
  running: boolean;
  idle: boolean;
  paused: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  speed: number;
  subtitleDelay: number;
  subtitleScale: number;
  ended: boolean;
  tracks: MpvTrack[];
  /** Chapters muxed into the file, in order. Usually empty. */
  chapters: MpvChapter[];
  subtitleVisible: boolean;
  error: string | null;
  subtitleError: string | null;
}

export interface MpvStatus {
  available: boolean;
  path: string | null;
  running: boolean;
}

/** What the controls window shows that mpv cannot tell it. */
export interface NowPlaying {
  loading?: boolean;
  playbackError?: string | null;
  title: string;
  episodeLabel: string | null;
  index: number;
  total: number;
  engine: "mpv" | "builtin";
  /** Opening and ending ranges for the episode playing, if any are known. */
  skips: {
    kind: "opening" | "ending";
    startSeconds: number;
    endSeconds: number;
    /** Null when the range came from the file's own chapters. */
    skipId: string | null;
  }[];
  /** Jump past a range automatically instead of offering a button. */
  autoSkip: boolean;
  seekStepSeconds?: number;
  /** Counts up per playback, so replaying one episode is not one session. */
  sessionId: number;
  /** The add-on stream this episode came from, when it offers qualities. */
  streamSource: string | null;
  /** The stream playing now: the source itself, or the chosen quality. */
  activeStream: string | null;
  animeProviders?: AnimePlayerProviders;
  /** The episode after this one, once this one is nearly over. */
  next?: {
    label: string;
    name: string | null;
    /** A small picture, as data. */
    image: string | null;
    /** It starts by itself when this one ends. */
    autoplay: boolean;
  } | null;
}

export type PlayerCommand =
  /** Do not go on to the next episode after this one. */
  | "stay"
  | "retry"
  | "next"
  | "previous"
  | "close"
  | "toggle-fullscreen"
  | "open-settings"
  | "change-source";

/** An opening or ending range, from AniSkip. */
export interface SkipInterval {
  kind: "opening" | "ending";
  startSeconds: number;
  endSeconds: number;
}

/** Where the video surface should sit, in CSS pixels within the window. */
export interface SurfaceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const bridge = {
  startup: {
    ready: (warnings: number) => raw().startup.ready(warnings),
    onSourcesReady: (listener: () => void) =>
      raw().startup.onSourcesReady(listener),
  },
  screen: {
    sources: (kind: import("../../../shared/screen").ScreenKind) =>
      raw().screen.sources(kind) as Promise<
        import("../../../shared/screen").ScreenSource[]
      >,
    season: (ref: MediaRef, season: number) =>
      raw().screen.season(
        { source: ref.source, kind: ref.kind, sourceId: ref.sourceId },
        season,
      ) as Promise<import("@vestra/types").Season | null>,
    browse: (query: {
      kind: import("../../../shared/screen").ScreenKind;
      source: string;
      query?: string;
      category?: import("@vestra/extension-host").DiscoveryCategory;
      page?: number;
      limit?: number;
      refresh?: boolean;
    }) =>
      raw().screen.browse(query) as Promise<
        import("../../../shared/screen").ScreenPage
      >,
  },
  playlists: {
    list: () => raw().playlists.list() as Promise<AnimePlaylist[]>,
    mutate: (command: PlaylistCommand) =>
      raw().playlists.mutate(command) as Promise<AnimePlaylist[]>,
  },
  anime: {
    inventories: async () =>
      (await raw().anime.inventories()) as Record<
        string,
        import("../../../shared/media-counts").EpisodeInventory
      >,
    snapshots: (ids: number[]) =>
      raw().anime.snapshots(ids) as Promise<MediaItem[]>,
    explore: (query: import("../../../shared/anime-hub").AnimeExploreQuery) =>
      raw().anime.explore(query) as Promise<
        import("../../../shared/anime-hub").AnimeExplorePage
      >,
    schedule: (query: { from: number; until: number; status: string }) =>
      raw().anime.schedule(query) as Promise<
        import("../../../shared/anime-hub").AnimeSchedulePage
      >,
    browse: (
      id: string,
      query: {
        category: import("@vestra/extension-host").DiscoveryCategory;
        page: number;
      },
    ) =>
      raw().anime.browse(id, query) as Promise<
        import("../../../shared/anime").AnimeDiscoveryPage
      >,
    title: (handle: string) => raw().anime.title(handle) as Promise<MediaItem>,
    open: (id: string, item: MediaItem) =>
      raw().anime.open(id, item) as Promise<
        import("../../../shared/anime").AnimeSourceEpisodes | null
      >,
    resolve: (id: string, ref: MediaRef) =>
      raw().anime.resolve(id, ref) as Promise<
        import("../../../shared/anime").AnimeSourceEpisodes | null
      >,
    sources: () =>
      raw().anime.sources() as Promise<
        {
          id: string;
          name: string;
          categories?: import("@vestra/extension-host").DiscoveryCategory[];
        }[]
      >,
    search: (id: string, query: string) =>
      raw().anime.search(id, query) as Promise<
        import("../../../shared/anime").AnimeSourceTitle[]
      >,
    episodes: (handle: string) =>
      raw().anime.episodes(handle) as Promise<
        import("../../../shared/anime").AnimeSourceEpisodes
      >,
  },
  sources: {
    prepareRemote: (url: string) =>
      raw().sources.prepareRemote(url) as Promise<
        import("../../../shared/sources").RemoteSourcePlan
      >,
    checkUpdates: (id: string) =>
      raw().sources.checkUpdates(id) as Promise<
        import("../../../shared/sources").RemoteSourcePlan
      >,
    applyRemote: (token: string, hosts: string[]) =>
      raw().sources.applyRemote(token, hosts),
    rollback: (id: string, revision: string, expectedHash: string) =>
      raw().sources.rollback(id, revision, expectedHash),
    list: () => raw().sources.list() as Promise<SourceSummary[]>,
    pick: () => raw().sources.pick() as Promise<PickedSource | null>,
    replace: (id: string, token: string, expectedHash: string) =>
      raw().sources.replace(id, token, expectedHash),
    install: (token: string, options: SourceOptions) =>
      raw().sources.install(token, options),
    update: (id: string, options: SourceOptions & { enabled: boolean }) =>
      raw().sources.update(id, options),
    remove: (id: string) => raw().sources.remove(id),
    check: (id: string) => raw().sources.check(id),
  },
  manga: {
    unread: async (p: string, b: string, c = false) =>
      (await raw().manga.unread(p, b, c)) as
        import("../../../shared/media-counts").ChapterCount | null,
    markChapters: async (p: string, b: string, r: boolean) =>
      (await raw().manga.markChapters(p, b, r)) as
        import("../../../shared/media-counts").ChapterCount | null,
    bookmarks: () =>
      raw().manga.bookmarks() as Promise<
        import("../../../shared/manga").MangaBookmark[]
      >,
    bookmark: async (
      kind: "source" | "catalogue",
      source: string,
      id: string,
      saved: boolean,
    ) => {
      await raw().manga.bookmark(kind, source, id, saved);
    },
    book: (p: string, id: string, title?: string) =>
      raw().manga.book(p, id, title) as Promise<
        import("../../../shared/manga").MangaBook
      >,
    resolve: (
      p: string,
      selection: import("../../../shared/manga").MangaSelection,
    ) =>
      raw().manga.resolve(p, selection) as Promise<
        import("../../../shared/manga").MangaBook | null
      >,
    info: (p: string, id: string) =>
      raw().manga.info(p, id) as Promise<
        import("../../../shared/manga").MangaInformation | null
      >,
    details: (id: number) =>
      raw().manga.details(id) as Promise<
        import("../../../shared/manga").MangaInformation | null
      >,
    catalogueCover: (id: number) =>
      raw().manga.catalogueCover(id) as Promise<string>,
    discover: (filters: import("../../../shared/manga").MangaDiscoveryQuery) =>
      raw().manga.discover(filters) as Promise<
        import("../../../shared/manga").MangaDiscoveryPage
      >,
    recent: (p: string) =>
      raw().manga.recent(p) as Promise<
        import("../../../shared/manga").MangaRecent
      >,
    sources: async () =>
      (await raw().manga.sources()) as { id: string; name: string }[],
    searchPage: async (p: string, q: string, page: number) =>
      (await raw().manga.searchPage(
        p,
        q,
        page,
      )) as import("../../../shared/manga").MangaSearchPage,
    search: async (p: string, q: string) =>
      (await raw().manga.search(
        p,
        q,
      )) as import("../../../shared/manga").MangaBook[],
    chapters: async (p: string, b: string) =>
      (await raw().manga.chapters(
        p,
        b,
      )) as import("../../../shared/manga").MangaChapter[],
    pages: async (p: string, b: string, c: string) =>
      (await raw().manga.pages(
        p,
        b,
        c,
      )) as import("../../../shared/manga").MangaPage[],
    image: async (h: string) => (await raw().manga.image(h)) as string,
    downloadChapter: async (request: {
      provider: string;
      book: string;
      chapter: string;
      title: string;
    }) => {
      await raw().manga.downloadChapter(request);
    },
    cover: (p: string, b: string, refresh = false) =>
      raw().manga.cover(p, b, refresh) as Promise<
        import("../../../shared/manga").MangaBook
      >,
    progress: async (p: string, b: string) =>
      (await raw().manga.progress(p, b)) as
        import("../../../shared/manga").ReadingProgress | null,
    save: async (p: string, b: string, c: string, n: number) => {
      await raw().manga.save(p, b, c, n);
    },
  },
  platform: (): string => raw().platform,

  window: {
    minimize: () => raw().window.minimize(),
    toggleMaximize: () => raw().window.toggleMaximize(),
    close: () => raw().window.close(),

    /** Returns the state the window actually ended up in. */
    setFullscreen: async (value: boolean): Promise<boolean> =>
      (await raw().window.setFullscreen(value)) === true,

    isFullscreen: async (): Promise<boolean> =>
      (await raw().window.isFullscreen()) === true,
  },

  updates: {
    state: async () => (await raw().updates.state()) as AppUpdateState,
    installedNotes: async () => String(await raw().updates.installedNotes()),
    check: async () => (await raw().updates.check()) as AppUpdateState,
    download: async () => (await raw().updates.download()) as AppUpdateState,
    install: async () => (await raw().updates.install()) as AppUpdateState,
    onChanged: (listener: (state: AppUpdateState) => void) =>
      raw().updates.onChanged((state) => listener(state as AppUpdateState)),
  },
  app: {
    playbackDiagnostics: async () =>
      (await raw().app.playbackDiagnostics()) as PlaybackDiagnostic[],
    copyPlaybackDiagnostics: () => raw().app.copyPlaybackDiagnostics(),
    sourceHealth: async () =>
      (await raw().app.sourceHealth()) as SourceHealth[],
    version: async (): Promise<string> => String(await raw().app.getVersion()),
    dataDir: async (): Promise<string> => String(await raw().app.getDataDir()),
    diagnostics: async (): Promise<Diagnostics> =>
      (await raw().app.diagnostics()) as Diagnostics,
  },

  shell: {
    copyText: (text: string) => raw().shell.copyText(text),
    openExternal: async (url: string): Promise<void> => {
      await raw().shell.openExternal(url);
    },
  },

  torrents: {
    lstStatus: async () =>
      (await raw().torrents.lstStatus()) as {
        configured: boolean;
        encryptionAvailable: boolean;
        loadError: boolean;
      },
    saveLst: (token: string | null) => raw().torrents.saveLst(token),
    torrentClawStatus: async () =>
      (await raw().torrents.torrentClawStatus()) as {
        configured: boolean;
        encryptionAvailable: boolean;
        loadError: boolean;
      },
    saveTorrentClaw: (key: string | null) =>
      raw().torrents.saveTorrentClaw(key),
    configuration: async () =>
      (await raw().torrents.configuration()) as TorrentConfiguration,
    save: (value: { url: string; username: string; password: string } | null) =>
      raw().torrents.save(value),
    test: async () =>
      (await raw().torrents.test()) as import("@vestra/types").QbittorrentStatus,
    list: async () =>
      (await raw().torrents.list()) as import("@vestra/types").Torrent[],
    downloadEpisode: (value: {
      locator: string;
      title: string;
      identity: string;
    }) => raw().torrents.downloadEpisode(value),
    offlineList: async () =>
      (await raw().torrents.offlineList()) as import("../../../shared/offline-downloads").OfflineDownload[],
    offlineVideo: async (id: string) =>
      (await raw().torrents.offlineVideo(
        id,
      )) as import("../../../shared/offline-downloads").OfflineVideo,
    offlineRemove: async (
      value: import("../../../shared/offline-downloads").OfflineRemoval,
    ) =>
      (await raw().torrents.offlineRemove(
        value,
      )) as import("../../../shared/offline-downloads").OfflineRemoved,
    offlineClearMissing: async () =>
      (await raw().torrents.offlineClearMissing()) as number,
    searchPlugins: async () =>
      (await raw().torrents.searchPlugins()) as { id: string; name: string }[],
    search: async (value: { query: string; plugin: string }) =>
      (await raw().torrents.search(value)) as {
        name: string;
        link: string;
        seeds: number | null;
      }[],
    verifyOffline: async (hash: string) =>
      (await raw().torrents.verifyOffline(hash)) as {
        available: number;
        unavailable: number;
      },
    add: (urls: string[]) => raw().torrents.add(urls),
    pause: (hash: string) => raw().torrents.pause(hash),
    resume: (hash: string) => raw().torrents.resume(hash),
  },
  anilistAccount: {
    sync: async () =>
      (await raw().anilistAccount.sync()) as import("../../../shared/anilist-account").AniListAccountStatus,
    lists: async () =>
      (await raw().anilistAccount.lists()) as import("../../../shared/anilist-sync").AniListRemoteEntry[],
    change: async (
      value: Omit<import("../../../shared/anilist-sync").AniListChange, "at">,
    ) =>
      (await raw().anilistAccount.change(
        value,
      )) as import("../../../shared/anilist-account").AniListAccountStatus,
    status: async () =>
      (await raw().anilistAccount.status()) as import("../../../shared/anilist-account").AniListAccountStatus,
    signIn: async () =>
      (await raw().anilistAccount.signIn()) as import("../../../shared/anilist-account").AniListAccountStatus,
    cancelSignIn: async () =>
      (await raw().anilistAccount.cancelSignIn()) as import("../../../shared/anilist-account").AniListAccountStatus,
    onChanged: (
      listener: (
        value: import("../../../shared/anilist-account").AniListAccountStatus,
      ) => void,
    ) =>
      raw().anilistAccount.onChanged((value) =>
        listener(
          value as import("../../../shared/anilist-account").AniListAccountStatus,
        ),
      ),
    disconnect: async () =>
      (await raw().anilistAccount.disconnect()) as import("../../../shared/anilist-account").AniListAccountStatus,
    backup: async () =>
      (await raw().anilistAccount.backup()) as import("../../../shared/anilist-account").AniListAccountStatus,
    exportLatest: async () =>
      (await raw().anilistAccount.exportLatest()) as boolean,
  },
  backups: {
    list: async () => (await raw().backups.list()) as BackupOverview,
    create: async () => (await raw().backups.create()) as BackupOverview,
    /** False when the save window was closed. */
    exportFile: async () => (await raw().backups.exportFile()) as boolean,
    /** Null when the open window was closed. */
    chooseFile: async () =>
      (await raw().backups.chooseFile()) as BackupInfo | null,
    /** Vestra restarts right after this. */
    restore: async (request: { id: string; parts: BackupPart[] }) => {
      await raw().backups.restore(request);
    },
    onChanged: (listener: () => void) => raw().backups.onChanged(listener),
  },
  settings: {
    pickImage: async () => (await raw().settings.pickImage()) as string | null,
    exportLocal: async () => (await raw().settings.exportLocal()) as boolean,
    importLocal: async () =>
      (await raw().settings.importLocal()) as Settings | null,
    folderStatus: async () =>
      (await raw().settings.folderStatus()) as {
        id: string;
        available: boolean;
      }[],
    patch: async (value: SettingsPatch) =>
      (await raw().settings.patch(value)) as Settings,
    onChanged: (listener: (value: Settings) => void) =>
      raw().settings.onChanged((value) => listener(value as Settings)),

    tmdbStatus: async () =>
      (await raw().settings.tmdbStatus()) as {
        configured: boolean;
        saved: boolean;
        encryptionAvailable: boolean;
        loadError: boolean;
        source: string;
      },
    saveTmdb: async (value: { accessToken: string; apiKey: string } | null) =>
      raw().settings.saveTmdb(value),
    get: async (): Promise<Settings> =>
      (await raw().settings.get()) as Settings,
    save: async (settings: Settings): Promise<Settings> =>
      (await raw().settings.save(settings)) as Settings,
  },

  subtitleFonts: {
    search: async (query: string): Promise<string[]> =>
      raw().subtitleFonts.search(query),
    install: async (family: string): Promise<string> =>
      raw().subtitleFonts.install(family),
    installed: async (): Promise<string[]> => raw().subtitleFonts.installed(),
  },

  media: {
    search: async (
      query: string,
      kinds: MediaKind[] = [],
    ): Promise<SearchResponse> =>
      (await raw().media.search({ query, kinds })) as SearchResponse,

    trending: async (kind: MediaKind): Promise<TrendingGroup[]> =>
      (await raw().media.trending(kind)) as TrendingGroup[],

    details: async (item: MediaRef): Promise<MediaDetails | null> =>
      (await raw().media.details(item)) as MediaDetails | null,

    streamQualities: async (locator: string) =>
      unwrapPlaybackReply<{ locator: string; label: string }[]>(
        await raw().media.streamQualities(locator),
      ),
    resolvePlayback: async (
      item: MediaRef,
      source?: string,
    ): Promise<PlaybackSource[]> =>
      unwrapPlaybackReply<PlaybackSource[]>(
        await raw().media.resolvePlayback(item, source),
      ),

    probe: async (fileId: string): Promise<ProbeResult> =>
      (await raw().media.probe(fileId)) as ProbeResult,

    probeAvailable: async (): Promise<{
      available: boolean;
      path: string | null;
    }> =>
      (await raw().media.probeAvailable()) as {
        available: boolean;
        path: string | null;
      },

    /** Community-sourced opening and ending timings. Empty when unknown. */
    skipTimes: async (request: {
      source: string;
      sourceId: string;
      seasonNumber: number;
      episodeNumber: number;
      episodeLengthSeconds?: number;
    }): Promise<SkipInterval[]> =>
      (await raw().media.skipTimes(request)) as SkipInterval[],

    /** Vote a wrong timing down. Resolves false if the vote did not land. */
    reportSkip: async (skipId: string): Promise<boolean> =>
      (await raw().media.reportSkip(skipId)) as boolean,
  },

  watchlist: {
    list: async (): Promise<WatchlistEntry[]> =>
      (await raw().watchlist.list()) as WatchlistEntry[],

    add: async (
      item: MediaItem,
      status?: WatchlistStatus,
      automatic = false,
    ): Promise<WatchlistEntry[]> =>
      (await raw().watchlist.add({
        item,
        status,
        automatic,
      })) as WatchlistEntry[],

    remove: async (ref: MediaRef): Promise<WatchlistEntry[]> =>
      (await raw().watchlist.remove(ref)) as WatchlistEntry[],
  },

  continueShelf: {
    list: async () =>
      continueDismissalsSchema.parse(await raw().continueShelf.list()),
    dismiss: async (target: ContinueTarget) =>
      continueDismissalsSchema.parse(await raw().continueShelf.dismiss(target)),
    restore: async (target: ContinueTarget) =>
      continueDismissalsSchema.parse(await raw().continueShelf.restore(target)),
  },
  progress: {
    all: async (): Promise<Record<string, WatchProgress>> =>
      (await raw().progress.all()) as Record<string, WatchProgress>,

    save: async (input: {
      ref: MediaRef;
      episodeId?: string | null;
      episodeNumber?: number | null;
      seasonNumber?: number | null;
      positionSeconds: number;
      durationSeconds: number;
    }): Promise<WatchProgress> =>
      (await raw().progress.save(input)) as WatchProgress,

    clear: async (ref: MediaRef): Promise<void> => {
      await raw().progress.clear(ref);
    },
  },

  bookmarks: {
    all: async (): Promise<Record<string, EpisodeBookmark>> =>
      (await raw().bookmarks.all()) as Record<string, EpisodeBookmark>,

    toggle: async (input: {
      ref: MediaRef;
      episodeId?: string | null;
    }): Promise<{
      bookmarked: boolean;
      entries: Record<string, EpisodeBookmark>;
    }> =>
      (await raw().bookmarks.toggle(input)) as {
        bookmarked: boolean;
        entries: Record<string, EpisodeBookmark>;
      },
  },

  history: {
    list: async (): Promise<HistoryEntry[]> =>
      (await raw().history.list()) as HistoryEntry[],

    add: async (input: {
      item: MediaItem;
      episodeId?: string | null;
      episodeNumber?: number | null;
      positionSeconds?: number;
      completed?: boolean;
    }): Promise<HistoryEntry[]> =>
      (await raw().history.add(input)) as HistoryEntry[],

    clear: async (): Promise<void> => {
      await raw().history.clear();
    },
  },

  library: {
    files: async (): Promise<LocalMediaFile[]> =>
      (await raw().library.files()) as LocalMediaFile[],

    entries: async (): Promise<LibraryEntry[]> =>
      (await raw().library.entries()) as LibraryEntry[],

    folders: async (): Promise<LocalFolder[]> =>
      (await raw().library.folders()) as LocalFolder[],

    /** Returns null when the user cancels the native picker. */
    pickFolder: async (): Promise<LocalFolder[] | null> =>
      (await raw().library.pickFolder()) as LocalFolder[] | null,

    removeFolder: async (id: string): Promise<LocalFolder[]> =>
      (await raw().library.removeFolder(id)) as LocalFolder[],

    scan: async (): Promise<ScanSummary> =>
      (await raw().library.scan()) as ScanSummary,

    /** Re-identify every file, including ones already matched. */
    rematch: async (): Promise<{
      matched: number;
      unmatched: number;
      reidentified: number;
      remapped: number;
    }> =>
      (await raw().library.rematch()) as {
        matched: number;
        unmatched: number;
        reidentified: number;
        remapped: number;
      },

    /** Returns an unsubscribe function. */
    onChanged: (listener: () => void): (() => void) =>
      raw().library.onChanged(listener),
  },

  plugins: {
    preview: async (id: string, panel: string, item: string) =>
      z
        .string()
        .max(2800000)
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
        .nullable()
        .parse(await raw().plugins.preview(id, panel, item)),
    list: async () =>
      z
        .array(pluginSummarySchema)
        .max(100)
        .parse(await raw().plugins.list()),
    panel: async (
      id: string,
      panel: string,
      animeId?: number,
      mangaId?: number,
    ) =>
      pluginPanelSchema.parse(
        await raw().plugins.panel(id, panel, animeId, mangaId),
      ),
    action: async (id: string, panel: string, action: string) =>
      pluginPanelSchema.parse(await raw().plugins.action(id, panel, action)),
  },
  extensions: {
    checkUpdates: async (): Promise<ExtensionUpdateSummary[]> =>
      (await raw().extensions.checkUpdates()) as ExtensionUpdateSummary[],
    prepareUpdate: async (id: string): Promise<ExtensionUpdateReview> =>
      (await raw().extensions.prepareUpdate(id)) as ExtensionUpdateReview,
    applyUpdate: async (
      token: string,
      granted: string[],
    ): Promise<InstalledExtension> =>
      (await raw().extensions.applyUpdate(
        token,
        granted,
      )) as InstalledExtension,
    setEnabled: (id: string, enabled: boolean) =>
      raw().extensions.setEnabled(id, enabled),
    list: async (): Promise<string[]> =>
      (await raw().extensions.list()) as string[],
    call: (
      extensionId: string,
      method: string,
      args: unknown[] = [],
    ): Promise<unknown> => raw().extensions.call(extensionId, method, args),

    installed: async (): Promise<InstalledExtension[]> =>
      (await raw().extensions.installed()) as InstalledExtension[],

    registries: async (): Promise<string[]> =>
      (await raw().extensions.registries()) as string[],

    setRegistries: async (urls: string[]): Promise<string[]> =>
      (await raw().extensions.setRegistries(urls)) as string[],

    browse: async (): Promise<BrowseResult> =>
      (await raw().extensions.browse()) as BrowseResult,

    /** Reads the manifest so the user can see what they are agreeing to. */
    prepare: async (
      candidate: InstallCandidate | string,
    ): Promise<import("../../../shared/extensions").ExtensionReview> =>
      (await raw().extensions.prepare(
        candidate,
      )) as import("../../../shared/extensions").ExtensionReview,

    install: async (request: {
      candidate: InstallCandidate;
      granted: string[];
    }): Promise<InstalledExtension> =>
      (await raw().extensions.install(request)) as InstalledExtension,

    uninstall: async (id: string): Promise<InstalledExtension[]> =>
      (await raw().extensions.uninstall(id)) as InstalledExtension[],

    /** Opens the OS folder picker. Null when the user cancels. */
    pickUnpacked: async (): Promise<InstallPlan | null> =>
      (await raw().extensions.pickUnpacked()) as InstallPlan | null,

    installUnpacked: async (request: {
      folder: string;
      granted: string[];
    }): Promise<InstalledExtension> =>
      (await raw().extensions.installUnpacked(request)) as InstalledExtension,
  },

  mpv: {
    status: async (): Promise<MpvStatus> =>
      (await raw().mpv.status()) as MpvStatus,

    /** Begin receiving state pushes and get the current state in one call. */
    subscribe: async (): Promise<MpvState> =>
      (await raw().mpv.subscribe()) as MpvState,

    open: async (request: {
      fileId?: string;
      streamLocator?: string;
      startSeconds?: number;
      rect: SurfaceRect;
    }): Promise<MpvState> =>
      unwrapPlaybackReply<MpvState>(await raw().mpv.open(request)),

    setRect: async (rect: SurfaceRect): Promise<void> => {
      await raw().mpv.setRect(rect);
    },

    play: async (): Promise<void> => {
      await raw().mpv.play();
    },

    pause: async (): Promise<void> => {
      await raw().mpv.pause();
    },

    seek: async (seconds: number): Promise<void> => {
      await raw().mpv.seek(seconds);
    },

    /** Offset from mpv's own position, so repeated presses accumulate. */
    seekBy: async (delta: number): Promise<void> => {
      await raw().mpv.seekBy(delta);
    },

    setVolume: async (volume: number): Promise<void> => {
      await raw().mpv.setVolume(volume);
    },

    setMuted: async (muted: boolean): Promise<void> => {
      await raw().mpv.setMuted(muted);
    },

    setSpeed: async (speed: number): Promise<void> => {
      await raw().mpv.setSpeed(speed);
    },

    setSubtitleDelay: async (seconds: number): Promise<void> => {
      await raw().mpv.setSubtitleDelay(seconds);
    },

    setSubtitlePosition: async (position: number): Promise<void> => {
      await raw().mpv.setSubtitlePosition(position);
    },
    setSubtitleScale: async (scale: number): Promise<void> => {
      await raw().mpv.setSubtitleScale(scale);
    },

    setSubtitleStyleOverride: async (enabled: boolean): Promise<void> => {
      await raw().mpv.setSubtitleStyleOverride(enabled);
    },

    setSubtitleFont: async (family: string | null): Promise<void> => {
      await raw().mpv.setSubtitleFont(family);
    },

    setSubtitleColor: async (color: string | null): Promise<void> => {
      await raw().mpv.setSubtitleColor(color);
    },

    /** Step the video surface aside so an overlay can be seen. */
    setSurfaceVisible: async (visible: boolean): Promise<void> => {
      await raw().mpv.setSurfaceVisible(visible);
    },

    selectTrack: async (
      type: "audio" | "sub" | "video",
      id: number | null,
    ): Promise<void> => {
      await raw().mpv.selectTrack({ type, id });
    },

    setSubtitleVisible: async (visible: boolean): Promise<void> => {
      await raw().mpv.setSubtitleVisible(visible);
    },

    close: async (): Promise<void> => {
      await raw().mpv.close();
    },

    onState: (listener: (state: MpvState) => void): (() => void) =>
      raw().mpv.onState((state) => listener(state as MpvState)),
  },

  player: {
    setNowPlaying: async (value: NowPlaying): Promise<void> => {
      await raw().player.setNowPlaying(value);
    },

    getNowPlaying: async (): Promise<NowPlaying | null> =>
      (await raw().player.getNowPlaying()) as NowPlaying | null,

    send: async (command: PlayerCommand): Promise<void> => {
      await raw().player.send(command);
    },

    /** Return focus to the interface window, which owns the shortcuts. */
    focus: async (): Promise<void> => {
      await raw().player.focus();
    },

    /** Move the window beneath the player by a pointer delta. */
    drag: async (phase: "start" | "move", dx = 0, dy = 0): Promise<void> => {
      await raw().player.drag({ phase, dx, dy });
    },

    toggleMaximize: async (): Promise<void> => {
      await raw().player.toggleMaximize();
    },

    /** Whether the overlay should receive pointer events at all. */
    setInteractive: async (interactive: boolean): Promise<void> => {
      await raw().player.setInteractive(interactive);
    },

    onNowPlaying: (
      listener: (value: NowPlaying | null) => void,
    ): (() => void) =>
      raw().player.onNowPlaying((value) =>
        listener(value as NowPlaying | null),
      ),

    onCommand: (listener: (command: PlayerCommand) => void): (() => void) =>
      raw().player.onCommand((command) => listener(command as PlayerCommand)),

    /** Ask the catalogue window to play the episode on another quality. */
    setQuality: async (locator: string): Promise<void> => {
      await raw().player.setQuality(locator);
    },

    onQuality: (listener: (locator: string) => void): (() => void) =>
      raw().player.onQuality(listener),

    setAnimeProvider: async (choice: AnimeProviderChoice): Promise<void> => {
      await raw().player.setAnimeProvider(choice);
    },

    onAnimeProvider: (
      listener: (choice: AnimeProviderChoice) => void,
    ): (() => void) =>
      raw().player.onAnimeProvider((choice) =>
        listener(choice as AnimeProviderChoice),
      ),
  },
};

export type SettingsPatch = import("@vestra/types").SettingsPatch;

export interface TorrentConfiguration {
  configured: boolean;
  saved: boolean;
  loadError: boolean;
  encryptionAvailable: boolean;
  url: string;
  username: string;
  source: string;
}
