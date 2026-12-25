import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { mediaKey, type MediaItem } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import { useHistory, useProgress, useWatchlist } from "@/lib/queries";
import { airingLabel, useAiringWeek } from "@/components/media/airing";
import {
  AnimeSearch,
  AnimeSourceSelect,
  AnimeTabs,
  FeaturedSwitcher,
} from "@/components/media/anime-bar";
import { AnimeHero } from "@/components/media/anime-hero";
import {
  AnimePoster,
  animeDetailLink,
} from "@/components/media/anime-hub-cards";
import { useAnimeHub } from "@/components/media/anime-hub-context";
import {
  animeListLabels,
  calendarWeek,
  localDateKey,
  parseCalendarDate,
} from "@/components/media/anime-hub-model";
import { animeMessage } from "@/components/media/anime-message";
import { CineTitle } from "@/components/media/cine-hero";
import { playlistKey } from "@/components/media/playlist-picker";
import { useScreenReturn } from "@/components/media/use-screen-return";
import type { AnimeScheduleEvent } from "../../../shared/anime-hub";
import "@/components/media/anime-hub.css";
import "@/styles/cinema.css";
import "@/components/media/anime-workspace.css";
import "./schedule.css";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const FIRST_DAY = "vestra-calendar-first-day";

function preferredFirstDay() {
  try {
    const value = Number(localStorage.getItem(FIRST_DAY) ?? 1);
    return Number.isInteger(value) && value >= 0 && value <= 6 ? value : 1;
  } catch {
    return 1;
  }
}

/** The current time, refreshed each minute so "next" stays next. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** "in 3 hours", only while an episode is less than a day away. */
function countdown(airingAt: number, now: Date) {
  const minutes = Math.ceil((airingAt * 1000 - now.getTime()) / 60_000);
  if (minutes >= 24 * 60) return null;
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "always" });
  return minutes < 60
    ? format.format(minutes, "minute")
    : format.format(Math.round(minutes / 60), "hour");
}

