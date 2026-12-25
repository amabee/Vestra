import { useQuery } from "@tanstack/react-query";
import { mediaKey, type MediaItem } from "@vestra/types";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { useWatchlist } from "@/lib/queries";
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
