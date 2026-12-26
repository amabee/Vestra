import { playbackIssue } from "../../../../shared/playback-errors";
import {
  PlaybackCheckpoint,
  playbackSourceLink,
  matchingPlaybackEpisode,
  sourceRecoveryResume,
  screenProviderQueue,
} from "@/lib/playback-recovery";
import { usePlaybackPersistence } from "./use-playback-persistence";
import { mediaKey, type MediaItem, type PlaybackSource } from "@vestra/types";
import { preferChapters, skipRangesFromChapters } from "@vestra/core/chapters";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { rememberShowProvider } from "@/lib/show-provider";
import { AnimeProviderMenu } from "./anime-provider-menu";
import type {
  AnimeProviderChoice,
  AnimeSourceEpisodes,
} from "../../../../shared/anime";

import { PlayerControls } from "./player-controls";
import { PlayerMessage } from "./player-message";
import { VideoLoader } from "./video-loader";
import { useUpNext } from "./use-up-next";
import { useVideoElement } from "./use-video-element";
import { getSubtitleColor, getSubtitleFont } from "./subtitle-style";
import { bridge, type NowPlaying, type PlayerCommand } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import { useSettings, keys } from "@/lib/queries";

import {
  useEngineDecision,
  useFileId,
  useLatest,
  useMpvState,
  useSurfaceRect,
} from "./use-engine";

/** Below this, an entry is an accidental open rather than somewhere to return to. */
const MIN_RESUME_PERCENT = 0.01;

/**
 * Where a file should start.
 *
 * A finished episode starts again from the top — reaching the end and then
 * being dropped back two seconds from it is not a useful place to resume.
 */
async function resumeSecondsFor(
  item: MediaItem | null,
  fileId: string,
  rememberPosition: boolean,
): Promise<number> {
  if (!item || !rememberPosition) return 0;

  const all = await bridge.progress.all().catch(() => null);
  const entry = all?.[`${mediaKey(item)}#${fileId}`];
  if (!entry || entry.completed || entry.percent < MIN_RESUME_PERCENT) return 0;

  return Math.floor(entry.positionSeconds);
}

/**
 * The player, as far as the catalogue window is concerned.
 *
 * Almost nothing is drawn here. mpv paints the video into a native window
 * stacked over this one, and the controls live in a transparent window stacked
 * over that — which is what lets them float above the picture instead of
 * pushing it around. This component's job is to hold the queue, decide which
 * engine plays a file, tell the main process where the video belongs, and keep
 * progress written down.
 *
 * The built-in `<video>` path is still here for anything Chromium can decode,
 * and keeps its own controls-free surface for the same overlay to sit on.
 */
