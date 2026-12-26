import { Bookmark, ListPlus, Play, X } from "lucide-react";
import type { ReactNode } from "react";
import { mediaKey, type MediaItem } from "@vestra/types";
import { Link } from "react-router";
import { MoreMenu } from "@/components/ui/more-menu";
import { animeDetailsHref } from "@/lib/title-links";
import { AnimePoster } from "./anime-hub-cards";

export function AnimeTile({
  item,
  provider,
  resume,
  saved,
  savingLater,
  busy,
  disabled,
  onPlay,
  onLater,
  onSave,
  returnGroup,
  detail,
  badge,
}: {
  item: MediaItem;
  provider: string;
  resume: boolean;
  saved: boolean;
  savingLater: boolean;
  busy: boolean;
  disabled: boolean;
  onPlay: () => void;
  onLater: () => void;
  onSave: () => void;
  returnGroup: string;
  /** What the line under the name says about the title itself. */
  detail?: string;
  badge?: ReactNode;
}) {
  const href = animeDetailsHref(item, provider);
  const returnKey = `${returnGroup}:${mediaKey(item)}`;
  return (
    <article className="cine-poster anime-title-tile">
      <div className="cine-pic">
        <Link
          to={href}
          data-anime-details
          data-anime-return={returnKey}
          aria-label={`View ${item.title}`}
        >
          <AnimePoster item={item} />
        </Link>
        <MoreMenu label={`More for ${item.title}`} className="cine-card-more">
          <button
            type="button"
            data-close
            disabled={disabled || busy}
            aria-label={`${resume ? "Resume" : "Play"} ${item.title}`}
            onClick={onPlay}
          >
            <Play size={16} aria-hidden="true" />
            {disabled
              ? "Add a source to play"
              : resume
                ? "Resume"
                : "Play next episode"}
          </button>
          <button
            type="button"
            data-close
            aria-label={`${saved ? "Remove" : "Save"} ${item.title} ${saved ? "from" : "to"} Watch later`}
            disabled={savingLater}
            onClick={onLater}
          >
            {saved ? (
              <X size={16} aria-hidden="true" />
            ) : (
              <Bookmark size={16} aria-hidden="true" />
            )}
            {saved ? "Remove from Watch later" : "Watch later"}
          </button>
          <button
            type="button"
            data-close
            aria-label={`Add ${item.title} to playlist`}
            onClick={onSave}
          >
            <ListPlus size={16} aria-hidden="true" /> Add to playlist
          </button>
        </MoreMenu>
      </div>
      <Link
        to={href}
        data-anime-return={`${returnKey}:title`}
        className="cine-card-name"
        title={item.title}
      >
        {item.title}
      </Link>
      <p className="cine-card-detail">
        {busy
          ? "Finding episodes…"
          : [
              detail ?? item.year ?? "Not dated yet",
              resume
                ? "in progress"
                : saved && returnGroup !== "later"
                  ? "saved"
                  : null,
            ]
              .filter(Boolean)
              .join(", ")}
      </p>
      {badge}
    </article>
  );
}

export function AnimeGridSkeleton() {
  return (
    <div className="anime-grid" role="status" aria-label="Loading anime">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="anime-tile-skeleton">
          <span />
          <i />
        </div>
      ))}
    </div>
  );
}
