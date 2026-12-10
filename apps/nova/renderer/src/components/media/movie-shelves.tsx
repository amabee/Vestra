import { mediaKey, type MediaItem } from "@vestra/types";
import { Link } from "react-router";

import {
  useHistory,
  useProgress,
  useTrending,
  useWatchlist,
} from "@/lib/queries";
import { screenDetailsHref } from "./anime-command";
import { ScreenPoster } from "./screen-poster";

export function MovieShelves() {
  const history = useHistory();
  const progress = useProgress();
  const saved = useWatchlist();
  const trending = useTrending("movie");
  const incomplete = new Map<string, number>();
  for (const entry of Object.values(progress.data ?? {}).sort(
    (a, b) => a.updatedAt - b.updatedAt,
  )) {
    if (entry.ref?.kind !== "movie") continue;
    const key = mediaKey(entry.ref);
    if (entry.completed) incomplete.delete(key);
    else if (entry.percent >= 0.01) incomplete.set(key, entry.percent);
  }
  const continuation = (history.data ?? [])
    .map((row) => row.snapshot)
    .filter((item) => incomplete.has(mediaKey(item)));

  return (
    <>
      <MovieShelf
        name="Continue watching"
        id="continue"
        items={continuation}
        progress={incomplete}
      />
      <MovieShelf
        name="Suggested movies"
        id="suggested"
        items={(trending.data ?? [])
          .flatMap((group) => group.items)
          .filter((item) => item.kind === "movie")}
      />
      <MovieShelf
        name="Watch later"
        id="saved"
        items={(saved.data ?? [])
          .filter((row) => row.ref.kind === "movie" && row.status === "planned")
          .map((row) => row.snapshot)}
      />
    </>
  );
}

function MovieShelf({
  name,
  id,
  items,
  progress,
}: {
  name: string;
  id: string;
  items: MediaItem[];
  progress?: Map<string, number>;
}) {
  const titles = [
    ...new Map(items.map((item) => [mediaKey(item), item])).values(),
  ].slice(0, 12);
  if (!titles.length) return null;
  return (
    <section className="movie-shelf" aria-labelledby={`movie-shelf-${id}`}>
      <h2 id={`movie-shelf-${id}`}>{name}</h2>
      <div className="movie-shelf-posters" data-movie-shelf={id}>
        {titles.map((item) => {
          const key = mediaKey(item);
          const watched = progress?.get(key);
          return (
            <Link
              key={key}
              className="movie-shelf-card"
              to={screenDetailsHref(item)}
              data-movie-return={`${id}:${key}`}
            >
              <div className="screen-poster">
                <ScreenPoster item={item} />
                {watched !== undefined && (
                  <progress
                    max={1}
                    value={watched}
                    aria-label={`Watch progress for ${item.title}`}
                  />
                )}
              </div>
              <span>{item.title}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
