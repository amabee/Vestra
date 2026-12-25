import { mediaKey, type MediaItem } from "@vestra/types";
import { Link } from "react-router";
import {
  ContinueShelfNotice,
  RemoveFromContinueButton,
  useContinueShelf,
} from "@/lib/use-continue-shelf";
import type { ContinueTarget } from "../../../../shared/continue-shelf";

import {
  useHistory,
  useProgress,
  useTrending,
  useWatchlist,
} from "@/lib/queries";
import { screenDetailsHref } from "./anime-command";
import type { ScreenKind } from "../../../../shared/screen";
import { ScreenPoster } from "./screen-poster";

function continueTarget(
  item: Pick<MediaItem, "source" | "sourceId">,
  kind: ScreenKind,
): ContinueTarget {
  const { source, sourceId } = item;
  return kind === "movie"
    ? { kind, ref: { source, sourceId, kind } }
    : { kind, ref: { source, sourceId, kind } };
}

export function ScreenShelves({ kind }: { kind: ScreenKind }) {
  const shelf = useContinueShelf();
  const history = useHistory();
  const progress = useProgress();
  const saved = useWatchlist();
  const trending = useTrending(kind);
  const incomplete = new Map<string, number>();
  for (const entry of Object.values(progress.data ?? {}).sort(
    (a, b) => a.updatedAt - b.updatedAt,
  )) {
    if (entry.ref?.kind !== kind) continue;
    const key = mediaKey(entry.ref);
    if (
      !entry.completed &&
      entry.percent >= 0.01 &&
      !shelf.hidden(continueTarget(entry.ref, kind), entry.updatedAt)
    )
      incomplete.set(key, entry.percent);
  }
  const continuation = (history.data ?? [])
    .map((row) => row.snapshot)
    .filter((item) => incomplete.has(mediaKey(item)));

  return (
    <>
      <ContinueShelfNotice shelf={shelf} />
      <ScreenShelf
        name="Continue watching"
        id="continue"
        items={shelf.isPending ? [] : continuation}
        progress={incomplete}
        onRemove={(item) => shelf.remove.mutate(continueTarget(item, kind))}
        removing={shelf.remove.isPending}
      />
      <ScreenShelf
        name={kind === "movie" ? "Suggested movies" : "Suggested TV shows"}
        id="suggested"
        items={(trending.data ?? [])
          .flatMap((group) => group.items)
          .filter((item) => item.kind === kind)}
      />
      <ScreenShelf
        name="Watch later"
        id="saved"
        items={(saved.data ?? [])
          .filter((row) => row.ref.kind === kind && row.status === "planned")
          .map((row) => row.snapshot)}
      />
    </>
  );
}

function ScreenShelf({
  name,
  id,
  items,
  progress,
  onRemove,
  removing,
}: {
  name: string;
  id: string;
  items: MediaItem[];
  progress?: Map<string, number>;
  onRemove?: (item: MediaItem) => void;
  removing?: boolean;
}) {
  const titles = [
    ...new Map(items.map((item) => [mediaKey(item), item])).values(),
  ].slice(0, 12);
  if (!titles.length) return null;
  return (
    <section className="screen-shelf" aria-labelledby={`screen-shelf-${id}`}>
      <h2 id={`screen-shelf-${id}`}>{name}</h2>
      <div className="screen-shelf-posters" data-screen-shelf={id}>
        {titles.map((item) => {
          const key = mediaKey(item);
          const watched = progress?.get(key);
          const card = (
            <Link
              key={key}
              className="screen-shelf-card"
              to={`${screenDetailsHref(item)}${id === "continue" && item.kind === "tv" ? "?continue=1" : ""}`}
              data-screen-return={`${id}:${key}`}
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
          return onRemove ? (
            <div key={key}>
              {card}
              <RemoveFromContinueButton
                title={item.title}
                disabled={removing}
                onClick={() => onRemove(item)}
              />
            </div>
          ) : (
            card
          );
        })}
      </div>
    </section>
  );
}
