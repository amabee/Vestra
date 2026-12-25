import { Bookmark, Check, ListPlus, Play, Trash2 } from "lucide-react";
import { mediaKey, type MediaItem, type WatchlistStatus } from "@vestra/types";
import { Link } from "react-router";

import { CoverArt } from "@/components/manga/manga-library";
import { airingLabel, useAiringWeek } from "@/components/media/airing";
import {
  AnimeCarousel,
  AnimePoster,
  animeDetailLink,
} from "@/components/media/anime-hub-cards";
import { animeListLabels } from "@/components/media/anime-hub-model";
import { AnimeUnwatchedBadge } from "@/components/media/completion-badges";
import { MoreMenu } from "@/components/ui/more-menu";
import type { AnimeCatalogueTitle } from "../../../../shared/anime-hub";
import type { ContinueEntry, MangaArtwork } from "./use-continue-entries";

const ignoreIssue = () => undefined;

export function MangaCover({ book, source, images, lookups }: MangaArtwork) {
  return (
    <CoverArt
      book={book}
      provider={source}
      images={images}
      lookups={lookups}
      attempt={0}
      onIssue={ignoreIssue}
    />
  );
}

/** Everything part-way through, in one row. The artwork itself resumes. */
export function InProgressShelf({
  entries,
  title,
  available,
  onRemove,
  removing,
}: {
  entries: ContinueEntry[];
  title: string;
  /** False when no anime source can play right now. */
  available: boolean;
  onRemove: (entry: ContinueEntry) => void;
  removing: boolean;
}) {
  return (
    <AnimeCarousel id="continue" title={title}>
      {entries.map((entry) => (
        <InProgressCard
          key={entry.key}
          entry={entry}
          available={available}
          onRemove={onRemove}
          removing={removing}
        />
      ))}
    </AnimeCarousel>
  );
}

function InProgressCard({
  entry,
  available,
  onRemove,
  removing,
}: {
  entry: ContinueEntry;
  available: boolean;
  onRemove: (entry: ContinueEntry) => void;
  removing: boolean;
}) {
  const needsSource = entry.kind === "anime" && !available;
  const art = entry.manga ? (
    <MangaCover {...entry.manga} />
  ) : (
    entry.item && <AnimePoster item={entry.item} landscape />
  );
  return (
    <article className="cine-card" data-kind={entry.kind}>
      <div className="cine-pic">
        {needsSource ? (
          <Link
            className="cine-card-play"
            aria-label={`Choose a source for ${entry.title}`}
            to={`${entry.detailsHref}${entry.detailsHref?.includes("?") ? "&" : "?"}chooseSource=1`}
          >
            {art}
          </Link>
        ) : (
          <button
            type="button"
            className="cine-card-play"
            aria-label={entry.label}
            aria-busy={entry.pending || undefined}
            disabled={entry.pending}
            data-screen-return={entry.returnKey}
            onClick={entry.resume}
          >
            {art}
            <span className="cine-card-glyph" aria-hidden="true">
              <Play size={20} className="fill-current" />
            </span>
          </button>
        )}
        {entry.percent != null && (
          <progress
            className="cine-progress"
            max={1}
            value={entry.percent}
            aria-label={`Progress for ${entry.title}`}
          />
        )}
        <MoreMenu label={`More for ${entry.title}`} className="cine-card-more">
          {entry.detailsHref && (
            <Link to={entry.detailsHref} data-close>
              Open details
            </Link>
          )}
          <button
            type="button"
            data-close
            aria-label={`Remove ${entry.title} from Continue`}
            disabled={removing}
            onClick={() => onRemove(entry)}
          >
            <Trash2 size={16} aria-hidden="true" />
            Remove from this row
          </button>
        </MoreMenu>
      </div>
      {entry.detailsHref ? (
        <Link className="cine-card-name" to={entry.detailsHref}>
          {entry.title}
        </Link>
      ) : (
        <span className="cine-card-name">{entry.title}</span>
      )}
      <p className="cine-card-detail">
        {entry.pending
          ? "Opening…"
          : needsSource
            ? "Choose a source to resume"
            : entry.detail}
      </p>
      {entry.error && (
        <p className="cine-card-error" role="alert">
          {entry.error}
        </p>
      )}
    </article>
  );
}

