import { useQuery } from "@tanstack/react-query";
import { mediaKey, type MediaItem } from "@vestra/types";
import { Search, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { useWatchlist } from "@/lib/queries";
import { SearchTrigger } from "@/components/search/search-trigger";
import type { useAnimeHub } from "./anime-hub-context";
import { AnimePoster } from "./anime-hub-cards";
import { playlistKey } from "./playlist-picker";

const VIEWS = [
  ["discover", "Trending"],
  ["browse", "Sources"],
  ["later", "Watch later"],
  ["playlists", "Playlists"],
] as const;

/**
 * The row of tabs every anime page opens with. The Anime page switches its own
 * views in place, and the other pages link to them.
 */
export function AnimeTabs({
  current,
  provider,
  onView,
}: {
  current: string;
  provider: string;
  onView?: (view: string) => void;
}) {
  const watchlist = useWatchlist();
  const lists = useQuery({
    queryKey: playlistKey,
    queryFn: bridge.playlists.list,
  });
  const counts: Record<string, number | undefined> = {
    later: watchlist.data?.filter((row) => row.ref.kind === "anime").length,
    playlists: lists.data?.length,
  };
  const source = provider ? `source=${encodeURIComponent(provider)}` : "";
  const page = (path: string, label: string) => (
    <Link
      key={path}
      to={path + (source && `?${source}`)}
      aria-current={`/${current}` === path ? "page" : undefined}
    >
      {label}
    </Link>
  );
  const views = VIEWS.map(([view, label]) => {
    const name: ReactNode = (
      <>
        {label}
        {!!counts[view] && <span>{counts[view]}</span>}
      </>
    );
    return onView ? (
      <button
        key={view}
        type="button"
        aria-current={current === view ? "page" : undefined}
        onClick={() => onView(view)}
      >
        {name}
      </button>
    ) : (
      <Link key={view} to={`/anime?view=${view}${source && `&${source}`}`}>
        {name}
      </Link>
    );
  });
  return (
    <nav className="anime-hub-tabs" aria-label="Anime library">
      {views[0]}
      {page("/discover", "Discover")}
      {views.slice(1)}
      {page("/schedule", "Schedule")}
    </nav>
  );
}

/** Thumbnails that change the featured title. Arrow keys work too. */
export function FeaturedSwitcher({
  items,
  current,
  onChange,
}: {
  items: MediaItem[];
  current: MediaItem;
  onChange: (index: number) => void;
}) {
  return (
    <div
      className="anime-switcher"
      role="group"
      aria-label="Featured titles"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : -1;
        onChange((items.indexOf(current) + step + items.length) % items.length);
      }}
    >
      {items.map((item, index) => (
        <button
          key={mediaKey(item)}
          type="button"
          aria-label={`Show ${item.title}`}
          title={item.title}
          aria-current={item === current ? "true" : undefined}
          onClick={() => onChange(index)}
        >
          <AnimePoster item={item} landscape />
        </button>
      ))}
    </div>
  );
}

/** The search field, which also holds the Ctrl K palette. */
export function AnimeSearch({
  query,
  onSearch,
  items,
  source,
  onOpenTitle,
}: {
  query: string;
  /** Empty when the search is cleared. */
  onSearch: (query: string) => void;
  items: MediaItem[];
  source: string;
  onOpenTitle: (element: HTMLElement | null) => void;
}) {
  const [input, setInput] = useState(query);
  useEffect(() => setInput(query), [query]);
  return (
    <form
      className="anime-hub-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const next = input.trim();
        if (next || query) onSearch(next);
      }}
    >
      <Search size={17} aria-hidden="true" />
      <input
        aria-label="Search anime"
        placeholder="Search anime"
        value={input}
        maxLength={200}
        onChange={(event) => setInput(event.target.value)}
      />
      {input && (
        <button
          type="button"
          aria-label="Clear anime search"
          onClick={() => {
            setInput("");
            if (query) onSearch("");
          }}
        >
          <X size={16} />
        </button>
      )}
      <SearchTrigger
        kind="anime"
        items={items}
        source={source}
        onOpenTitle={onOpenTitle}
      />
    </form>
  );
}

export function AnimeSourceSelect({
  hub,
}: {
  hub: ReturnType<typeof useAnimeHub>;
}) {
  const { provider, available, sources, hasLocal } = hub;
  const some = !!sources.data?.length || hasLocal;
  return (
    <label className="cine-source">
      <span>Play from</span>
      <select
        aria-label="Streaming extension"
        value={provider}
        disabled={sources.isPending || !some}
        onChange={(event) => hub.patch({ source: event.target.value })}
      >
        {!provider && (
          <option value="">
            {some ? "Choose a source" : "No sources yet"}
          </option>
        )}
        {provider && !available && (
          <option value={provider} disabled>
            Source unavailable
          </option>
        )}
        {sources.data?.map((source) => (
          <option key={source.id} value={source.id}>
            {source.name}
          </option>
        ))}
        {hasLocal && <option value="local">Local files</option>}
      </select>
    </label>
  );
}
