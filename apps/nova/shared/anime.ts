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
  /** Sources already known not to have what is playing. */
  unavailable?: string[];
  /** Said once, after Vestra picked a different source by itself. */
  notice?: string | null;
  /** If this source will not start, Vestra tries the next without asking. */
  movesOn?: boolean;
}

export interface AnimeSourceEpisodes {
  episodesComplete?: boolean;
  provider?: string;
  providerTitle?: string;
  item: MediaItem;
  queue: PlaybackSource[];
}
