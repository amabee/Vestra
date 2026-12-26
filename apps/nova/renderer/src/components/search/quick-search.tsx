import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mediaKey, type MediaItem, type Settings } from "@vestra/types";
import {
  BookOpen,
  Clock,
  CornerDownLeft,
  Film,
  Moon,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { MangaCover } from "@/components/home/home-shelves";
import type { ContinueEntry } from "@/components/home/use-continue-entries";
import { useMyMedia } from "@/components/home/use-my-media";
import {
  useAnimeHubActions,
  useAnimeSource,
} from "@/components/media/anime-hub-context";
import { bridge, type SettingsPatch } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import { keys, useSettings } from "@/lib/queries";
import {
  animeDetailsHref,
  mangaDetailsHref,
  screenDetailsHref,
} from "@/lib/title-links";
import { useQuery } from "@tanstack/react-query";
import { CoverImage } from "./cover-image";
import { findPages, matchesWords, PAGES, SETTINGS } from "./places";
import { useRecentSearches } from "./recent";
import { useQuickSearch, type SearchTab } from "./store";
import {
  useDebounced,
  useKept,
  useTitleSearch,
  worthAsking,
} from "./use-title-search";
import "./quick-search.css";

const TABS: { id: SearchTab; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "anime", label: "Anime" },
  { id: "manga", label: "Manga" },
  { id: "screen", label: "Films and TV" },
];
const KIND_NAMES: Partial<Record<MediaItem["kind"], string>> = {
  anime: "Anime",
  movie: "Film",
  tv: "TV show",
};
const STATUS_NAMES = {
  planned: "Planned",
  watching: "Watching",
  completed: "Finished",
  paused: "Paused",
  dropped: "Dropped",
};

interface Preview {
  text: string;
  percent?: number | null;
  action: string;
  resumes?: boolean;
  second?: { label: string; run: () => void };
}
interface Row {
  key: string;
  group: string;
  title: string;
  detail?: string;
  /** What Enter does, shown on the row that is selected. */
  hint: string;
  run: () => void;
  icon?: LucideIcon;
  art?: ReactNode;
  blurred?: boolean;
  preview?: Preview;
  on?: boolean;
  error?: string;
}

/** Opens from anywhere with Ctrl K. */
export function QuickSearch() {
  const isOpen = useQuickSearch((state) => state.isOpen);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k" ||
        event.repeat
      )
        return;
      const search = useQuickSearch.getState();
      if (!search.isOpen && document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (search.isOpen) search.close();
      else
        search.open(
          document.querySelector<HTMLElement>("[data-search-button]"),
        );
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return isOpen ? <SearchWindow /> : null;
}

