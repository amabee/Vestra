import type { MediaItem, PlaybackSource } from "@vestra/types";
import type { DiscoveryCategory } from "@vestra/extension-host";
export interface AnimeDiscoveryPage {
  mode: "source" | "catalogue";
  categories: readonly DiscoveryCategory[];
  category: DiscoveryCategory;
  page: number;
  hasMore: boolean;
  items: MediaItem[];
}
export interface AnimeSourceTitle {
  handle: string;
  title: string;
}
export interface AnimeProviderChoice {
  id: string;
  sessionId: number;
}

export interface AnimePlayerProviders {
  options: { id: string; name: string }[];
  active: string | null;
  pending: string | null;
  error: string | null;
}

export interface AnimeSourceEpisodes {
  episodesComplete?: boolean;
  provider?: string;
  providerTitle?: string;
  item: MediaItem;
  queue: PlaybackSource[];
}
