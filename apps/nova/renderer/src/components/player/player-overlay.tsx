import { playbackIssue } from "../../../../shared/playback-errors";
import {
  PlaybackCheckpoint,
  playbackSourceLink,
  matchingPlaybackEpisode,
  sourceRecoveryResume,
  screenProviderQueue,
} from "@/lib/playback-recovery";
import { usePlaybackPersistence } from "./use-playback-persistence";
import { mediaKey, type MediaItem } from "@vestra/types";
import { preferChapters, skipRangesFromChapters } from "@vestra/core/chapters";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { rememberShowProvider } from "@/lib/show-provider";
import { AnimeProviderMenu } from "./anime-provider-menu";
import type { AnimeProviderChoice } from "../../../../shared/anime";

import { VideoLoader } from "./video-loader";
import { getSubtitleColor, getSubtitleFont } from "./subtitle-style";
import { bridge } from "@/lib/bridge";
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
  const animeProviders = useMemo(
    () => ({
      options: providerOptions,
      active: activeProvider,
      pending:
        providerFeedback?.sessionId === sessionId
          ? providerFeedback.pending
          : null,
      error:
        providerFeedback?.sessionId === sessionId
          ? providerFeedback.error
          : null,
    }),
    [providerOptions, activeProvider, providerFeedback, sessionId],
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
    async (choice: AnimeProviderChoice) => {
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
                  episode.season ?? 1,
                  checkpoint.current.read(sessionId, state.startAt),
                )
              : recovery.has("resumeEpisode")
                ? sourceRecoveryResume(recovery, replacement)
                : replacement.length
                  ? { index: 0, startAt: null }
                  : null;
        if (!at) {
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
        );
      } catch {
        if (stillPlaying()) {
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
      localAnime.data,
      localScreen.data,
      locationRef,
      navigate,
      providerOptions,
      queryClient,
    ],
  );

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

  useEffect(() => {
    if (!item) return;

    void bridge.player
      .setNowPlaying({
        title: item.title,
        episodeLabel,
        index,
        total: queue.length,
        engine: usingMpv ? "mpv" : "builtin",
        // Chapter-derived ranges carry no id; the wire format says so rather
        // than leaving the field absent.
        loading: opening,
        playbackError: failed,
        skips:
          skipSegments && !opening && !mpv.loading
            ? skips.map((skip) => ({ ...skip, skipId: skip.skipId ?? null }))
            : [],
        autoSkip: autoSkipSegments,
        seekStepSeconds: seekStep,
        sessionId,
        streamSource: streamSourceLocator,
        activeStream: streamLocator ?? null,
        animeProviders: canSwitchProvider ? animeProviders : undefined,
      })
      .catch(() => undefined);
  }, [
    item,
    opening,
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
  ]);

  /**
   * Act on what the controls window asks for.
   *
   * Stepping between episodes needs the queue, which lives here rather than
   * being duplicated into the other window.
   */
  useEffect(() => {
    return bridge.player.onCommand((command) => {
      switch (command) {
        case "retry": {
          retryPlayback();
          break;
        }
        case "change-source":
          changeSource();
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
    });
  }, [next, previous, close, navigate, retryPlayback, changeSource]);

  /* ---------------------------------------------------------------------- *
   * Keyboard
   * ---------------------------------------------------------------------- */

  // Keep shortcuts available when the catalogue window has focus, including
  // Chromium playback and errors before mpv creates its controls window.
  useEffect(() => {
    if (!item) return;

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

      const at = usingMpv ? mpv.position : (videoRef.current?.currentTime ?? 0);

      /** Absolute seek, for jumps to a known point. */
      const seek = (seconds: number) => {
        const to = Math.max(0, seconds);
        if (usingMpv) void bridge.mpv.seek(to).catch(() => undefined);
        else if (videoRef.current) videoRef.current.currentTime = to;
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
        else if (videoRef.current) videoRef.current.currentTime += delta;
      };

      const setVolume = (value: number) => {
        const clamped = Math.max(0, Math.min(1, value));
        if (usingMpv) {
          void bridge.mpv.setVolume(clamped).catch(() => undefined);
          if (clamped > 0 && mpv.muted) {
            void bridge.mpv.setMuted(false).catch(() => undefined);
          }
        } else if (videoRef.current) {
          videoRef.current.volume = clamped;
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
          } else if (videoRef.current) {
            if (videoRef.current.paused) void videoRef.current.play();
            else videoRef.current.pause();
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
          setVolume(
            (usingMpv ? mpv.volume : (videoRef.current?.volume ?? 1)) + 0.05,
          );
          break;
        case "arrowdown":
          event.preventDefault();
          setVolume(
            (usingMpv ? mpv.volume : (videoRef.current?.volume ?? 1)) - 0.05,
          );
          break;

        case "m":
          if (usingMpv)
            void bridge.mpv.setMuted(!mpv.muted).catch(() => undefined);
          else if (videoRef.current)
            videoRef.current.muted = !videoRef.current.muted;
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
    return (
      <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black p-4 text-white">
        <div className="grid justify-items-center gap-4">
          <h2 className="max-w-sm text-center font-serif text-3xl">
            {item.title}
          </h2>
          {animeProviders.options.length ? (
            <AnimeProviderMenu
              providers={animeProviders}
              onChoose={(id) => void choosePlaybackProvider({ id, sessionId })}
              onClose={close}
            />
          ) : (
            <>
              <p role="status">
                {(
                  screenTitle
                    ? screenSources.isPending || localScreen.isPending
                    : animeSources.isPending || localAnime.isPending
                )
                  ? "Loading sources…"
                  : "No playback sources available."}
              </p>
              <button
                type="button"
                className="rounded border border-white/30 px-4 py-2"
                onClick={close}
              >
                Back
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const error = failed ?? (usingMpv ? mpv.error : null);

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
            if (hasNext && autoplayNext) next();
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

      {canSwitchProvider &&
        animeProviders.options.some(({ id }) => id !== activeProvider) &&
        (!usingMpv || fallbackSourcesOpen) && (
          <div className="absolute right-4 top-4 z-10 text-white">
            <button
              type="button"
              aria-expanded={fallbackSourcesOpen}
              className="rounded-lg bg-black/80 px-3 py-2 text-sm hover:bg-black"
              onClick={() =>
                setFallbackProviderSession(
                  fallbackSourcesOpen ? null : sessionId,
                )
              }
            >
              Source
            </button>
            {fallbackSourcesOpen && (
              <div className="absolute right-0 top-full mt-2">
                <AnimeProviderMenu
                  providers={animeProviders}
                  onChoose={(id) =>
                    void choosePlaybackProvider({ id, sessionId })
                  }
                  onClose={() => setFallbackProviderSession(null)}
                />
              </div>
            )}
          </div>
        )}

      {decision.needsMpv ? <MpvMissing reasons={decision.reasons} /> : null}

      {(opening || mpv.loading || mpv.buffering) && !error && (
        <VideoLoader
          title={item?.title}
          episodeLabel={episodeLabel}
          buffering={!!mpv.buffering}
          bufferedSeconds={mpv.bufferedSeconds}
          downloadBytesPerSecond={mpv.downloadBytesPerSecond}
          label={mpv.buffering ? "Buffering video" : "Preparing your episode"}
        />
      )}

      {error && !decision.needsMpv ? (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center bg-black p-8"
        >
          <div className="max-w-md text-center">
            <p className="font-serif text-display-sm">
              {playbackIssue(error).title}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-base-content/55">
              {playbackIssue(error).message}
            </p>
            <button
              type="button"
              className="mt-6 mr-3 rounded-field border border-base-content/20 px-4 py-2 text-sm"
              onClick={retryPlayback}
            >
              Try again
            </button>
            <button
              type="button"
              className="mt-6 mr-3 rounded-field border border-base-content/20 px-4 py-2 text-sm"
              onClick={() => {
                if (
                  animeProviders.options.some(({ id }) => id !== activeProvider)
                )
                  setFallbackProviderSession(sessionId);
                else changeSource();
              }}
            >
              Choose another source
            </button>
            <button
              type="button"
              onClick={close}
              className="mt-6 rounded-field border border-base-content/20 px-4 py-2 text-sm transition-colors hover:bg-base-content/10"
            >
              Close player
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Shown when a file needs mpv and it cannot be found. */
function MpvMissing({ reasons }: { reasons: string[] }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-black p-8">
      <div className="max-w-lg text-center">
        <p className="font-serif text-display-sm">This file needs mpv</p>
        <p className="mt-3 text-sm leading-relaxed text-base-content/55">
          {reasons.length > 0
            ? reasons.join(" ")
            : "This file uses a format the built-in player cannot decode."}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-base-content/55">
          mpv normally ships with Vestra. If this build was packaged without it,
          install mpv and it will be picked up automatically, or set its
          location in Settings.
        </p>
        <button
          type="button"
          onClick={() =>
            void bridge.shell.openExternal("https://mpv.io/installation/")
          }
          className="mt-5 rounded-field border border-base-content/20 px-4 py-2 text-sm transition-colors hover:bg-primary hover:text-primary-content"
        >
          Installation guide
        </button>
      </div>
    </div>
  );
}