export function ScheduleRoute() {
  const hub = useAnimeHub();
  const navigate = useNavigate();
  const now = useNow();
  const { workspace, slide, setSlide, remember, rememberClick } =
    useScreenReturn();
  const rawFirst = Number(hub.params.get("first") ?? preferredFirstDay());
  const first =
    Number.isInteger(rawFirst) && rawFirst >= 0 && rawFirst <= 6 ? rawFirst : 1;
  const week = calendarWeek(parseCalendarDate(hub.params.get("date")), first);
  const status = hub.params.get("status") ?? "all";
  const showWatched = hub.params.get("watched") === "true";

  const watchlist = useWatchlist();
  const history = useHistory();
  const progress = useProgress();
  const lists = useQuery({
    queryKey: playlistKey,
    queryFn: bridge.playlists.list,
  });
  const saved = [watchlist, history, progress, lists];
  const pending = saved.some((query) => query.isPending);
  const listError = saved.find((query) => query.error)?.error;
  const signature = JSON.stringify([
    watchlist.data?.map((row) => [row.ref, row.status, row.updatedAt]),
    lists.data?.map((list) => [list.id, list.updatedAt]),
    history.data?.map((row) => [row.id, row.watchedAt]),
    Object.entries(progress.data ?? {}).map(([key, value]) => [
      key,
      value.updatedAt,
      value.completed,
    ]),
  ]);
  const result = useQuery({
    queryKey: [
      "anime-calendar",
      localDateKey(week.start),
      first,
      status,
      signature,
    ],
    queryFn: () =>
      bridge.anime.schedule({
        from: Math.floor(week.start.getTime() / 1000),
        until: Math.floor(week.end.getTime() / 1000),
        status,
      }),
    enabled: !pending && !listError,
    retry: false,
    staleTime: 120000,
  });
  const all = result.data?.events ?? [];
  const events = all.filter((event) => showWatched || !event.watched);
  // An empty list is not an empty library.
  const following = status !== "all" || !!result.data?.tracked;
  const watched = all.filter((event) => event.watched).length;

  // What airs next stays in place while the calendar below moves between weeks.
  const coming = useAiringWeek();
  const upcoming = [
    ...new Map(
      (coming.data?.events ?? [])
        .filter(
          (event) => !event.watched && event.airingAt * 1000 > now.getTime(),
        )
        .reverse()
        .map((event) => [mediaKey(event.item), event]),
    ).values(),
  ]
    .sort((a, b) => a.airingAt - b.airingAt)
    .slice(0, 5);
  const next = upcoming[slide] ?? upcoming[0];
  const waiting = coming.isLoading && !!watchlist.data?.length;
  const showHero = !!next || waiting;

  // A quiet week is shorter than a busy one. Holding the height keeps the
  // buttons under the pointer while stepping through weeks.
  const board = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const hold = () =>
    setHeight((value) => Math.max(value, board.current?.offsetHeight ?? 0));
  const moveWeek = (delta: number) => {
    hold();
    const target = new Date(week.start);
    target.setDate(target.getDate() + delta * 7);
    hub.patch({ date: localDateKey(target) });
  };
  const today = localDateKey(now);
  const thisWeek = week.days.some((day) => localDateKey(day) === today);
  const range = new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).formatRange(week.start, week.days[6]!);

  return (
    <div
      className="cine-page anime-workspace schedule-page"
      data-hero={showHero || undefined}
      ref={workspace}
      onClickCapture={rememberClick}
    >
      <div className="anime-bar">
        <AnimeTabs current="schedule" provider={hub.provider} />
        <div className="anime-bar-tools">
          <AnimeSearch
            query=""
            onSearch={(q) => {
              const search = new URLSearchParams({ q });
              if (hub.provider) search.set("source", hub.provider);
              void navigate(`/anime?${search}`);
            }}
            items={[
              ...new Map<string, MediaItem>(
                (watchlist.data ?? [])
                  .filter((row) => row.ref.kind === "anime")
                  .map((row) => [mediaKey(row.ref), row.snapshot]),
              ).values(),
            ]}
            source={hub.provider}
            onOpenTitle={remember}
          />
          <AnimeSourceSelect hub={hub} />
        </div>
      </div>

      {next ? (
        <NextUp event={next} provider={hub.provider} now={now}>
          {upcoming.length > 1 && (
            <FeaturedSwitcher
              items={upcoming.map((event) => event.item)}
              current={next.item}
              onChange={setSlide}
            />
          )}
        </NextUp>
      ) : waiting ? (
        <section className="cine-hero" data-art="none" data-size="medium">
          <div
            className="cine-hero-body cine-hero-loading"
            role="status"
            aria-label="Loading the next episode"
          >
            <span />
            <span />
            <span />
          </div>
        </section>
      ) : (
        <header className="cine-heading">
          <h1>Schedule</h1>
        </header>
      )}

      <div className="cine-sections">
        <section aria-labelledby="schedule-week">
          <div className="schedule-head">
            <div className="schedule-weeks">
              <button
                type="button"
                className="cine-tool"
                aria-label="Previous week"
                onClick={() => moveWeek(-1)}
              >
                <ChevronLeft size={19} />
              </button>
              <button
                type="button"
                className="cine-tool"
                aria-label="Next week"
                onClick={() => moveWeek(1)}
              >
                <ChevronRight size={19} />
              </button>
              <h2 id="schedule-week" aria-live="polite">
                {range}
              </h2>
              {!thisWeek && (
                <button
                  type="button"
                  className="cine-link"
                  onClick={() => {
                    hold();
                    hub.patch({ date: today });
                  }}
                >
                  Back to this week
                </button>
              )}
            </div>
            <div
              className="cine-pills"
              role="group"
              aria-label="Schedule options"
            >
              <button
                type="button"
                className="cine-pill-toggle"
                aria-pressed={showWatched}
                onClick={() =>
                  hub.patch({ watched: showWatched ? "" : "true" })
                }
              >
                Show watched
                {watched > 0 && <span>{watched}</span>}
              </button>
              <select
                aria-label="Schedule list status"
                data-active={status !== "all" || undefined}
                value={status}
                onChange={(event) => hub.patch({ status: event.target.value })}
              >
                <option value="all">All your lists</option>
                {Object.entries(animeListLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Week begins"
                value={first}
                onChange={(event) => {
                  try {
                    localStorage.setItem(FIRST_DAY, event.target.value);
                  } catch {}
                  hub.patch({ first: event.target.value });
                }}
              >
                {DAY_NAMES.map((day, index) => (
                  <option key={day} value={index}>
                    Week starts {day}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {hub.sources.error && (
            <div className="cine-notice anime-hub-feedback" role="alert">
              <span>Sources could not be loaded.</span>
              <button onClick={() => void hub.sources.refetch()}>
                Retry sources
              </button>
            </div>
          )}

          <div ref={board} style={{ minHeight: height || undefined }}>
            {listError || result.error ? (
              <div className="anime-hub-empty" role="alert">
                <h3>Could not load your schedule</h3>
                <p>{animeMessage(listError ?? result.error)}</p>
                <button
                  onClick={() => {
                    if (listError)
                      for (const query of saved) void query.refetch();
                    else void result.refetch();
                  }}
                >
                  Retry schedule
                </button>
              </div>
            ) : pending || result.isPending ? (
              <div
                className="schedule-week"
                role="status"
                aria-label="Loading schedule"
              >
                {week.days.map((day) => (
                  <div key={localDateKey(day)} className="schedule-skeleton">
                    <i />
                    <span />
                    <i />
                  </div>
                ))}
              </div>
            ) : !events.length ? (
              <div className="anime-hub-empty">
                <CalendarDays size={30} aria-hidden="true" />
                <h3>
                  {following
                    ? watched
                      ? "You are up to date this week"
                      : "Nothing airs this week"
                    : "Follow a show to see when it airs"}
                </h3>
                <p>
                  {following
                    ? watched
                      ? "Every episode from this week is marked as watched. Turn on Show watched to see them."
                      : "None of the titles you chose have an episode in these seven days. Try another week or list."
                    : "Save an anime to any list and its episodes appear here on the day they air."}
                </p>
                {!following && (
                  <Link
                    to={`/discover${hub.provider ? `?source=${encodeURIComponent(hub.provider)}` : ""}`}
                  >
                    Find something to watch
                  </Link>
                )}
              </div>
            ) : (
              <div className="schedule-week">
                {week.days.map((day) => {
                  const key = localDateKey(day);
                  const rows = events.filter(
                    (event) =>
                      localDateKey(new Date(event.airingAt * 1000)) === key,
                  );
                  return (
                    <section
                      key={key}
                      className="schedule-day"
                      aria-current={key === today ? "date" : undefined}
                      aria-label={day.toLocaleDateString(undefined, {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
                    >
                      <h3>
                        <span>
                          {day.toLocaleDateString(undefined, {
                            weekday: "short",
                          })}
                        </span>
                        <time dateTime={key}>{day.getDate()}</time>
                      </h3>
                      {rows.length ? (
                        <ul>
                          {rows.map((event) => (
                            <Episode
                              key={event.id}
                              event={event}
                              provider={hub.provider}
                            />
                          ))}
                        </ul>
                      ) : (
                        <p>No episodes</p>
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            <p className="schedule-note">
              Times are in{" "}
              {Intl.DateTimeFormat()
                .resolvedOptions()
                .timeZone.replaceAll("_", " ")}
              . They are broadcast times, so your source may add an episode
              later.
            </p>
            {result.data?.truncated && (
              <p className="schedule-note" role="status">
                There are more titles than one week can load. Choose a single
                list to see the rest.
              </p>
            )}
            {!!result.data?.unmatched.length && (
              <details className="schedule-unmatched">
                <summary>
                  {result.data.unmatched.length === 1
                    ? "1 title has no broadcast times"
                    : `${result.data.unmatched.length} titles have no broadcast times`}
                </summary>
                <p>
                  Their names did not match one exact title on AniList, so they
                  cannot be placed on the calendar.
                </p>
                <ul>
                  {result.data.unmatched.map((title, index) => (
                    <li key={`${title}-${index}`}>{title}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function NextUp({
  event,
  provider,
  now,
  children,
}: {
  event: AnimeScheduleEvent;
  provider: string;
  now: Date;
  children?: ReactNode;
}) {
  const { item } = event;
  const when = airingLabel(event.airingAt, now).replace(
    /^(Today|Tonight|Tomorrow)/,
    (word) => word.toLowerCase(),
  );
  const left = countdown(event.airingAt, now);
  return (
    <AnimeHero label="Next episode from your lists" item={item} size="medium">
      <div className="cine-hero-foot">
        <div className="anime-lead" aria-live="polite">
          <CineTitle>{item.title}</CineTitle>
          <p className="schedule-next">
            Episode {event.episode} airs {when}
            {left && <span>{left}</span>}
          </p>
          <div className="cine-actions">
            <Link
              className="cine-pill"
              to={animeDetailLink(item, provider)}
              data-anime-return={`next:${mediaKey(item)}`}
            >
              View episodes
            </Link>
          </div>
        </div>
        {children}
      </div>
    </AnimeHero>
  );
}

function Episode({
  event,
  provider,
}: {
  event: AnimeScheduleEvent;
  provider: string;
}) {
  const date = new Date(event.airingAt * 1000);
  const { title } = event.item;
  return (
    <li className="schedule-episode" data-watched={event.watched || undefined}>
      <Link
        to={animeDetailLink(event.item, provider)}
        data-anime-return={`event:${event.id}`}
        title={title}
      >
        <span className="cine-pic">
          <AnimePoster item={event.item} landscape />
        </span>
        <time dateTime={date.toISOString()}>
          {date.toLocaleTimeString(undefined, {
            hour: "numeric",
            minute: "2-digit",
          })}
        </time>
        <strong>{title}</strong>
        <small>
          Episode {event.episode}
          {event.status !== "watching" &&
            `, ${animeListLabels[event.status].toLowerCase()}`}
        </small>
        {event.watched && (
          <small className="schedule-watched">
            <Check size={14} aria-hidden="true" />
            Watched
          </small>
        )}
      </Link>
    </li>
  );
}
