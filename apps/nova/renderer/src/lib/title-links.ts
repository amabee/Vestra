import type { MediaItem } from "@vestra/types";
import { rememberedShowProvider } from "@/lib/show-provider";

export function animeDetailsHref(item: MediaItem, source: string) {
  const provider = rememberedShowProvider(item) ?? source;
  const path = `/media/${encodeURIComponent(item.source)}/anime/${encodeURIComponent(item.sourceId)}`;
  return provider
    ? `${path}?${new URLSearchParams({ source: provider })}`
    : path;
}

export function screenDetailsHref(item: MediaItem) {
  return `/media/${encodeURIComponent(item.source)}/${item.kind}/${encodeURIComponent(item.sourceId)}`;
}

/** A manga from the catalogue, whichever source it is read from later. */
export function mangaDetailsHref(id: number | string, title: string) {
  return `/manga?${new URLSearchParams({ catalogue: String(id), title: title.slice(0, 500) })}`;
}