export function PlayerOverlay() {
  const { item, queue, index, next, previous, close } = usePlayer();
  const sessionId = usePlayer((state) => state.sessionId);
  const carriedDuration = usePlayer((state) => state.carriedDuration);
  const startAt = usePlayer((state) => state.startAt);
  const fallbacks = usePlayer((state) => state.fallbacks);
  const sourceNotice = usePlayer((state) => state.sourceNotice);
  const source = queue[index] ?? null;
  const navigate = useNavigate();
  const locationRef = useLatest(useLocation());
  const providerRequest = useRef<AnimeProviderChoice | null>(null);
  const [providerFeedback, setProviderFeedback] = useState<{
    sessionId: number;
    pending: string | null;
    error: string | null;
  } | null>(null);
  const [fallbackProviderSession, setFallbackProviderSession] = useState<
    number | null
  >(null);
  const fallbackSourcesOpen = fallbackProviderSession === sessionId;

  const videoRef = useRef<HTMLVideoElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  const fileId = useFileId(source?.locator);
  const progressId = fileId ?? source?.progressId ?? null;
  const [opening, setOpening] = useState(false);
  const [openedSession, setOpenedSession] = useState<number | null>(null);
  const [builtinClock, setBuiltinClock] = useState({
    session: -1,
    position: 0,
    duration: 0,
  });
  const renditionOverrides = usePlayer((state) => state.renditionOverrides);
  const streamSourceLocator = source?.locator.startsWith("vestra-stream://")
    ? source.locator
    : null;
  const streamLocator = streamSourceLocator
    ? (renditionOverrides[streamSourceLocator] ?? streamSourceLocator)
    : undefined;
  const decision = useEngineDecision(fileId, Boolean(streamLocator));

  const [override, setOverride] = useState<"builtin" | "mpv" | null>(null);
  const engine = streamLocator ? "mpv" : (override ?? decision.engine);
  const usingMpv = engine === "mpv" && Boolean(item) && Boolean(source);

  const mpv = useMpvState(usingMpv);

  // Put the saved subtitle font back whenever the player process starts.
  useEffect(() => {
    if (!mpv.running) return;
    const family = getSubtitleFont();
    if (family) void bridge.mpv.setSubtitleFont(family).catch(() => undefined);
    const color = getSubtitleColor();
    if (color) void bridge.mpv.setSubtitleColor(color).catch(() => undefined);
  }, [mpv.running]);
  useSurfaceRect(surfaceRef, usingMpv);
  const builtin = useVideoElement(
    videoRef,
    Boolean(source) && !usingMpv,
    sessionId,
  );

  const [failed, setFailed] = useState<string | null>(null);

  const settings = useSettings();
  const queryClient = useQueryClient();
  const animeTitle = item?.kind === "anime" ? item : null;
  const screenTitle =
    item?.kind === "tv" || item?.kind === "movie" ? item : null;
  const canSwitchProvider = !!(animeTitle || screenTitle);
  const screenSources = useQuery({
    queryKey: ["screen-sources", screenTitle?.kind],
    queryFn: () =>
      bridge.screen.sources(screenTitle?.kind === "movie" ? "movie" : "tv"),
    enabled: !!screenTitle,
    retry: false,
  });
  const animeSources = useQuery({
    queryKey: ["anime-sources"],
    queryFn: () => bridge.anime.sources(),
    enabled: !!animeTitle,
    retry: false,
  });
  const localAnime = useQuery({
    queryKey: ["anime-local-files", animeTitle ? mediaKey(animeTitle) : null],
    queryFn: () => bridge.media.resolvePlayback(animeTitle!, "builtin"),
    enabled: !!animeTitle,
    staleTime: 30000,
    retry: false,
  });
  const localScreen = useQuery({
    queryKey: [
      "screen-local-files",
      screenTitle ? mediaKey(screenTitle) : null,
    ],
    queryFn: () => bridge.media.resolvePlayback(screenTitle!, "builtin"),
    enabled: !!screenTitle,
    retry: false,
    staleTime: 30000,
  });
  const providerOptions = useMemo(() => {
    const options = (
      (screenTitle ? screenSources.data : animeSources.data) ?? []
    )
      .slice(0, 99)
      .map(({ id, name }) => ({ id, name }));
    const files = screenTitle ? localScreen.data : localAnime.data;
    if (files?.some((entry) => entry.kind === "file"))
      options.push({
        id: screenTitle ? "builtin" : "local",
        name: "Local files",
      });
    return options;
  }, [
    screenTitle,
    screenSources.data,
    animeSources.data,
    localScreen.data,
    localAnime.data,
  ]);
  const activeProvider =
    source?.kind === "file"
      ? screenTitle
        ? "builtin"
        : "local"
      : (source?.streamingProvider ?? null);
  // What a source is already known not to have. Nothing is looked up for this:
  // it is only what the details page or an earlier switch has found out.
  const [refused, setRefused] = useState<{ episode: string; ids: string[] }>({
    episode: "",
    ids: [],
  });
  const episodeRef = item
    ? `${mediaKey(item)}|${source?.season ?? 1}|${source?.episode ?? ""}`
    : "";
  const unavailable = useMemo(
    () =>
      providerOptions
        .map(({ id }) => id)
        .filter((id) => {
          if (!item || id === activeProvider) return false;
          if (refused.episode === episodeRef && refused.ids.includes(id))
            return true;
          const known = queryClient.getQueryData<
            PlaybackSource[] | AnimeSourceEpisodes | null
          >(
            item.kind === "anime"
              ? ["anime-source-details", mediaKey(item), id]
              : ["playback", item.source, item.kind, item.sourceId, id],
          );
          if (known === undefined) return false;
          const rows = Array.isArray(known) ? known : (known?.queue ?? []);
          return item.kind === "movie" || source?.episode == null
            ? !rows.length
            : !rows.some((row) => row.episode === source.episode);
        }),
    [
      providerOptions,
      item,
      source,
      activeProvider,
      refused,
      episodeRef,
      queryClient,
    ],
  );
  const [startedSession, setStartedSession] = useState<number | null>(null);
  const movesOn =
    fallbacks.length > 0 &&
    source?.kind === "stream" &&
    startedSession !== sessionId;
  const animeProviders = useMemo(
    () => ({
      options: providerOptions,
      active: activeProvider,
      unavailable,
      notice: sourceNotice,
      movesOn,
      pending:
        providerFeedback?.sessionId === sessionId
          ? providerFeedback.pending
          : null,
      error:
        providerFeedback?.sessionId === sessionId
          ? providerFeedback.error
          : null,
    }),
    [
      providerOptions,
      activeProvider,
      unavailable,
      sourceNotice,
      movesOn,
      providerFeedback,
      sessionId,
    ],
  );
  const seekStep = settings.data?.playback.seekStepSeconds ?? 10;
  const autoplayNext = settings.data?.playback.autoplayNext ?? true;
  const skipSegments = settings.data?.playback.skipSegments ?? true;
  const autoSkipSegments = settings.data?.playback.autoSkipSegments ?? false;

  // Read at open time only, so a settings change cannot restart the file.
  const itemRef = useLatest(item);
  const rememberPositionRef = useLatest(
    settings.data?.playback.rememberPosition ?? true,
  );

  const hasNext = index + 1 < queue.length;
  // Asked to stop here, for this playback only.
  const [stayed, setStayed] = useState<number | null>(null);
  const staying = stayed === sessionId;

  /**
   * A short episode designation.
   *
   * The adapter builds this now. It used to be recovered from the release
   * filename with a regex, which meant the player disagreed with the episode
   * list whenever the filename was unusual.
   */
  const episodeLabel = useMemo(() => {
    if (source?.label) return source.label;
    return queue.length > 1 ? `Ep ${index + 1}` : null;
  }, [source?.label, queue.length, index]);

  /**
   * Which season and episode this file is, for looking up skip times.
   *
   * Taken from the file record rather than the queue position or the matched
   * entry. The queue index is wrong for a folder that starts at episode five,
   * and the matched entry is frequently the series' first season even when the
   * files are a later one — which is exactly how a skip button ends up
   * appearing halfway through an episode and never during the opening.
   */
  const placement = useMemo(() => {
    if (
      source?.episode != null &&
      Number.isInteger(source.episode) &&
      source.episode > 0
    ) {
      return { season: source.season ?? 1, episode: source.episode };
    }

    // Unknown numbering must not borrow the timing of the queue position.
    return { season: 1, episode: null };
  }, [source?.season, source?.episode, queue.length, index]);

  /**
   * Opening and ending timings.
   *
   * Community-sourced, because the files carry no chapter markers to read them
   * from. Nothing known means no skip control, which is the common case for
   * obscure or very new series.
   *
   * The episode's real duration is sent along so the lookup can be rejected
   * when it does not plausibly belong to this file.
   */
  const playbackCurrent =
    openedSession === sessionId && !opening && !mpv.loading;
  const checkpoint = useRef(new PlaybackCheckpoint());
  checkpoint.current.observe(
    sessionId,
    usingMpv ? mpv.position : builtinClock.position,
    usingMpv
      ? playbackCurrent && !mpv.idle && !mpv.error
      : builtinClock.session === sessionId && !failed,
    usePlayer.getState().startAt,
  );
  const retryPlayback = useCallback(() => {
    const state = usePlayer.getState();
    if (!state.item) return;
    setFailed(null);
    state.open(
      state.item,
      state.queue,
      state.index,
      checkpoint.current.read(state.sessionId, state.startAt),
      state.renditionOverrides,
      state.carriedDuration,
      state.fallbacks,
      state.sourceNotice,
    );
  }, []);
  const changeSource = useCallback(() => {
    const state = usePlayer.getState();
    if (!state.item) return;
    const url = playbackSourceLink(
      state.item,
      state.queue[state.index],
      checkpoint.current.read(state.sessionId, state.startAt),
    );
    state.close();
    void navigate(url);
  }, [navigate]);
  const screenCheckpoint = useRef({ sessionId: -1, duration: 0 });
  if (screenCheckpoint.current.sessionId !== sessionId)
    screenCheckpoint.current = { sessionId, duration: 0 };
  const currentDuration = usingMpv
    ? playbackCurrent && !mpv.idle
      ? mpv.duration
      : 0
    : builtinClock.session === sessionId
      ? builtinClock.duration
      : 0;
  if (screenTitle && currentDuration > 0 && Number.isFinite(currentDuration))
    screenCheckpoint.current.duration = currentDuration;
  const choosePlaybackProvider = useCallback(
    async (
      choice: AnimeProviderChoice,
      /** Set when Vestra is moving on by itself: what is left to try next. */
      rest?: string[],
    ) => {
      const state = usePlayer.getState();
      const current = state.item;
      const episode = state.queue[state.index];
      const { id, sessionId } = choice;
      const target = providerOptions.find((option) => option.id === id);
      if (
        (current?.kind !== "anime" &&
          current?.kind !== "tv" &&
          current?.kind !== "movie") ||
        !target ||
        id === activeProvider ||
        sessionId !== state.sessionId ||
        providerRequest.current?.sessionId === sessionId
      )
        return;

      providerRequest.current = choice;
      setProviderFeedback({ sessionId, pending: id, error: null });
      const stillPlaying = () => {
        const latest = usePlayer.getState();
        return !!latest.item && latest.sessionId === sessionId;
      };

      try {
        const result =
          current.kind === "anime" && id !== "local"
            ? await bridge.anime.open(id, current)
            : null;
        const screenQueue =
          current.kind === "tv" || current.kind === "movie"
            ? screenProviderQueue(
                id === "builtin"
                  ? (localScreen.data ?? [])
                  : await bridge.media.resolvePlayback(current, id),
                id,
              )
            : undefined;
        const savedDuration =
          (current.kind === "tv" || current.kind === "movie") &&
          episode &&
          !screenCheckpoint.current.duration &&
          !state.carriedDuration
            ? await bridge.progress
                .all()
                .then((entries) => {
                  const id = episode.fileId ?? episode.progressId;
                  return id
                    ? entries[`${mediaKey(current)}#${id}`]?.durationSeconds
                    : undefined;
                })
                .catch(() => undefined)
            : undefined;
        if (!stillPlaying()) return;
        const replacement =
          (current.kind === "movie" ? screenQueue?.slice(0, 1) : screenQueue) ??
          (id === "local"
            ? (localAnime.data ?? []).filter((entry) => entry.kind === "file")
            : (result?.queue ?? []));
        const recovery = new URLSearchParams(locationRef.current.search);
        const at =
          current.kind === "movie"
            ? replacement.length
              ? {
                  index: 0,
                  startAt: episode
                    ? checkpoint.current.read(sessionId, state.startAt)
                    : null,
                }
              : null
            : episode
              ? matchingPlaybackEpisode(
                  replacement,
                  episode.episode,
                  sharedSeason(current.kind, episode, replacement),
                  checkpoint.current.read(sessionId, state.startAt),
                )
              : recovery.has("resumeEpisode")
                ? sourceRecoveryResume(recovery, replacement)
                : replacement.length
                  ? { index: 0, startAt: null }
                  : null;
        if (!at) {
          setRefused((known) => ({
            episode: episodeRef,
            ids: [...(known.episode === episodeRef ? known.ids : []), id],
          }));
          if (rest) {
            usePlayer.setState({ fallbacks: rest });
            setProviderFeedback(null);
            return;
          }
          setProviderFeedback({
            sessionId,
            pending: null,
            error:
              current.kind === "movie"
                ? `${target.name} has no playable video for this film.`
                : episode || recovery.has("resumeEpisode")
                  ? `${target.name} has no matching episode.`
                  : `${target.name} has no playable episodes for this title.`,
          });
          return;
        }

        if (result) {
          queryClient.setQueryData(
            ["anime-source-details", mediaKey(current), id],
            result,
          );
        }
        if (screenQueue) {
          queryClient.setQueryData(
            ["playback", current.source, current.kind, current.sourceId, id],
            screenQueue,
          );
        }
        rememberShowProvider(current, id);
        const { pathname, search } = locationRef.current;
        const detailsPath = playbackSourceLink(current, undefined, 0).split(
          "?",
        )[0];
        if (pathname === detailsPath) {
          const params = new URLSearchParams(search);
          params.set("source", id);
          params.delete("chooseSource");
          params.delete("resumeEpisode");
          params.delete("resumeSeason");
          params.delete("resumeAt");
          void navigate(
            { pathname, search: params.toString() },
            { replace: true },
          );
        }
        setFallbackProviderSession(null);
        const duration =
          screenCheckpoint.current.duration ||
          state.carriedDuration ||
          savedDuration;
        state.open(
          current,
          replacement,
          at.index,
          at.startAt,
          {},
          (current.kind === "tv" || current.kind === "movie") &&
            at.startAt !== null &&
            duration &&
            at.startAt < duration
            ? duration
            : null,
          rest ?? [],
          rest
            ? `Now playing from ${target.name}. The other source did not start.`
            : null,
        );
      } catch {
        if (stillPlaying() && rest) {
          usePlayer.setState({ fallbacks: rest });
          setProviderFeedback(null);
        } else if (stillPlaying()) {
          setProviderFeedback({
            sessionId,
            pending: null,
            error: `Could not load playback from ${target.name}. Try again or choose another provider.`,
          });
        }
      } finally {
        if (providerRequest.current === choice) providerRequest.current = null;
      }
    },
    [
      activeProvider,
      episodeRef,
      localAnime.data,
      localScreen.data,
      locationRef,
      navigate,
      providerOptions,
      queryClient,
    ],
  );

  // Once there is a picture, a failure is the viewer's to deal with: moving on
  // by itself would lose their place in something they were watching.
  const hasPicture =
    currentDuration > 0 &&
    (usingMpv ? mpv.position : builtinClock.position) > 0;
  useEffect(() => {
    if (hasPicture) setStartedSession(sessionId);
  }, [hasPicture, sessionId]);
  const stopped = failed ?? (usingMpv && !opening ? mpv.error : null);
  const sourcesKnown = screenTitle
    ? !screenSources.isPending
    : !animeSources.isPending;
  useEffect(() => {
    if (!stopped || !movesOn || !sourcesKnown || providerRequest.current)
      return;
    const [id, ...rest] = fallbacks;
    // Offline, every other source would fail the same way.
    if (!navigator.onLine) usePlayer.setState({ fallbacks: [] });
    else if (
      id === activeProvider ||
      !providerOptions.some((option) => option.id === id)
    )
      usePlayer.setState({ fallbacks: rest });
    else void choosePlaybackProvider({ id: id!, sessionId }, rest);
  }, [
    stopped,
    movesOn,
    sourcesKnown,
    fallbacks,
    activeProvider,
    providerOptions,
    choosePlaybackProvider,
    sessionId,
  ]);

  useEffect(
    () =>
      bridge.player.onAnimeProvider((choice) => {
        void choosePlaybackProvider(choice);
      }),
    [choosePlaybackProvider],
  );

  const skipTimes = useQuery({
    queryKey: [
      "skip-times",
      item?.source,
      item?.sourceId,
      placement.season,
      placement.episode,
      progressId,
      Math.round(mpv.duration),
    ],
    queryFn: () =>
      bridge.media.skipTimes({
        source: item?.source ?? "",
        sourceId: item?.sourceId ?? "",
        seasonNumber: placement.season,
        episodeNumber: placement.episode ?? 1,
        episodeLengthSeconds: Math.round(mpv.duration),
      }),
    enabled:
      item?.source === "anilist" &&
      placement.episode !== null &&
      skipSegments &&
      playbackCurrent &&
      mpv.duration > 0,
    retry: false,
    staleTime: 60000,
    refetchInterval: (query) =>
      query.state.data?.length === 0 ? 60000 : false,
  });

  /**
   * What the skip control actually offers.
   *
   * A file that carries its own chapters is the better authority: the ranges
   * come from the release being watched rather than from a database keyed by a
   * series id, so there is no season to resolve and no episode numbering to
   * line up. Most releases have none, and then the community timings stand.
   */
  const skips = useMemo(
    () =>
      playbackCurrent
        ? preferChapters(
            skipRangesFromChapters(mpv.chapters, mpv.duration),
            skipTimes.data ?? [],
          )
        : [],
    [mpv.chapters, mpv.duration, skipTimes.data, playbackCurrent],
  );

  /* ---------------------------------------------------------------------- *
   * Feeding the controls window
   * ---------------------------------------------------------------------- */

  /**
   * A quality picked in the controls window.
   *
   * Reopens the same episode on the chosen stream, starting where playback
   * was. The position is read from mpv at the moment of the choice, so the
   * switch picks up where the viewer is rather than the start of the file.
   */
  const positionRef = useLatest(
    usingMpv ? mpv.position : (videoRef.current?.currentTime ?? 0),
  );
  useEffect(() => {
    return bridge.player.onQuality((locator) => {
      if (!item || !streamSourceLocator) return;
      void bridge.media
        .streamQualities(streamSourceLocator)
        .then((choices) => {
          const state = usePlayer.getState();
          if (
            state.queue[state.index]?.locator !== streamSourceLocator ||
            (locator !== streamSourceLocator &&
              !choices.some((choice) => choice.locator === locator))
          )
            return;
          state.open(item, state.queue, state.index, positionRef.current, {
            ...state.renditionOverrides,
            [streamSourceLocator]: locator,
          });
        })
        .catch(() => undefined);
    });
  }, [item, streamSourceLocator, positionRef]);

  // Early enough for the next episode's name and picture to be ready.
  const secondsLeft = usingMpv
    ? playbackCurrent && !mpv.loading && mpv.duration > 0
      ? mpv.duration - mpv.position
      : Infinity
    : currentDuration > 0
      ? currentDuration - builtinClock.position
      : Infinity;
  const upNext = useUpNext({
    item,
    queue,
    index,
    nearEnd: hasNext && !staying && !opening && secondsLeft <= 180,
    autoplay: autoplayNext,
  });

  const nowPlaying = useMemo<NowPlaying | null>(
    () =>
      item
        ? {
            title: item.title,
            episodeLabel,
            index,
            total: queue.length,
            engine: usingMpv ? "mpv" : "builtin",
            loading: opening || (movesOn && !!stopped),
            playbackError: movesOn ? null : failed,
            // Chapter-derived ranges carry no id; the wire format says so
            // rather than leaving the field absent.
            skips:
              skipSegments && !opening && !mpv.loading
                ? skips.map((skip) => ({
                    ...skip,
                    skipId: skip.skipId ?? null,
                  }))
                : [],
            autoSkip: autoSkipSegments,
            seekStepSeconds: seekStep,
            sessionId,
            streamSource: streamSourceLocator,
            activeStream: streamLocator ?? null,
            animeProviders: canSwitchProvider ? animeProviders : undefined,
            next: upNext,
          }
        : null,
    [
      item,
      opening,
      movesOn,
      stopped,
      failed,
      mpv.loading,
      episodeLabel,
      index,
      queue.length,
      usingMpv,
      skips,
      skipSegments,
      autoSkipSegments,
      seekStep,
      sessionId,
      streamSourceLocator,
      streamLocator,
      canSwitchProvider,
      animeProviders,
      upNext,
    ],
  );

  useEffect(() => {
    if (nowPlaying)
      void bridge.player.setNowPlaying(nowPlaying).catch(() => undefined);
  }, [nowPlaying]);

  /**
   * Act on what the controls window asks for.
   *
   * Stepping between episodes needs the queue, which lives here rather than
   * being duplicated into the other window.
   */
  const runCommand = useCallback(
    (command: PlayerCommand) => {
      switch (command) {
        case "retry":
          retryPlayback();
          break;
        case "change-source":
          changeSource();
          break;
        case "stay":
          setStayed(usePlayer.getState().sessionId);
          break;
        case "next":
          next();
          break;
        case "previous":
          previous();
          break;
        case "close":
          close();
          break;
        case "toggle-fullscreen":
          void bridge.window
            .isFullscreen()
            .then((value) => bridge.window.setFullscreen(!value))
            .catch(() => undefined);
          break;
        // The settings page is in this window, underneath the player, so
        // showing it means putting the player away first.
        case "open-settings":
          close();
          void navigate("/settings");
          break;
      }
    },
    [next, previous, close, navigate, retryPlayback, changeSource],
  );
  useEffect(() => bridge.player.onCommand(runCommand), [runCommand]);

  /* ---------------------------------------------------------------------- *
   * Keyboard
   * ---------------------------------------------------------------------- */

  // Keep shortcuts available when the catalogue window has focus, including
  // errors before mpv creates its controls window. The built-in player's own
  // controls are in this window and listen for themselves.
  const controlsHere =
    Boolean(source) && !usingMpv && !failed && !decision.needsMpv;
  useEffect(() => {
    if (!item || controlsHere) return;

    const onKey = (event: KeyboardEvent) => {
      // Never swallow typing.
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }

      if (event.ctrlKey || event.altKey || event.metaKey) return;

      const at = mpv.position;

      /** Absolute seek, for jumps to a known point. */
      const seek = (seconds: number) => {
        if (usingMpv)
          void bridge.mpv.seek(Math.max(0, seconds)).catch(() => undefined);
      };

      /**
       * Relative seek, for stepping.
       *
       * mpv applies the offset to its own clock. Computing it here from a
       * position that lags by a frame would make two quick presses land in the
       * same place instead of accumulating.
       */
      const seekBy = (delta: number) => {
        if (usingMpv) void bridge.mpv.seekBy(delta).catch(() => undefined);
      };

      const setVolume = (value: number) => {
        const clamped = Math.max(0, Math.min(1, value));
        if (usingMpv) {
          void bridge.mpv.setVolume(clamped).catch(() => undefined);
          if (clamped > 0 && mpv.muted) {
            void bridge.mpv.setMuted(false).catch(() => undefined);
          }
        }
      };

      const key = event.key.toLowerCase();

      // Digits jump to a fraction of the runtime, as in most players.
      if (/^[0-9]$/.test(key) && mpv.duration > 0) {
        event.preventDefault();
        seek((Number(key) / 10) * mpv.duration);
        return;
      }

      switch (key) {
        case " ":
        case "k":
          event.preventDefault();
          if (usingMpv) {
            void (mpv.paused ? bridge.mpv.play() : bridge.mpv.pause()).catch(
              () => undefined,
            );
          }
          break;

        case "arrowright":
          event.preventDefault();
          seekBy(5);
          break;
        case "arrowleft":
          event.preventDefault();
          seekBy(-5);
          break;
        case "l":
          seekBy(seekStep);
          break;
        case "j":
          seekBy(-seekStep);
          break;

        case "arrowup":
          event.preventDefault();
          setVolume(mpv.volume + 0.05);
          break;
        case "arrowdown":
          event.preventDefault();
          setVolume(mpv.volume - 0.05);
          break;

        case "m":
          if (usingMpv)
            void bridge.mpv.setMuted(!mpv.muted).catch(() => undefined);
          break;

        case "f":
          void bridge.window
            .isFullscreen()
            .then((value) => bridge.window.setFullscreen(!value))
            .catch(() => undefined);
          break;

        case "escape":
          if (fallbackSourcesOpen) {
            setFallbackProviderSession(null);
            break;
          }
          // Leave fullscreen first; only close the player when already windowed.
          void bridge.window
            .isFullscreen()
            .then(async (value) => {
              if (value) await bridge.window.setFullscreen(false);
              else close();
            })
            .catch(() => undefined);
          break;

        case "n":
          if (hasNext) next();
          break;
        case "p":
          if (index > 0) previous();
          break;

        case "v": {
          if (!usingMpv) break;
          const subtitles = mpv.tracks.filter((track) => track.type === "sub");
          const on =
            mpv.subtitleVisible && subtitles.some((track) => track.selected);
          void (async () => {
            if (on) {
              await bridge.mpv.setSubtitleVisible(false);
              return;
            }
            const chosen =
              subtitles.find((track) => track.selected) ?? subtitles[0];
            if (chosen) await bridge.mpv.selectTrack("sub", chosen.id);
            await bridge.mpv.setSubtitleVisible(true);
          })().catch(() => undefined);
          break;
        }

        // Jump past whichever opening or ending is playing right now.
        case "s": {
          const current = skips.find(
            (range) => at >= range.startSeconds && at < range.endSeconds - 1,
          );
          if (current) seek(current.endSeconds);
          break;
        }

        case "[":
          if (usingMpv) {
            void bridge.mpv
              .setSpeed(Math.max(0.25, mpv.speed - 0.25))
              .catch(() => undefined);
          }
          break;
        case "]":
          if (usingMpv) {
            void bridge.mpv
              .setSpeed(Math.min(4, mpv.speed + 0.25))
              .catch(() => undefined);
          }
          break;
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    item,
    controlsHere,
    usingMpv,
    mpv.position,
    seekStep,
    mpv.paused,
    mpv.muted,
    mpv.volume,
    mpv.speed,
    mpv.duration,
    mpv.tracks,
    mpv.subtitleVisible,
    skips,
    hasNext,
    index,
    next,
    previous,
    close,
    fallbackSourcesOpen,
  ]);

  /* ---------------------------------------------------------------------- *
   * Playback
   * ---------------------------------------------------------------------- */

  useEffect(() => {
    if (
      !usingMpv ||
      (!fileId && !streamLocator) ||
      !decision.ready ||
      decision.needsMpv
    )
      return;

    let cancelled = false;

    /*
      Progress is read here rather than subscribed to. Held as query state it
      would change every time the periodic save ran, and this effect would
      reopen the file mid-playback each time it did.
    */
    setFailed(null);
    setOpening(true);
    void (async () => {
      const startSeconds = progressId
        ? await resumeSecondsFor(
            itemRef.current,
            progressId,
            rememberPositionRef.current,
          )
        : 0;
      if (cancelled) return;

      const box = surfaceRef.current?.getBoundingClientRect();

      await bridge.mpv.open({
        fileId: fileId ?? undefined,
        streamLocator,
        // An explicit choice from the episode list wins over stored progress.
        startSeconds: usePlayer.getState().startAt ?? startSeconds,
        rect: {
          x: Math.round(box?.left ?? 0),
          y: Math.round(box?.top ?? 0),
          width: Math.round(box?.width ?? 0),
          height: Math.round(box?.height ?? 0),
        },
      });
      if (!cancelled) setOpenedSession(sessionId);
    })()
      .catch((error: unknown) => {
        if (cancelled) return;
        setFailed(
          error instanceof Error ? error.message : "mpv could not start.",
        );
        if (!streamLocator) setOverride("builtin");
      })
      .finally(() => {
        if (!cancelled) setOpening(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    usingMpv,
    fileId,
    streamLocator,
    progressId,
    decision.ready,
    decision.needsMpv,
    sessionId,
  ]);

  const nearEpisodeEnd = mpv.duration > 0 && mpv.duration - mpv.position <= 90;
  useEffect(() => {
    const upcoming = queue[index + 1];
    if (
      !usingMpv ||
      !nearEpisodeEnd ||
      opening ||
      mpv.loading ||
      mpv.idle ||
      mpv.duration <= 0 ||
      !upcoming?.locator.startsWith("vestra-stream://")
    )
      return;
    const timer = setTimeout(() => {
      void bridge.media
        .streamQualities(upcoming.locator)
        .catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    queue,
    index,
    usingMpv,
    nearEpisodeEnd,
    opening,
    mpv.loading,
    mpv.idle,
    mpv.duration,
  ]);

  // Switching to Chromium playback also needs to hide mpv's native windows.
  const wasUsingMpv = useRef(false);
  useEffect(() => {
    if (item && wasUsingMpv.current && !usingMpv)
      void bridge.mpv.close().catch(() => undefined);
    wasUsingMpv.current = usingMpv;
  }, [item, usingMpv]);

  // Leaving the player packs both extra windows away; mpv itself keeps running
  // so the next episode does not pay for another process launch.
  useEffect(() => {
    if (item) return;
    setOverride(null);
    setFailed(null);
    void bridge.mpv.close().catch(() => undefined);

    // Only leave fullscreen if it was entered. Calling this unconditionally
    // also drops a maximised window back to its restored size, so the window
    // shrank every time the player was closed.
    void bridge.window
      .isFullscreen()
      .then((value) => (value ? bridge.window.setFullscreen(false) : undefined))
      .catch(() => undefined);
  }, [item]);

  /* ---------------------------------------------------------------------- *
   * Progress
   * ---------------------------------------------------------------------- */

  /**
   * Everything the save needs, in one ref.
   *
   * This used to read a `useMutation` object inside a `useCallback`. That
   * object gets a new identity every render, so the callback did too, so the
   * effect below re-ran every render — and its cleanup called the save, which
   * set state, which rendered again. React caught it as error #185.
   */
  const persist = usePlaybackPersistence({
    item,
    episodeId: progressId,
    episodeNumber: source?.episode ?? null,
    seasonNumber:
      source?.episode != null && item?.kind !== "movie"
        ? (source.season ?? 1)
        : null,
    sessionId,
    position: usingMpv ? mpv.position : builtinClock.position,
    duration: usingMpv ? mpv.duration : builtinClock.duration,
    ready: usingMpv
      ? playbackCurrent && !mpv.idle
      : builtinClock.session === sessionId,
    carriedProgress:
      carriedDuration && startAt
        ? { position: startAt, duration: carriedDuration }
        : undefined,
  });

  // Roll on when an episode finishes, if there is somewhere to go.
  useEffect(() => {
    if (
      !usingMpv ||
      !playbackCurrent ||
      !mpv.ended ||
      !hasNext ||
      staying ||
      !autoplayNext
    )
      return;
    persist();
    next();
  }, [
    usingMpv,
    playbackCurrent,
    mpv.ended,
    hasNext,
    staying,
    autoplayNext,
    persist,
    next,
  ]);

  // Watched state is derived from progress, so refresh the views that show it.
  useEffect(() => {
    if (item) return;
    void queryClient.invalidateQueries({ queryKey: ["progress"] });
    void queryClient.invalidateQueries({ queryKey: keys.history });
  }, [item, queryClient]);

  if (!item) return null;
  if (!source) {
    const finding = screenTitle
      ? screenSources.isPending || localScreen.isPending
      : animeSources.isPending || localAnime.isPending;
    return (
      <div className="fixed inset-0 z-50">
        <PlayerMessage
          alert={false}
          title={item.title}
          actions={
            <button type="button" onClick={close}>
              Back
            </button>
          }
        >
          {animeProviders.options.length ? (
            <AnimeProviderMenu
              providers={animeProviders}
              onChoose={(id) => void choosePlaybackProvider({ id, sessionId })}
              onClose={close}
            />
          ) : (
            <p role="status">
              {finding ? "Loading sources…" : "No playback sources available."}
            </p>
          )}
        </PlayerMessage>
      </div>
    );
  }

  const error = movesOn ? null : (failed ?? (usingMpv ? mpv.error : null));
  const sourceChoice = (
    <div className="player-anchor">
      <button
        type="button"
        onClick={() => {
          if (animeProviders.options.some(({ id }) => id !== activeProvider))
            setFallbackProviderSession(sessionId);
          else changeSource();
        }}
      >
        Choose another source
      </button>
      {fallbackSourcesOpen ? (
        <AnimeProviderMenu
          providers={animeProviders}
          onChoose={(id) => void choosePlaybackProvider({ id, sessionId })}
          onClose={() => setFallbackProviderSession(null)}
        />
      ) : null}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black">
      {usingMpv ? (
        // mpv paints into a native window positioned over this element, and
        // the controls window over that. This exists only to be measured.
        <div ref={surfaceRef} className="size-full" />
      ) : (
        <video
          key={sessionId}
          ref={videoRef}
          src={source.locator}
          autoPlay
          className="size-full"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            const start = usePlayer.getState().startAt;
            if (start != null) video.currentTime = start;
            setBuiltinClock({
              session: sessionId,
              position: video.currentTime,
              duration: video.duration,
            });
          }}
          onTimeUpdate={(event) =>
            setBuiltinClock({
              session: sessionId,
              position: event.currentTarget.currentTime,
              duration: event.currentTarget.duration,
            })
          }
          onEnded={() => {
            persist();
            if (hasNext && autoplayNext && !staying) next();
          }}
          onError={() => {
            if (decision.reasons.length > 0 && !decision.needsMpv) {
              setOverride("mpv");
              return;
            }
            setFailed("The decoder rejected this file.");
          }}
        />
      )}

      {controlsHere ? (
        <div className="absolute inset-0">
          <PlayerControls
            state={builtin.state}
            nowPlaying={nowPlaying}
            transport={builtin.transport}
            onCommand={runCommand}
            onChooseProvider={(choice) => void choosePlaybackProvider(choice)}
          />
        </div>
      ) : null}

      {decision.needsMpv ? (
        <MpvMissing reasons={decision.reasons} onClose={close} />
      ) : null}

      {usingMpv &&
      (opening || mpv.loading || mpv.buffering || (movesOn && stopped)) &&
      !error ? (
        <div className="player">
          <VideoLoader
            key={sessionId}
            title={item.title}
            movesOn={movesOn}
            actions={
              <>
                {sourceChoice}
                <button type="button" onClick={close}>
                  Go back
                </button>
              </>
            }
            episodeLabel={episodeLabel}
            buffering={!!mpv.buffering}
            bufferedSeconds={mpv.bufferedSeconds}
            downloadBytesPerSecond={mpv.downloadBytesPerSecond}
          />
        </div>
      ) : null}

      {error && !decision.needsMpv ? (
        <PlayerMessage
          title={playbackIssue(error).title}
          actions={
            <>
              <button type="button" data-main onClick={retryPlayback}>
                Try again
              </button>
              {sourceChoice}
              <button type="button" onClick={close}>
                Close player
              </button>
            </>
          }
        >
          <p>{playbackIssue(error).message}</p>
        </PlayerMessage>
      ) : null}
    </div>
  );
}

/**
 * The season to look for on another source.
 *
 * Anime sources rarely name one, while files often say S02. If either side is
 * silent, the episode number is what they have in common.
 */
function sharedSeason(
  kind: MediaItem["kind"],
  episode: PlaybackSource,
  queue: PlaybackSource[],
) {
  const seasons = [...new Set(queue.map((entry) => entry.season ?? null))];
  if (
    kind === "anime" &&
    seasons.length === 1 &&
    (seasons[0] === null || episode.season == null)
  )
    return seasons[0] ?? 1;
  return episode.season ?? 1;
}

/** Shown when a file needs mpv and it cannot be found. */
function MpvMissing({
  reasons,
  onClose,
}: {
  reasons: string[];
  onClose: () => void;
}) {
  return (
    <PlayerMessage
      title="This file needs mpv"
      actions={
        <>
          <button
            type="button"
            data-main
            onClick={() =>
              void bridge.shell.openExternal("https://mpv.io/installation/")
            }
          >
            Installation guide
          </button>
          <button type="button" onClick={onClose}>
            Close player
          </button>
        </>
      }
    >
      <p>
        {reasons.length > 0
          ? reasons.join(" ")
          : "This file uses a format the built-in player cannot decode."}
      </p>
      <p>
        mpv normally comes with Vestra. If it is missing, install it and Vestra
        will find it, or set its location in Settings.
      </p>
    </PlayerMessage>
  );
}
