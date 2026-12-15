import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { mediaKey, type MediaItem } from "@vestra/types";

import { animeDetailsHref, screenDetailsHref } from "./anime-command";

export function AnimeFeature({
  items,
  source = "",
  kind = "anime",
  index,
  onChange,
  blurAdult,
  renderKicker,
  sourceLabel,
  renderPrimaryAction,
}: {
  items: MediaItem[];
  source?: string;
  kind?: "anime" | "movie" | "tv";
  index: number;
  onChange: (value: number) => void;
  blurAdult: boolean;
  renderKicker?: (item: MediaItem) => ReactNode;
  sourceLabel?: (item: MediaItem) => string | undefined;
  renderPrimaryAction?: (item: MediaItem) => ReactNode;
}) {
  const [failedArt, setFailedArt] = useState<string[]>([]);
  const [artShape, setArtShape] = useState<{
    url: string;
    portraitCrop: boolean;
  }>();
  const item = items[index] ?? items[0];
  if (!item) return null;
  const providerName = sourceLabel?.(item);
  const screen = kind !== "anime";
  const label =
    kind === "movie" ? "movie" : kind === "tv" ? "TV show" : "anime";
  const art =
    item.images.backdrop && !failedArt.includes(item.images.backdrop)
      ? item.images.backdrop
      : item.images.poster;
  const portraitCrop =
    art &&
    (artShape?.url === art
      ? artShape.portraitCrop
      : art !== item.images.backdrop);
  const blurArtwork = item.isAdult && blurAdult;
  const active = items.indexOf(item);
  const step = (direction: number) =>
    onChange((active + direction + items.length) % items.length);

  return (
    <section
      className={screen ? "anime-feature screen-feature" : "anime-feature"}
      tabIndex={0}
      aria-label={screen ? `Featured ${label}s` : "Featured anime"}
      onKeyDown={(event) => {
        if (items.length < 2 || event.altKey || event.ctrlKey || event.metaKey)
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      {art && !failedArt.includes(art) && (
        <img
          className={`anime-feature-art${blurArtwork ? " adult" : ""}`}
          data-crop={portraitCrop ? "upper-center" : undefined}
          src={art}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            // A square or tall source loses much more of its top edge in a wide hero.
            setArtShape({
              url: art,
              portraitCrop: naturalWidth < naturalHeight * 1.25,
            });
          }}
          onError={() => setFailedArt((urls) => [...urls, art])}
        />
      )}
      <div className="anime-feature-copy" aria-live="polite">
        <span>
          {renderKicker?.(item) ??
            item.year ??
            (kind === "movie" ? "Movie" : kind === "tv" ? "TV show" : "Anime")}
          {items.length > 1 && ` · ${active + 1} of ${items.length}`}
        </span>
        <h2>{item.title}</h2>
        {item.overview && <p>{item.overview}</p>}
        <div className="anime-feature-actions">
          {renderPrimaryAction?.(item)}
          <Link
            className="anime-feature-link"
            data-anime-return={`feature:${mediaKey(item)}`}
            to={
              screen ? screenDetailsHref(item) : animeDetailsHref(item, source)
            }
          >
            {kind === "movie" ? "View details" : "View episodes"}
          </Link>
        </div>
        {providerName && (
          <p className="nova-home-hero-source">Using {providerName}</p>
        )}
      </div>
      {items.length > 1 && (
        <div className="anime-feature-controls">
          <button
            type="button"
            aria-label={`Previous featured ${label}`}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <div className="anime-feature-dots">
            {items.map((entry, position) => (
              <button
                key={mediaKey(entry)}
                type="button"
                aria-label={`Show ${entry.title}`}
                aria-current={position === active ? "true" : undefined}
                onClick={() => onChange(position)}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label={`Next featured ${label}`}
            onClick={() => step(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
      )}
    </section>
  );
}
