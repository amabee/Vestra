import { mediaKey, type MediaItem } from "@vestra/types";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { ScreenCard } from "@/components/media/screen-card";
import { TitleSkeletons } from "@/components/media/screen-workspace";
import { useScreenReturn } from "@/components/media/use-screen-return";
import { useLibrary, useSearch, useSettings } from "@/lib/queries";
import "@/components/media/anime-hub.css";
import "@/styles/cinema.css";
import "@/styles/controls.css";
import "@/components/media/anime-workspace.css";
import "@/components/media/screen.css";
import "./search.css";

const KIND_LABEL: Partial<Record<MediaItem["kind"], string>> = {
  anime: "anime",
  movie: "film",
  tv: "TV show",
};

/**
 * Results from every catalogue at once.
 *
 * They stay grouped by where they came from, so one catalogue being down is
 * visible instead of looking like it had nothing.
 */
export function SearchRoute() {
  const [params] = useSearchParams();
  const query = params.get("q")?.trim() ?? "";
  const { workspace, rememberClick } = useScreenReturn();
  const results = useSearch(query);
  const { data: settings } = useSettings();
  const { data: files = [] } = useLibrary();
  const owned = new Set(
    files.flatMap((file) =>
      file.matchedRef ? [mediaKey(file.matchedRef)] : [],
    ),
  );
  const groups = (results.data?.groups ?? [])
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.isAdult || settings?.privacy.showAdultContent === true,
      ),
    }))
    .filter((group) => group.items.length || group.error);
  const retry = () => void results.refetch();

  return (
    <div
      ref={workspace}
      className="cine-page cine-controls anime-workspace screen-workspace"
      onClickCapture={rememberClick}
    >
      <header className="cine-heading search-heading">
        <h1>{query ? `Results for “${query}”` : "Search"}</h1>
        <SearchField key={query} query={query} />
      </header>
      <div className="cine-sections">
        {!query ? (
          <div className="anime-hub-empty">
            <h2>What are you looking for?</h2>
            <p>One search covers every catalogue you have connected.</p>
          </div>
        ) : results.error ? (
          <div className="anime-hub-empty" role="alert">
            <h2>The search did not finish</h2>
            <p>{results.error.message}</p>
            <button type="button" onClick={retry}>
              Try again
            </button>
          </div>
        ) : results.isPending ? (
          <TitleSkeletons />
        ) : !groups.length ? (
          <div className="anime-hub-empty">
            <h2>Nothing found for “{query}”</h2>
            <p>
              Check the spelling or try the original title. Connecting another
              catalogue also widens the search.
            </p>
            <Link to="/settings?section=connections">Open connections</Link>
          </div>
        ) : (
          groups.map((group) => (
            <section
              key={group.source}
              className="anime-hub-section"
              aria-labelledby={`results-${group.source}`}
            >
              <div className="cine-section-head">
                <h2 id={`results-${group.source}`}>{group.label}</h2>
                {group.items.length > 0 && (
                  <span className="cine-quiet">
                    {group.items.length}{" "}
                    {group.items.length === 1 ? "title" : "titles"}
                  </span>
                )}
              </div>
              {group.error && (
                <div className="cine-notice search-problem" role="alert">
                  <span>
                    {group.label} could not be searched: {group.error}
                  </span>
                  <button type="button" className="cine-link" onClick={retry}>
                    Try again
                  </button>
                </div>
              )}
              {group.items.length > 0 && (
                <div className="anime-grid">
                  {group.items.map((item) => (
                    <div
                      key={mediaKey(item)}
                      className="search-title"
                      data-blurred={
                        (item.isAdult &&
                          settings?.privacy.blurAdultContent !== false) ||
                        undefined
                      }
                    >
                      <ScreenCard
                        item={item}
                        group={group.source}
                        detail={[
                          item.year,
                          KIND_LABEL[item.kind],
                          !settings?.privacy.hideAudienceScores &&
                            item.rating.score !== null &&
                            `${Math.round(item.rating.score)}%`,
                          owned.has(mediaKey(item)) && "in your files",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function SearchField({ query }: { query: string }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(query);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!query) field.current?.focus();
  }, [query]);
  return (
    <form
      role="search"
      className="ui-search"
      onSubmit={(event) => {
        event.preventDefault();
        const next = value.trim();
        if (next && next !== query)
          void navigate(`/search?${new URLSearchParams({ q: next })}`);
      }}
    >
      <Search size={17} aria-hidden="true" />
      <input
        ref={field}
        type="search"
        aria-label="Search every catalogue"
        placeholder="Title in any language"
        value={value}
        maxLength={200}
        onChange={(event) => setValue(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          title="Clear search"
          onClick={() => {
            setValue("");
            field.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
