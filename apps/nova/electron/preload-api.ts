import { ipcRenderer } from "electron";

/**
 * Preload bridge.
 *
 * Context isolation is on, so the renderer gets exactly this object and nothing
 * else — no `require`, no Node globals, no arbitrary IPC. Every method maps to
 * a channel explicitly registered in the main process, and the main process
 * re-validates every payload rather than trusting that it came from here.
 *
 * Types stay loose (`unknown`). Importing `@vestra/types` would pull zod into
 * the preload bundle, which runs privileged and before the sandbox applies;
 * the renderer can narrow these itself.
 */

/** Electron prefixes every failure with the channel name, which means nothing to
 * the person reading it. */
const invoke = (channel: string, ...args: unknown[]): Promise<unknown> =>
  ipcRenderer.invoke(channel, ...args).catch((error: unknown) => {
    throw new Error(
      (error instanceof Error ? error.message : String(error)).replace(
        /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
        "",
      ),
    );
  });

export const api = {
  startup: {
    ready: (warnings: number) => invoke("startup:renderer-ready", warnings),
    onSourcesReady: (listener: () => void) => {
      const handler = () => listener();
      ipcRenderer.on("startup:sources-ready", handler);
      return () => ipcRenderer.removeListener("startup:sources-ready", handler);
    },
  },
  updates: {
    state: () => invoke("updates:state"),
    installedNotes: () => invoke("updates:installed-notes"),
    check: () => invoke("updates:check"),
    download: () => invoke("updates:download"),
    install: () => invoke("updates:install"),
    onChanged: (listener: (state: unknown) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: unknown) =>
        listener(state);
      ipcRenderer.on("updates:changed", handler);
      return () => ipcRenderer.removeListener("updates:changed", handler);
    },
  },
  screen: {
    sources: (kind: string) => invoke("screen:sources", kind),
    browse: (query: unknown) => invoke("screen:browse", query),
    season: (ref: unknown, season: number) =>
      invoke("screen:season", ref, season),
  },
  playlists: {
    list: () => invoke("anime:playlists"),
    mutate: (command: unknown) => invoke("anime:playlist-command", command),
  },
  anime: {
    inventories: () => invoke("anime:inventories"),
    snapshots: (ids: number[]) => invoke("anime:snapshots", ids),
    explore: (query: unknown) => invoke("anime:explore", query),
    schedule: (query: unknown) => invoke("anime:schedule", query),
    browse: (id: string, query: unknown) => invoke("anime:browse", id, query),
    open: (id: string, item: unknown) => invoke("anime:open", id, item),
    resolve: (id: string, ref: unknown) => invoke("anime:resolve", id, ref),
    sources: () => invoke("anime:sources"),
    search: (id: string, query: string) => invoke("anime:search", id, query),
    title: (handle: string) => invoke("anime:title", handle),
    episodes: (handle: string) => invoke("anime:episodes", handle),
  },
  sources: {
    prepareRemote: (url: string) => invoke("sources:remote-prepare", url),
    checkUpdates: (id: string) => invoke("sources:remote-check", id),
    applyRemote: (token: string, hosts: string[]) =>
      invoke("sources:remote-apply", token, hosts),
    rollback: (id: string, revision: string, expectedHash: string) =>
      invoke("sources:rollback", id, revision, expectedHash),
    list: () => invoke("sources:list"),
    pick: () => invoke("sources:pick"),
    replace: (id: string, token: string, expectedHash: string) =>
      invoke("sources:replace", id, token, expectedHash),
    install: (token: string, options: unknown) =>
      invoke("sources:install", token, options),
    update: (id: string, options: unknown) =>
      invoke("sources:update", id, options),
    remove: (id: string) => invoke("sources:remove", id),
    check: (id: string) => invoke("sources:check", id),
  },
  manga: {
    unread: (p: string, b: string, c: boolean) =>
      invoke("manga:unread", p, b, c),
    markChapters: (p: string, b: string, r: boolean) =>
      invoke("manga:mark-chapters", p, b, r),
    bookmarks: () => invoke("manga:bookmarks"),
    bookmark: (kind: string, source: string, id: string, saved: boolean) =>
      invoke("manga:bookmark", kind, source, id, saved),
    book: (p: string, id: string, title?: string) =>
      invoke("manga:book", p, id, title),
    resolve: (p: string, selection: unknown) =>
      invoke("manga:resolve", p, selection),
    info: (p: string, id: string) => invoke("manga:info", p, id),
    details: (id: number) => invoke("manga:details", id),
    discover: (filters: unknown) => invoke("manga:discover", filters),
    catalogueCover: (id: number) => invoke("manga:catalogue-cover", id),
    sources: () => invoke("manga:sources"),
    recent: (p: string) => invoke("manga:recent", p),
    search: (p: string, q: string) => invoke("manga:search", p, q),
    searchPage: (p: string, q: string, page: number) =>
      invoke("manga:search-page", p, q, page),
    chapters: (p: string, b: string) => invoke("manga:chapters", p, b),
    pages: (p: string, b: string, c: string) => invoke("manga:pages", p, b, c),
    downloadChapter: (request: unknown) =>
      invoke("manga:download-chapter", request),
    image: (h: string) => invoke("manga:image", h),
    cover: (p: string, b: string, refresh: boolean) =>
      invoke("manga:cover", p, b, refresh),
    progress: (p: string, b: string) => invoke("manga:progress", p, b),
    save: (p: string, b: string, c: string, n: number) =>
      invoke("manga:save", p, b, c, n),
  },
  window: {
    minimize: () => invoke("window:minimize"),
    toggleMaximize: () => invoke("window:toggle-maximize"),
    close: () => invoke("window:close"),
    setFullscreen: (value: boolean): Promise<unknown> =>
      invoke("window:set-fullscreen", value),
    isFullscreen: (): Promise<unknown> => invoke("window:is-fullscreen"),
  },

  app: {
    getVersion: (): Promise<unknown> => invoke("app:version"),
    getDataDir: (): Promise<unknown> => invoke("app:data-dir"),
    /** Aggregate status: providers, adapters, extensions, counts. */
    diagnostics: (): Promise<unknown> => invoke("diagnostics:report"),
    playbackDiagnostics: () => invoke("diagnostics:playback"),
    copyPlaybackDiagnostics: () => invoke("diagnostics:copy"),
    sourceHealth: () => invoke("diagnostics:sources"),
  },

  shell: {
    copyText: (text: string) => invoke("shell:copy-text", text),
    openExternal: (url: string): Promise<unknown> =>
      invoke("shell:open-external", url),
  },

  torrents: {
    lstStatus: () => invoke("torrents:lst-status"),
    saveLst: (token: string | null) => invoke("torrents:lst-save", token),
    torrentClawStatus: () => invoke("torrents:torrentclaw-status"),
    saveTorrentClaw: (key: string | null) =>
      invoke("torrents:torrentclaw-save", key),
    configuration: () => invoke("torrents:configuration"),
    save: (value: unknown) => invoke("torrents:save", value),
    test: () => invoke("torrents:test"),
    list: () => invoke("torrents:list"),
    downloadEpisode: (value: unknown) => invoke("downloads:episode", value),
    offlineList: () => invoke("torrents:offline-list"),
    offlineVideo: (id: string) => invoke("torrents:offline-video", id),
    offlineRemove: (value: unknown) => invoke("torrents:offline-remove", value),
    offlineClearMissing: () => invoke("torrents:offline-clear-missing"),
    searchPlugins: () => invoke("torrents:search-plugins"),
    search: (value: unknown) => invoke("torrents:search", value),
    verifyOffline: (hash: string) => invoke("torrents:verify-offline", hash),
    add: (urls: string[]) => invoke("torrents:add", urls),
    pause: (hash: string) => invoke("torrents:pause", hash),
    resume: (hash: string) => invoke("torrents:resume", hash),
  },
  anilistAccount: {
    sync: () => invoke("anilist-account:sync"),
    lists: () => invoke("anilist-account:lists"),
    change: (value: unknown) => invoke("anilist-account:change", value),
    status: () => invoke("anilist-account:status"),
    signIn: () => invoke("anilist-account:sign-in"),
    cancelSignIn: () => invoke("anilist-account:cancel-sign-in"),
    onChanged: (listener: (value: unknown) => void) => {
      const handler = (_event: unknown, value: unknown) => listener(value);
      ipcRenderer.on("anilist-account:changed", handler);
      return () =>
        ipcRenderer.removeListener("anilist-account:changed", handler);
    },
    disconnect: () => invoke("anilist-account:disconnect"),
    backup: () => invoke("anilist-account:backup"),
    exportLatest: () => invoke("anilist-account:export"),
  },
  backups: {
    list: () => invoke("backups:list"),
    create: () => invoke("backups:create"),
    exportFile: () => invoke("backups:export"),
    chooseFile: () => invoke("backups:choose"),
    restore: (request: unknown) => invoke("backups:restore", request),
    onChanged: (listener: () => void) => {
      const handler = () => listener();
      ipcRenderer.on("backups:changed", handler);
      return () => ipcRenderer.removeListener("backups:changed", handler);
    },
  },
  settings: {
    pickImage: () => invoke("settings:pick-image"),
    exportLocal: () => invoke("settings:export-local"),
    importLocal: () => invoke("settings:import-local"),
    folderStatus: () => invoke("library:folder-status"),
    patch: (value: unknown) => invoke("settings:patch", value),
    onChanged: (listener: (value: unknown) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, value: unknown) =>
        listener(value);
      ipcRenderer.on("settings:changed", handler);
      return () => ipcRenderer.removeListener("settings:changed", handler);
    },
    tmdbStatus: () => invoke("settings:tmdb-status"),
    saveTmdb: (value: unknown) => invoke("settings:tmdb-save", value),
    get: (): Promise<unknown> => invoke("settings:get"),
    save: (settings: unknown): Promise<unknown> =>
      invoke("settings:save", settings),
  },

  media: {
    streamQualities: (locator: string) => invoke("playback:qualities", locator),
    search: (query: unknown): Promise<unknown> => invoke("search:run", query),
    trending: (kind: unknown): Promise<unknown> =>
      invoke("media:trending", kind),
    details: (item: unknown): Promise<unknown> => invoke("media:details", item),
    resolvePlayback: (item: unknown, source?: string): Promise<unknown> =>
      invoke("playback:resolve", item, source),
    probe: (fileId: string): Promise<unknown> => invoke("media:probe", fileId),
    probeAvailable: (): Promise<unknown> => invoke("media:probe-available"),
    skipTimes: (request: unknown): Promise<unknown> =>
      invoke("media:skip-times", request),
    reportSkip: (skipId: string): Promise<unknown> =>
      invoke("media:report-skip", skipId),
  },

  /**
   * The mpv playback engine.
   *
   * `onState` is the one push channel in the bridge: mpv reports position
   * several times a second, and polling that over `invoke` would be a round
   * trip per frame. The listener is wrapped so the renderer never receives
   * Electron's event object, only the payload.
   */
  subtitleFonts: {
    search: (query: string): Promise<unknown> =>
      invoke("subtitle-fonts:search", query),
    install: (family: string): Promise<unknown> =>
      invoke("subtitle-fonts:install", family),
    installed: (): Promise<unknown> => invoke("subtitle-fonts:installed"),
  },
  mpv: {
    status: (): Promise<unknown> => invoke("mpv:status"),
    subscribe: (): Promise<unknown> => invoke("mpv:subscribe"),
    open: (request: unknown): Promise<unknown> => invoke("mpv:open", request),
    setRect: (rect: unknown): Promise<unknown> => invoke("mpv:set-rect", rect),
    play: (): Promise<unknown> => invoke("mpv:play"),
    pause: (): Promise<unknown> => invoke("mpv:pause"),
    seek: (seconds: number): Promise<unknown> => invoke("mpv:seek", seconds),
    seekBy: (delta: number): Promise<unknown> => invoke("mpv:seek-by", delta),
    setVolume: (volume: number): Promise<unknown> =>
      invoke("mpv:set-volume", volume),
    setMuted: (muted: boolean): Promise<unknown> =>
      invoke("mpv:set-muted", muted),
    setSpeed: (speed: number): Promise<unknown> =>
      invoke("mpv:set-speed", speed),
    setSubtitleDelay: (seconds: number): Promise<unknown> =>
      invoke("mpv:set-subtitle-delay", seconds),
    setSubtitlePosition: (position: number): Promise<unknown> =>
      invoke("mpv:set-subtitle-position", position),
    setSubtitleScale: (scale: number): Promise<unknown> =>
      invoke("mpv:set-subtitle-scale", scale),
    setSubtitleStyleOverride: (enabled: boolean): Promise<unknown> =>
      invoke("mpv:set-subtitle-style-override", enabled),
    setSubtitleFont: (family: string | null): Promise<unknown> =>
      invoke("mpv:set-subtitle-font", family),
    setSubtitleColor: (color: string | null): Promise<unknown> =>
      invoke("mpv:set-subtitle-color", color),
    setSurfaceVisible: (visible: boolean): Promise<unknown> =>
      invoke("mpv:set-surface-visible", visible),
    selectTrack: (selection: unknown): Promise<unknown> =>
      invoke("mpv:select-track", selection),
    setSubtitleVisible: (visible: boolean): Promise<unknown> =>
      invoke("mpv:set-subtitle-visible", visible),
    close: (): Promise<unknown> => invoke("mpv:close"),
    onState: (listener: (state: unknown) => void): (() => void) => {
      const wrapped = (_event: unknown, state: unknown) => listener(state);
      ipcRenderer.on("mpv:state", wrapped);
      return () => ipcRenderer.off("mpv:state", wrapped);
    },
  },

  /**
   * The link between the catalogue window and the controls window.
   *
   * The controls float in their own transparent window above mpv's video
   * surface, so anything they need that mpv does not report has to travel
   * through here.
   */
  player: {
    setNowPlaying: (value: unknown): Promise<unknown> =>
      invoke("player:set-now-playing", value),
    getNowPlaying: (): Promise<unknown> => invoke("player:get-now-playing"),
    send: (command: string): Promise<unknown> =>
      invoke("player:command", command),
    focus: (): Promise<unknown> => invoke("player:focus"),
    drag: (payload: unknown): Promise<unknown> =>
      invoke("player:drag", payload),
    toggleMaximize: (): Promise<unknown> => invoke("player:toggle-maximize"),
    setInteractive: (interactive: boolean): Promise<unknown> =>
      invoke("player:set-interactive", interactive),
    setQuality: (locator: string): Promise<unknown> =>
      invoke("player:set-quality", { locator }),
    setAnimeProvider: (choice: unknown): Promise<unknown> =>
      invoke("player:set-anime-provider", choice),
    onAnimeProvider: (listener: (choice: unknown) => void): (() => void) => {
      const wrapped = (_event: unknown, choice: unknown) => listener(choice);
      ipcRenderer.on("player:anime-provider", wrapped);
      return () => ipcRenderer.off("player:anime-provider", wrapped);
    },
    onNowPlaying: (listener: (value: unknown) => void): (() => void) => {
      const wrapped = (_event: unknown, value: unknown) => listener(value);
      ipcRenderer.on("player:now-playing", wrapped);
      return () => ipcRenderer.off("player:now-playing", wrapped);
    },
    onCommand: (listener: (command: string) => void): (() => void) => {
      const wrapped = (_event: unknown, command: unknown) =>
        listener(String(command));
      ipcRenderer.on("player:command", wrapped);
      return () => ipcRenderer.off("player:command", wrapped);
    },
    onQuality: (listener: (locator: string) => void): (() => void) => {
      const wrapped = (_event: unknown, locator: unknown) =>
        listener(String(locator));
      ipcRenderer.on("player:quality", wrapped);
      return () => ipcRenderer.off("player:quality", wrapped);
    },
  },

  watchlist: {
    list: (): Promise<unknown> => invoke("watchlist:list"),
    add: (entry: unknown): Promise<unknown> => invoke("watchlist:add", entry),
    remove: (ref: unknown): Promise<unknown> => invoke("watchlist:remove", ref),
  },

  continueShelf: {
    list: () => invoke("continue-shelf:list"),
    dismiss: (target: unknown) => invoke("continue-shelf:dismiss", target),
    restore: (target: unknown) => invoke("continue-shelf:restore", target),
  },
  progress: {
    all: (): Promise<unknown> => invoke("progress:all"),
    save: (progress: unknown): Promise<unknown> =>
      invoke("progress:save", progress),
    clear: (ref: unknown): Promise<unknown> => invoke("progress:clear", ref),
  },

  bookmarks: {
    all: (): Promise<unknown> => invoke("bookmarks:all"),
    toggle: (input: unknown): Promise<unknown> =>
      invoke("bookmarks:toggle", input),
  },

  history: {
    list: (): Promise<unknown> => invoke("history:list"),
    add: (entry: unknown): Promise<unknown> => invoke("history:add", entry),
    clear: (): Promise<unknown> => invoke("history:clear"),
  },

  library: {
    files: (): Promise<unknown> => invoke("library:files"),
    entries: (): Promise<unknown> => invoke("library:entries"),
    folders: (): Promise<unknown> => invoke("library:folders"),
    pickFolder: (): Promise<unknown> => invoke("library:pick-folder"),
    removeFolder: (id: string): Promise<unknown> =>
      invoke("library:remove-folder", id),
    scan: (): Promise<unknown> => invoke("library:scan"),
    rematch: (): Promise<unknown> => invoke("library:rematch"),

    /** Fires when details are filled in behind the scenes. */
    onChanged: (listener: () => void): (() => void) => {
      const handler = (): void => listener();
      ipcRenderer.on("library:changed", handler);
      return () => ipcRenderer.removeListener("library:changed", handler);
    },
  },

  plugins: {
    list: () => invoke("plugins:list"),
    panel: (id: string, panel: string, animeId?: number, mangaId?: number) =>
      invoke("plugins:panel", id, panel, animeId, mangaId),
    preview: (id: string, panel: string, item: string) =>
      invoke("plugins:preview", id, panel, item),
    action: (id: string, panel: string, action: string) =>
      invoke("plugins:action", id, panel, action),
  },
  extensions: {
    checkUpdates: (): Promise<unknown> => invoke("extensions:updates"),
    prepareUpdate: (id: string): Promise<unknown> =>
      invoke("extensions:prepare-update", id),
    applyUpdate: (token: string, granted: string[]): Promise<unknown> =>
      invoke("extensions:apply-update", token, granted),
    setEnabled: (id: string, enabled: boolean) =>
      invoke("extensions:enabled", id, enabled),
    list: (): Promise<unknown> => invoke("extensions:list"),
    call: (
      extensionId: string,
      method: string,
      args: unknown[],
    ): Promise<unknown> => invoke("extensions:call", extensionId, method, args),

    installed: (): Promise<unknown> => invoke("extensions:installed"),
    registries: (): Promise<unknown> => invoke("extensions:registries"),
    setRegistries: (urls: unknown): Promise<unknown> =>
      invoke("extensions:set-registries", urls),
    browse: (): Promise<unknown> => invoke("extensions:browse"),
    prepare: (candidate: unknown): Promise<unknown> =>
      invoke("extensions:prepare", candidate),
    install: (request: unknown): Promise<unknown> =>
      invoke("extensions:install", request),
    uninstall: (id: string): Promise<unknown> =>
      invoke("extensions:uninstall", id),
    pickUnpacked: (): Promise<unknown> => invoke("extensions:pick-unpacked"),
    installUnpacked: (request: unknown): Promise<unknown> =>
      invoke("extensions:install-unpacked", request),
  },

  platform: process.platform,
} as const;

export type VestraBridge = typeof api;