export function AiringShelf({
  provider,
  scheduleHref,
}: {
  provider: string;
  scheduleHref: string;
}) {
  const week = useAiringWeek();
  const events = (week.data?.events ?? []).filter((event) => !event.watched);
  return (
    <AnimeCarousel
      id="airing"
      title="New episodes this week"
      loading={week.isLoading}
      trailing={
        <Link className="cine-link" to={scheduleHref}>
          Full schedule
        </Link>
      }
      empty={
        week.error ? (
          <p className="cine-quiet" role="alert">
            The schedule could not be loaded.{" "}
            <button
              type="button"
              className="cine-link"
              onClick={() => void week.refetch()}
            >
              Retry
            </button>
          </p>
        ) : !events.length ? (
          <p className="cine-quiet">
            Nothing from your lists airs in the next seven days.
          </p>
        ) : undefined
      }
    >
      {events.map((event) => (
        <article className="cine-poster" key={event.id}>
          <Link
            className="cine-pic"
            to={animeDetailLink(event.item, provider)}
            aria-label={`Details for ${event.item.title}`}
          >
            <AnimePoster item={event.item} />
          </Link>
          <Link
            className="cine-card-name"
            to={animeDetailLink(event.item, provider)}
          >
            {event.item.title}
          </Link>
          <p className="cine-card-detail">
            Episode {event.episode}
            <br />
            {airingLabel(event.airingAt)}
          </p>
        </article>
      ))}
    </AnimeCarousel>
  );
}

export function PosterCard({
  title,
  provider,
  status,
  busy,
  working,
  onPlay,
  onStatus,
  onPlaylist,
}: {
  title: AnimeCatalogueTitle;
  provider: string;
  /** Undefined when the title is not in the user's lists. */
  status?: WatchlistStatus;
  busy?: boolean;
  working?: boolean;
  onPlay?: () => void;
  onStatus: (status: WatchlistStatus) => void;
  onPlaylist: () => void;
}) {
  const { item } = title;
  const facts = [
    item.year,
    title.format === "MOVIE"
      ? "Film"
      : title.totalEpisodes
        ? `${title.totalEpisodes} episodes`
        : null,
  ].filter(Boolean);
  return (
    <article className="cine-poster" data-media-key={mediaKey(item)}>
      <div className="cine-pic">
        <Link
          to={animeDetailLink(item, provider)}
          aria-label={`Details for ${item.title}`}
        >
          <AnimePoster item={item} />
        </Link>
        <MoreMenu label={`More for ${item.title}`} className="cine-card-more">
          {onPlay && (
            <button
              type="button"
              data-close
              aria-label={`Play ${item.title}`}
              disabled={busy}
              onClick={onPlay}
            >
              <Play size={16} aria-hidden="true" /> Play next episode
            </button>
          )}
          {status ? (
            <StatusField
              item={item}
              status={status}
              disabled={working}
              onChange={onStatus}
            />
          ) : (
            <button
              type="button"
              data-close
              aria-label={`Save ${item.title} to Plan to watch`}
              disabled={working}
              onClick={() => onStatus("planned")}
            >
              <Bookmark size={16} aria-hidden="true" /> Plan to watch
            </button>
          )}
          <button
            type="button"
            data-close
            aria-label={`Add ${item.title} to playlist`}
            onClick={onPlaylist}
          >
            <ListPlus size={16} aria-hidden="true" /> Add to playlist
          </button>
        </MoreMenu>
      </div>
      <Link className="cine-card-name" to={animeDetailLink(item, provider)}>
        {item.title}
      </Link>
      <p className="cine-card-detail">
        {busy ? "Opening…" : facts.join(", ") || "Not dated yet"}
      </p>
      <AnimeUnwatchedBadge
        provider={provider}
        item={item}
        aired={
          title.airedEpisodes ??
          (item.status === "released" ? title.totalEpisodes : null)
        }
      />
    </article>
  );
}

export function StatusField({
  item,
  status,
  disabled,
  onChange,
}: {
  item: Pick<MediaItem, "title">;
  status: WatchlistStatus;
  disabled?: boolean;
  onChange: (status: WatchlistStatus) => void;
}) {
  return (
    <label className="cine-menu-field">
      <span>
        <Check size={16} aria-hidden="true" /> In your list
      </span>
      <select
        aria-label={`List status for ${item.title}`}
        value={status}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as WatchlistStatus)}
      >
        {Object.entries(animeListLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
