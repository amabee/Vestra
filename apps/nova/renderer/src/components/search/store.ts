import type { MediaItem } from "@vestra/types";
import { create } from "zustand";

export type SearchTab = "all" | "anime" | "manga" | "screen";

/** What the page behind the window can add to a search. */
export interface SearchScope {
  tab: SearchTab;
  /** Titles on the page, which match before any catalogue answers. */
  items: MediaItem[];
  /** The anime source the page is showing. */
  source: string;
  /** Shows every result on the page itself. */
  onSearch?: (query: string) => void;
  /** Lets the page note its place, so Back returns to it. */
  onOpenTitle?: (opener: HTMLElement | null) => void;
}

interface SearchState {
  scope: SearchScope | null;
  isOpen: boolean;
  opener: HTMLElement | null;
  setScope: (scope: SearchScope | null) => void;
  open: (fallback?: HTMLElement | null) => void;
  close: () => void;
}

export const useQuickSearch = create<SearchState>((set, get) => ({
  scope: null,
  isOpen: false,
  opener: null,
  setScope: (scope) => set({ scope }),
  open: (fallback = null) => {
    // A dialog that is waiting for an answer comes first.
    if (get().isOpen || document.querySelector("dialog[open]")) return;
    const focused = document.activeElement;
    set({
      isOpen: true,
      opener:
        focused instanceof HTMLElement && focused !== document.body
          ? focused
          : fallback,
    });
  },
  close: () => set({ isOpen: false }),
}));
