import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { isSameMedia, mediaKey, type MediaItem } from "@vestra/types";

import { MoreMenu } from "@/components/ui/more-menu";
import { bridge } from "@/lib/bridge";
import { keys, useWatchlist } from "@/lib/queries";
import { screenDetailsHref } from "@/lib/title-links";
import { useEntryPlayback } from "./entry-actions";
import { ScreenPoster } from "./screen-poster";

/** A film or TV show in a grid or a shelf. */
export function ScreenCard({
  item,
  group,
  detail = item.year ?? "Year unknown",
}: {
  item: MediaItem;
  /** Which row it sits in, so Back returns to this copy of the title. */
  group: string;
  detail?: ReactNode;
}) {
  const to = screenDetailsHref(item);
  const returnKey = `${group}:${mediaKey(item)}`;
  return (
    <article className="cine-poster screen-card">
      <div className="cine-pic">
        <Link
          to={to}
          data-screen-return={returnKey}
          aria-label={`Details for ${item.title}`}
        >
          <ScreenPoster item={item} />
        </Link>
        <MoreMenu label={`More for ${item.title}`} className="cine-card-more">
          <TitleActions item={item} />
        </MoreMenu>
      </div>
      <Link
        className="cine-card-name"
        to={to}
        title={item.title}
        data-screen-return={returnKey}
      >
        {item.title}
      </Link>
      <p className="cine-card-detail">{detail}</p>
    </article>
  );
}

/** Mounted only while the menu is open, so a full grid stays light. */
function TitleActions({ item }: { item: MediaItem }) {
  const cache = useQueryClient();
  const watchlist = useWatchlist();
  const saved = watchlist.data?.some((row) => isSameMedia(row.ref, item));
  const play = useEntryPlayback(item);
  const save = useMutation({
    mutationFn: async () => {
      if (saved) await bridge.watchlist.remove(item);
      else await bridge.watchlist.add(item, "planned");
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  const clear = useMutation({
    mutationFn: () => bridge.progress.clear(item),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.progress }),
  });
  return (
    <>
      <button
        type="button"
        disabled={play.isPending}
        onClick={(event) => {
          const panel =
            event.currentTarget.closest<HTMLElement>("[popover]") ?? null;
          play.mutate(undefined, { onSuccess: () => panel?.hidePopover() });
        }}
      >
        {play.isPending ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : (
          <Play size={16} aria-hidden="true" />
        )}
        {play.isPending ? "Finding a source…" : "Play"}
      </button>
      {play.error && (
        <p className="screen-menu-error" role="alert">
          {play.error.message}
        </p>
      )}
      <button
        type="button"
        data-close
        disabled={watchlist.isPending || save.isPending}
        onClick={() => save.mutate()}
      >
        {saved ? (
          <Trash2 size={16} aria-hidden="true" />
        ) : (
          <Bookmark size={16} aria-hidden="true" />
        )}
        {saved ? "Remove from your list" : "Save to Watch later"}
      </button>
      <button type="button" data-close onClick={() => clear.mutate()}>
        <RotateCcw size={16} aria-hidden="true" />
        Clear watch progress
      </button>
      <button
        type="button"
        data-close
        onClick={() => void bridge.shell.copyText(item.title)}
      >
        <Copy size={16} aria-hidden="true" />
        Copy title
      </button>
      {item.sourceUrl && (
        <button
          type="button"
          data-close
          onClick={() => void bridge.shell.openExternal(item.sourceUrl!)}
        >
          <ExternalLink size={16} aria-hidden="true" />
          Open its web page
        </button>
      )}
    </>
  );
}
