import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { mediaKey, type MediaItem, type PlaybackSource } from "@vestra/types";

import { episodeRows } from "../../../../shared/episodes";
import { episodeLabel, viewEpisode } from "@/components/media/episode-section";
import { bridge, type NowPlaying } from "@/lib/bridge";
import { useSettings } from "@/lib/queries";

/** Twice the width the card shows it at, for sharp screens. */
const PICTURE_WIDTH = 320;

/**
 * What the end of an episode says about the one after it.
 *
 * The number is known from the queue. The name and picture belong to the
 * catalogue, so they are only looked up once the episode is nearly over.
 */
export function useUpNext({
  item,
  queue,
  index,
  nearEnd,
  autoplay,
}: {
  item: MediaItem | null;
  queue: PlaybackSource[];
  index: number;
  nearEnd: boolean;
  autoplay: boolean;
}): NowPlaying["next"] {
  const { data: settings } = useSettings();
  const current = queue[index];
  const upcoming = queue[index + 1];
  const known = item?.kind === "anime" || item?.kind === "tv";
  const wanted = nearEnd && known && !!upcoming;
  // The same entries the title's own page keeps, so this is usually instant.
  const details = useQuery({
    queryKey: ["details", item?.source, item?.kind, item?.sourceId],
    queryFn: () => bridge.media.details(item!),
    enabled: wanted,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const season = upcoming?.season ?? 1;
  const seasons = details.data?.seasons ?? [];
  const summary = seasons.find((entry) => entry.seasonNumber === season);
  const listing = useQuery({
    queryKey: ["screen-season", item ? mediaKey(item) : "", season],
    queryFn: () => bridge.screen.season(item!, season),
    enabled:
      wanted && item.kind === "tv" && !!summary && !summary.episodes.length,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const view = useMemo(() => {
    if (!upcoming) return null;
    const anime = item?.kind === "anime";
    const catalogue = anime
      ? seasons.flatMap((entry) => entry.episodes)
      : (summary?.episodes.length
          ? summary.episodes
          : (listing.data?.episodes ?? [])
        ).map((episode) => ({ ...episode, seasonNumber: season }));
    const row = episodeRows(catalogue, queue, anime).find(
      (candidate) => candidate.entry === upcoming,
    );
    return row
      ? viewEpisode(row, {
          watch: null,
          bookmarked: false,
          spoilers: anime && settings?.privacy.hideAnimeSpoilers,
          hideFileName: settings?.appearance.hideEpisodeFilename,
        })
      : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows details
  }, [details.data, listing.data, queue, upcoming, season, settings, item]);

  const hidden =
    item?.isAdult === true && settings?.privacy.blurAdultContent !== false;
  const image = usePicture(nearEnd && !hidden ? (view?.still ?? null) : null);

  return useMemo(() => {
    if (!nearEnd || !upcoming) return null;
    const label = view
      ? episodeLabel(view)
      : (upcoming.label ?? upcoming.fileName ?? "Next episode");
    const crosses =
      item?.kind === "tv" &&
      upcoming.season != null &&
      upcoming.season !== (current?.season ?? upcoming.season);
    return {
      label: (crosses
        ? `Season ${upcoming.season}, ${label.toLowerCase()}`
        : label
      ).slice(0, 200),
      name: view?.name?.slice(0, 300) ?? null,
      image,
      autoplay,
    };
  }, [nearEnd, upcoming, view, item, current, image, autoplay]);
}

/**
 * A small copy of a picture, as data.
 *
 * The controls window over mpv may not load anything from the internet, so
 * what it shows is handed to it. A host that does not allow copying simply
 * leaves the card without a picture.
 */
function usePicture(url: string | null) {
  const [copy, setCopy] = useState<{ url: string; data: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let active = true;
    const picture = new Image();
    picture.crossOrigin = "anonymous";
    picture.referrerPolicy = "no-referrer";
    picture.onload = () => {
      if (!active || !picture.naturalWidth) return;
      const canvas = document.createElement("canvas");
      canvas.width = PICTURE_WIDTH;
      canvas.height = (PICTURE_WIDTH / 16) * 9;
      const scale = Math.max(
        canvas.width / picture.naturalWidth,
        canvas.height / picture.naturalHeight,
      );
      const width = picture.naturalWidth * scale;
      const height = picture.naturalHeight * scale;
      try {
        canvas
          .getContext("2d")!
          .drawImage(
            picture,
            (canvas.width - width) / 2,
            (canvas.height - height) / 2,
            width,
            height,
          );
        setCopy({ url, data: canvas.toDataURL("image/jpeg", 0.82) });
      } catch {
        // The host does not allow it; the words are enough.
      }
    };
    picture.src = url;
    return () => {
      active = false;
    };
  }, [url]);
  return copy && copy.url === url ? copy.data : null;
}
