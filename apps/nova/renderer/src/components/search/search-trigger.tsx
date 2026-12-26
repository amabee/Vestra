import type { MediaItem } from "@vestra/types";
import { useEffect, useRef } from "react";
import { useQuickSearch, type SearchTab } from "./store";
import "./search-trigger.css";

export const shortcutKey = /Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

const TABS = {
  anime: "anime",
  movie: "screen",
  tv: "screen",
  manga: "manga",
} as const satisfies Record<string, SearchTab>;

/**
 * The shortcut at the end of a page's own search field.
 *
 * While it is on screen, quick search starts with what this page is about.
 */
export function SearchTrigger({
  kind,
  items = [],
  source = "",
  onSearch,
  onOpenTitle,
}: {
  kind: keyof typeof TABS;
  items?: MediaItem[];
  source?: string;
  onSearch?: (query: string) => void;
  onOpenTitle?: (opener: HTMLElement | null) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const setScope = useQuickSearch((state) => state.setScope);
  // Kept current without a render, as pages pass new arrays every time.
  const latest = useRef({ items, source, onSearch, onOpenTitle });
  latest.current = { items, source, onSearch, onOpenTitle };
  const hasSearch = !!onSearch;
  useEffect(() => {
    const scope = {
      tab: TABS[kind],
      get items() {
        return latest.current.items;
      },
      get source() {
        return latest.current.source;
      },
      onSearch: hasSearch
        ? (query: string) => latest.current.onSearch?.(query)
        : undefined,
      onOpenTitle: (opener: HTMLElement | null) =>
        latest.current.onOpenTitle?.(opener),
    };
    setScope(scope);
    return () => {
      if (useQuickSearch.getState().scope === scope) setScope(null);
    };
  }, [kind, hasSearch, setScope]);
  return (
    <button
      ref={button}
      type="button"
      data-anime-return="quick-search"
      className="anime-quick-search"
      aria-haspopup="dialog"
      aria-label="Quick search"
      title={`Quick search (${shortcutKey})`}
      onClick={() => useQuickSearch.getState().open(button.current)}
    >
      <kbd>{shortcutKey}</kbd>
    </button>
  );
}