/** The part of a title that was typed. */
function Marked({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

function SearchWindow() {
  const { scope, opener, close } = useQuickSearch.getState();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const cache = useQueryClient();
  const { data: settings } = useSettings();
  const [tab, setTab] = useState<SearchTab>(scope?.tab ?? "all");
  const [value, setValue] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const query = value.trim().replace(/\s+/g, " ");
  const settled = useDebounced(query, 400);
  const asking = worthAsking(query);
  const searchable = asking && worthAsking(settled) ? settled : "";

  useLayoutEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
    const element = dialog.current;
    return () => {
      element?.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  const recent = useRecentSearches(settings?.privacy.trackHistory !== false);
  const animeSource = useAnimeSource();
  const source = scope?.source || animeSource.provider;
  const hub = { ...animeSource, provider: source };
  const media = useMyMedia({
    hub,
    controls: useAnimeHubActions(source),
    origin: "home",
  });
  const bookmarks = useQuery({
    queryKey: ["manga-bookmarks"],
    queryFn: () => bridge.manga.bookmarks(),
  });
  const save = useMutation({
    mutationFn: (patch: SettingsPatch) => bridge.settings.patch(patch),
    onSuccess: (next: Settings) => cache.setQueryData(keys.settings, next),
  });
  const results = useTitleSearch(searchable, {
    anime: tab === "all" || tab === "anime",
    manga: tab === "all" || tab === "manga",
    screen: tab === "all" || tab === "screen",
  });

  // Resuming takes a moment. The window waits, so a failure can be shown.
  const session = usePlayer((state) => state.sessionId);
  const firstSession = useRef(session);
  useEffect(() => {
    if (starting && session !== firstSession.current) close();
  }, [starting, session, close]);

  const showAdult = settings?.privacy.showAdultContent === true;
  const blurAdult = settings?.privacy.blurAdultContent !== false;
  const inTab = (kind: string) =>
    tab === "all" ||
    (tab === "screen" ? kind === "movie" || kind === "tv" : tab === kind);
  const matches = (title: string) =>
    title.toLowerCase().includes(query.toLowerCase()) ||
    matchesWords(title, query);
  const allowed = (item: MediaItem) => showAdult || !item.isAdult;
  const animeFound = useKept(results.anime, mediaKey, matches).filter(
    (item) => allowed(item) && inTab("anime"),
  );
  const mangaFound = useKept(
    results.manga,
    (row) => String(row.id),
    matches,
  ).filter(() => inTab("manga"));
  const screenFound = useKept(results.screen, mediaKey, matches).filter(
    (item) => allowed(item) && inTab(item.kind),
  );

  const leave = (action: () => void) => {
    close();
    action();
  };
  const goTo = (to: string) => () => leave(() => void navigate(to));
  // Only searches for titles are worth offering again.
  const openTitle = (to: string) => () =>
    leave(() => {
      recent.add(query);
      scope?.onOpenTitle?.(opener);
      void navigate(to);
    });

  const picture = (item: MediaItem) => {
    const url = item.images.poster ?? item.images.backdrop;
    return url ? <img src={url} alt="" referrerPolicy="no-referrer" /> : null;
  };
  const entries = new Map(
    media.inProgress.entries.map((entry) => [entry.key, entry]),
  );
  const resumeRow = (entry: ContinueEntry, group: string): Row => {
    const { item, manga } = entry;
    const details = entry.detailsHref
      ? openTitle(entry.detailsHref)
      : undefined;
    const resume = () => {
      if (entry.kind === "manga") return leave(entry.resume);
      setStarting(true);
      entry.resume();
    };
    const canResume = entry.playable || !details;
    return {
      key: entry.key,
      group,
      title: entry.title,
      detail: entry.pending ? "Opening…" : entry.detail,
      hint: canResume ? "Enter to resume" : "Enter to open",
      run: canResume ? resume : details!,
      icon: entry.kind === "manga" ? BookOpen : Film,
      art: manga ? <MangaCover {...manga} /> : item && picture(item),
      blurred: !!item?.isAdult && blurAdult,
      error: entry.error,
      preview: {
        text: entry.detail,
        percent: entry.percent,
        action: entry.pending
          ? "Opening…"
          : canResume
            ? entry.action
            : "View episodes",
        resumes: canResume,
        ...(details && canResume
          ? {
              second: {
                label: entry.kind === "movie" ? "Details" : "All episodes",
                run: details,
              },
            }
          : {}),
      },
    };
  };
  const titleRow = (item: MediaItem, group: string, note?: string): Row => {
    const entry = entries.get(mediaKey(item));
    if (entry) return resumeRow(entry, group);
    const facts = [KIND_NAMES[item.kind], item.year].filter(Boolean).join(", ");
    return {
      key: mediaKey(item),
      group,
      title: item.title,
      detail: [note, facts].filter(Boolean).join(". "),
      hint: "Enter to open",
      run: openTitle(
        item.kind === "anime"
          ? animeDetailsHref(item, source)
          : screenDetailsHref(item),
      ),
      icon: Film,
      art: picture(item),
      blurred: item.isAdult === true && blurAdult,
      preview: {
        text: item.overview?.replace(/\s+/g, " ") || facts,
        action: item.kind === "movie" ? "View film" : "View episodes",
      },
    };
  };
  const mangaRow = (
    manga: { id: number | string; title: string; cover?: string },
    group: string,
    detail: string,
    to = mangaDetailsHref(manga.id, manga.title),
  ): Row => ({
    key: `manga-title:${manga.id}`,
    group,
    title: manga.title,
    detail,
    hint: "Enter to open",
    run: openTitle(to),
    icon: BookOpen,
    art: manga.cover ? <CoverImage handle={manga.cover} /> : null,
    preview: { text: detail, action: "View chapters" },
  });

  /* What is on this computer, which answers at once. */
  const mine: { item: MediaItem; note?: string }[] = [];
  const seen = new Set<string>();
  for (const row of media.watchlist.data ?? [])
    mine.push({ item: row.snapshot, note: STATUS_NAMES[row.status] });
  for (const row of [...(media.history.data ?? [])].sort(
    (a, b) => b.watchedAt - a.watchedAt,
  ))
    mine.push({ item: row.snapshot, note: "Watched" });
  const known = mine.filter(({ item }) => {
    const key = mediaKey(item);
    if (seen.has(key) || (item.isAdult && !showAdult)) return false;
    seen.add(key);
    return true;
  });
  const themeName =
    document.documentElement.dataset.colorMode === "light" ? "dark" : "light";
  const themeRow: Row = {
    key: "theme",
    group: "Settings",
    title: `Switch to ${themeName} mode`,
    hint: "Enter to switch",
    icon: themeName === "light" ? Sun : Moon,
    run: () => save.mutate({ appearance: { theme: themeName } }),
  };
  const pageRow = (page: (typeof PAGES)[number], group: string): Row => ({
    key: `page:${page.to}`,
    group,
    title: page.label,
    hint: "Enter to open",
    icon: CornerDownLeft,
    run: goTo(page.to),
  });

  const rows: Row[] = [];
  let exact = false;
  const add = (list: Row[], limit = Infinity) => {
    let left = limit;
    for (const row of list) {
      if (left <= 0) break;
      if (rows.some(({ key }) => key === row.key)) continue;
      rows.push(row);
      left--;
    }
  };
  const pageItems = (scope?.items ?? []).filter(
    (item) => (showAdult || !item.isAdult) && inTab(item.kind),
  );

  if (!query) {
    add(
      media.inProgress.entries
        .filter((entry) => inTab(entry.kind))
        .map((entry) => resumeRow(entry, "Continue")),
      4,
    );
    if (!rows.length)
      add(
        pageItems.map((item) => titleRow(item, "On this page")),
        4,
      );
    add(
      recent.rows.map((text) => ({
        key: `recent:${text}`,
        group: "Recent searches",
        title: text,
        hint: "Enter to search",
        icon: Clock,
        run: () => {
          setValue(text);
          setChosen(null);
          input.current?.focus();
        },
      })),
      3,
    );
    if (rows.length < 4)
      add(
        [
          ...PAGES.filter(
            ({ to }) =>
              ["/discover", "/manga", "/films", "/library"].includes(to) &&
              to !== pathname,
          ).map((page) => pageRow(page, "Go to")),
        ],
        4,
      );
  } else {
    const places =
      tab === "all" && query.length > 1
        ? [
            ...findPages(query).map((page) => pageRow(page, "Pages")),
            ...(matchesWords(`${themeRow.title} theme appearance`, query)
              ? [themeRow]
              : []),
            ...SETTINGS.filter((row) => matchesWords(row.label, query)).map(
              ({ label, section, sectionName, toggle }): Row => {
                const on = toggle
                  ? !!(
                      settings?.[toggle.group] as
                        Record<string, unknown> | undefined
                    )?.[toggle.key]
                  : undefined;
                return {
                  key: `setting:${label}`,
                  group: "Settings",
                  title: label,
                  detail: `Settings, ${sectionName}`,
                  icon: SlidersHorizontal,
                  on,
                  hint: toggle
                    ? `Enter to turn ${on ? "off" : "on"}`
                    : "Enter to open",
                  run: toggle
                    ? () =>
                        save.mutate({
                          [toggle.group]: { [toggle.key]: !on },
                        } as SettingsPatch)
                    : goTo(
                        `/settings?${new URLSearchParams({ section, setting: label })}`,
                      ),
                };
              },
            ),
            ...(["anime", "manga"] as const)
              .filter(
                (kind) =>
                  query.length > 2 &&
                  matchesWords(`add ${kind} source extension`, query),
              )
              .map((kind): Row => ({
                key: `add:${kind}`,
                group: "Extensions",
                title: `Add ${kind === "anime" ? "an anime" : "a manga"} source`,
                hint: "Enter to open",
                icon: Plus,
                run: goTo(`/extensions?add=${kind}`),
              })),
          ].filter(
            (row, index, all) =>
              all.slice(0, index).filter(({ group }) => group === row.group)
                .length < 5,
          )
        : [];
    // Typing the name of a page or a setting means that, not a title like it.
    exact =
      query.length > 2 &&
      places.some((row) =>
        row.title.toLowerCase().startsWith(query.toLowerCase()),
      );
    if (exact) add(places);
    const limit = tab === "all" ? 3 : 8;
    add(
      [
        ...media.inProgress.entries
          .filter((entry) => inTab(entry.kind) && matches(entry.title))
          .map((entry) => resumeRow(entry, "In your lists")),
        ...known
          .filter(({ item }) => inTab(item.kind) && matches(item.title))
          .map(({ item, note }) => titleRow(item, "In your lists", note)),
        ...(bookmarks.data ?? [])
          .filter(({ book }) => inTab("manga") && matches(book.title))
          .map(({ kind, source: from, book }) =>
            mangaRow(
              book,
              "In your lists",
              "Bookmarked. Manga",
              kind === "catalogue"
                ? undefined
                : `/manga?${new URLSearchParams({ source: from, bookSource: from, book: book.id, title: book.title.slice(0, 500) })}`,
            ),
          ),
      ],
      limit,
    );
    const here = pageItems.filter((item) => matches(item.title));
    add(
      [...here.filter(({ kind }) => kind === "anime"), ...animeFound].map(
        (item) => titleRow(item, "Anime"),
      ),
      limit,
    );
    add(
      mangaFound.map((manga) =>
        mangaRow(
          manga,
          "Manga",
          [
            manga.origin === "KR"
              ? "Manhwa"
              : manga.origin === "CN"
                ? "Manhua"
                : "Manga",
            manga.status === "RELEASING"
              ? "ongoing"
              : manga.status === "FINISHED"
                ? "finished"
                : "",
          ]
            .filter(Boolean)
            .join(", "),
        ),
      ),
      limit,
    );
    add(
      [
        ...here.filter(({ kind }) => kind === "movie" || kind === "tv"),
        ...screenFound,
      ].map((item) => titleRow(item, "Films and TV")),
      limit,
    );
    if (!exact) add(places);
  }

  const waiting =
    !!query &&
    asking &&
    (settled !== query || (results.isPending && !!settings));
  const nothing = !!query && !rows.length && !waiting;
  if (nothing) {
    add(
      known.map(({ item, note }) =>
        titleRow(item, "Titles from your lists", note),
      ),
      3,
    );
  }
  if (query) {
    if (!waiting && results.down.length)
      add([
        {
          key: "down",
          group: "Not searched",
          title: `${results.down.join(", ")} did not answer`,
          detail: "These results leave it out.",
          hint: "Enter to try again",
          icon: TriangleAlert,
          run: results.retry,
        },
      ]);
    // Only a page about the same thing can show these results itself.
    const onPage = scope?.tab === tab ? scope.onSearch : undefined;
    const elsewhere =
      tab === "anime"
        ? `/anime?${new URLSearchParams({ q: query, view: "discover", ...(source ? { source } : {}) })}`
        : `/search?${new URLSearchParams({ q: query })}`;
    if (!nothing || onPage)
      add([
        {
          key: "all",
          group: "",
          title: `See every result for “${query}”`,
          hint: "Enter to search",
          icon: Search,
          run: () =>
            leave(() => {
              recent.add(query);
              if (onPage) onPage(query);
              else void navigate(elsewhere);
            }),
        },
      ]);
  }

  // The choice follows its row, so results arriving above do not move it.
  const at = rows.findIndex(({ key }) => key === chosen);
  const active = Math.max(0, at);
  const current = rows[active];
  const shownFor = useRef<string | null>(null);
  if (current?.preview) shownFor.current = current.key;
  // Looking for a page or a setting, artwork beside it would only distract.
  const previewed = exact
    ? undefined
    : (rows.find((row) => row.key === shownFor.current && row.preview) ??
      rows.find((row) => row.preview));

  // The window keeps its size while the next answers are on their way.
  const wide = useRef(false);
  wide.current = !!previewed || (waiting && !exact && wide.current);

  useEffect(() => {
    dialog.current
      ?.querySelector('[role="option"][aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [current?.key]);

  const groups: { name: string; rows: { row: Row; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    const last = groups.at(-1);
    if (last?.name === row.group) last.rows.push({ row, index });
    else groups.push({ name: row.group, rows: [{ row, index }] });
  });

  return (
    <dialog
      ref={dialog}
      className="quick-search"
      aria-label="Quick search"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="quick-search-box">
        <div className="quick-search-field">
          <Search size={21} strokeWidth={1.8} aria-hidden="true" />
          <input
            ref={input}
            role="combobox"
            aria-label="Search titles, pages and settings"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={current ? `${id}-${active}` : undefined}
            placeholder="Search titles, pages and settings"
            value={value}
            maxLength={200}
            spellCheck={false}
            onChange={(event) => {
              setValue(event.target.value);
              setChosen(null);
              setStarting(false);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !rows.length) return;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                setChosen(
                  rows[(active + step + rows.length) % rows.length]!.key,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                current?.run();
              }
            }}
          />
          {waiting && <i className="quick-search-busy" aria-hidden="true" />}
          <button
            type="button"
            className="quick-search-close"
            aria-label="Close search"
            onClick={close}
          >
            Esc
          </button>
        </div>
        <div
          className="quick-search-tabs"
          role="group"
          aria-label="What to search"
        >
          {TABS.map(({ id: name, label }) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => {
                setTab(name);
                setChosen(null);
                input.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="quick-search-body" data-preview={wide.current}>
          <div className="quick-search-results">
            {nothing && (
              <div className="quick-search-none" role="status">
                <h2>Nothing found for “{query}”</h2>
                <p>
                  Check the spelling, or try the title in its original language.
                </p>
              </div>
            )}
            {waiting && !rows.some((row) => row.preview) && (
              <p className="quick-search-wait" role="status">
                Searching…
              </p>
            )}
            <div id={`${id}-list`} role="listbox" aria-label="Results">
              {groups.map(({ name, rows: inside }) => (
                <div
                  key={`${name}-${inside[0]!.row.key}`}
                  role="group"
                  aria-label={name || "More"}
                >
                  {name && (
                    <div className="quick-search-group">
                      <span aria-hidden="true">{name}</span>
                      {name === "Recent searches" && (
                        <button type="button" onClick={recent.clear}>
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                  {inside.map(({ row, index }) => {
                    const Icon = row.icon ?? Search;
                    return (
                      <div
                        key={row.key}
                        id={`${id}-${index}`}
                        role="option"
                        aria-selected={index === active}
                        className="quick-search-row"
                        onPointerMove={() => {
                          if (index !== active) setChosen(row.key);
                        }}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={row.run}
                      >
                        <span
                          className={row.preview ? "quick-search-art" : ""}
                          data-blurred={row.blurred || undefined}
                          aria-hidden="true"
                        >
                          {row.art || <Icon size={19} strokeWidth={1.8} />}
                        </span>
                        <span className="quick-search-copy">
                          <b>
                            <Marked text={row.title} query={query} />
                          </b>
                          {row.detail && <small>{row.detail}</small>}
                          {row.error && <small role="alert">{row.error}</small>}
                        </span>
                        {index === active && (
                          <span className="quick-search-hint">{row.hint}</span>
                        )}
                        {row.on !== undefined && (
                          <>
                            <span className="sr-only">
                              {row.on ? "On" : "Off"}
                            </span>
                            <i
                              className="quick-search-switch"
                              data-on={row.on}
                              aria-hidden="true"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            {save.isError && (
              <p className="quick-search-wait" role="alert">
                That setting could not be saved. Try again.
              </p>
            )}
          </div>
          {previewed?.preview && (
            <aside
              className="quick-search-preview"
              aria-label={previewed.title}
              key={previewed.key}
            >
              <div data-blurred={previewed.blurred || undefined}>
                {previewed.art}
              </div>
              <div className="quick-search-about">
                <h2>{previewed.title}</h2>
                <p>{previewed.preview.text}</p>
                {!!previewed.preview.percent && (
                  <i
                    className="quick-search-progress"
                    style={
                      {
                        "--done": `${previewed.preview.percent * 100}%`,
                      } as React.CSSProperties
                    }
                  />
                )}
                <div>
                  <button
                    type="button"
                    className="quick-search-main"
                    onClick={previewed.run}
                  >
                    {previewed.preview.resumes && (
                      <Play
                        size={17}
                        className="fill-current"
                        aria-hidden="true"
                      />
                    )}
                    {previewed.preview.action}
                  </button>
                  {previewed.preview.second && (
                    <button
                      type="button"
                      onClick={previewed.preview.second.run}
                    >
                      {previewed.preview.second.label}
                    </button>
                  )}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </dialog>
  );
}
