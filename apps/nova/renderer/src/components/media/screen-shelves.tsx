import { Trash2 } from "lucide-react";
import { mediaKey, type MediaItem, type WatchProgress } from "@vestra/types";
import { Link } from "react-router";
import type { ContinueTarget } from "../../../../shared/continue-shelf";
import type { ScreenKind } from "../../../../shared/screen";

import { watchWording } from "@/components/home/use-continue-entries";
import { MoreMenu } from "@/components/ui/more-menu";
import {
  useHistory,
  useProgress,
  useTrending,
  useWatchlist,
} from "@/lib/queries";
import {
  ContinueShelfNotice,
  useContinueShelf,
} from "@/lib/use-continue-shelf";
import { screenDetailsHref } from "@/lib/title-links";
import { AnimeCarousel, AnimePoster } from "./anime-hub-cards";
import { screenPosterUrl } from "./screen-artwork";
import { ScreenCard } from "./screen-card";

const SHELF_SIZE = 20;

function continueTarget(
  { source, sourceId }: Pick<MediaItem, "source" | "sourceId">,
  kind: ScreenKind,
): ContinueTarget {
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
  const latest = new Map<string, WatchProgress>();
  for (const entry of Object.values(progress.data ?? {}).sort(
    (a, b) => a.updatedAt - b.updatedAt,
  )) {
    if (
      entry.ref?.kind === kind &&
      !entry.completed &&
      entry.percent >= 0.01 &&
      !shelf.hidden(continueTarget(entry.ref, kind), entry.updatedAt)
    )
      latest.set(mediaKey(entry.ref), entry);
  }
  const started = shelf.isPending
    ? []
    : unique((history.data ?? []).map((row) => row.snapshot)).flatMap(
        (item) => {
          const entry = latest.get(mediaKey(item));
          return entry ? [{ item, entry }] : [];
        },
      );

  return (
    <>
      <ContinueShelfNotice shelf={shelf} />
      {started.length > 0 && (
        <AnimeCarousel id="continue" title="Pick up where you left off">
          {started.slice(0, SHELF_SIZE).map(({ item, entry }) => (
            <ContinueCard
              key={mediaKey(item)}
              item={item}
              entry={entry}
              kind={kind}
              removing={shelf.remove.isPending}
              onRemove={() => shelf.remove.mutate(continueTarget(item, kind))}
            />
          ))}
        </AnimeCarousel>
      )}
      <PosterShelf
        id="suggested"
        title={kind === "movie" ? "Trending films" : "Trending TV shows"}
        items={(trending.data ?? [])
          .flatMap((group) => group.items)
          .filter((item) => item.kind === kind)}
      />
      <PosterShelf
        id="saved"
        title="Watch later"
        items={(saved.data ?? [])
          .filter((row) => row.ref.kind === kind && row.status === "planned")
          .map((row) => row.snapshot)}
      />
    </>
  );
}

function unique(items: MediaItem[]) {
  return [...new Map(items.map((item) => [mediaKey(item), item])).values()];
}

export function PosterShelf({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  items: MediaItem[];
}) {
  const titles = unique(items).slice(0, SHELF_SIZE);
  if (!titles.length) return null;
  return (
    <AnimeCarousel id={id} title={title}>
      {titles.map((item) => (
        <ScreenCard key={mediaKey(item)} item={item} group={id} />
      ))}
    </AnimeCarousel>
  );
}

function ContinueCard({
  item,
  entry,
  kind,
  removing,
  onRemove,
}: {
  item: MediaItem;
  entry: WatchProgress;
  kind: ScreenKind;
  removing: boolean;
  onRemove: () => void;
}) {
  const to = `${screenDetailsHref(item)}${kind === "tv" ? "?continue=1" : ""}`;
  const returnKey = `continue:${mediaKey(item)}`;
  return (
    <article className="cine-card" data-kind={kind}>
      <div className="cine-pic">
        <Link
          className="cine-card-play"
          to={to}
          data-screen-return={returnKey}
          aria-label={`Continue ${item.title}`}
        >
          <AnimePoster
            item={{
              ...item,
              images: {
                ...item.images,
                poster: screenPosterUrl(item.images.poster),
              },
            }}
            landscape
          />
        </Link>
        <progress
          className="cine-progress"
          max={1}
          value={entry.percent}
          aria-label={`Watch progress for ${item.title}`}
        />
        <MoreMenu label={`More for ${item.title}`} className="cine-card-more">
          <button
            type="button"
            data-close
            aria-label={`Remove ${item.title} from Continue`}
            disabled={removing}
            onClick={onRemove}
          >
            <Trash2 size={16} aria-hidden="true" />
            Remove from this row
          </button>
        </MoreMenu>
      </div>
      <Link className="cine-card-name" to={to} data-screen-return={returnKey}>
        {item.title}
      </Link>
      <p className="cine-card-detail">
        {watchWording(kind, entry).detail.replace(/^Film, /, "")}
      </p>
    </article>
  );
}
