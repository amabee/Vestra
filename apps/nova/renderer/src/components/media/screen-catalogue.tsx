import { Link } from "react-router";
import { mediaKey } from "@vestra/types";
import type { ScreenKind } from "../../../../shared/screen";

import { useLibrary, useSettings, useTrending } from "@/lib/queries";
import { ScreenCard } from "./screen-card";
import { TitleSkeletons } from "./screen-workspace";
import { useScreenReturn } from "./use-screen-return";
import "./anime-hub.css";
import "@/styles/cinema.css";
import "./anime-workspace.css";
import "./screen.css";

/**
 * The information catalogues, without a streaming source.
 *
 * Results stay grouped by provider: which one a title came from is information,
 * and merging them would hide that one is down while another is fine.
 */
export function ScreenCatalogue({ kind }: { kind: ScreenKind }) {
  const { workspace, remember } = useScreenReturn();
  const trending = useTrending(kind);
  const { data: files = [] } = useLibrary();
  const { data: settings } = useSettings();
  const owned = new Set(
    files.flatMap((file) =>
      file.matchedRef ? [mediaKey(file.matchedRef)] : [],
    ),
  );
  const movie = kind === "movie";
  const groups = trending.data ?? [];
  return (
    <div
      ref={workspace}
      className="cine-page anime-workspace screen-workspace"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest<HTMLElement>(
          "a[data-screen-return]",
        );
        if (link) remember(link);
      }}
    >
      <header className="cine-heading">
        <h1>{movie ? "Film catalogue" : "TV catalogue"}</h1>
        <Link className="anime-subtle-button" to={movie ? "/films" : "/series"}>
          Browse installed sources
        </Link>
      </header>
      <div className="cine-sections">
        {trending.isPending ? (
          <TitleSkeletons />
        ) : trending.error ? (
          <div className="anime-hub-empty" role="alert">
            <h2>The catalogue could not be loaded</h2>
            <p>{trending.error.message}</p>
            <button type="button" onClick={() => void trending.refetch()}>
              Retry
            </button>
          </div>
        ) : !groups.length ? (
          <div className="anime-hub-empty">
            <h2>No catalogue covers {movie ? "films" : "TV shows"} yet</h2>
            <p>Connect one that does, such as TMDb, in Settings.</p>
            <Link to="/settings?section=connections">Open connections</Link>
          </div>
        ) : (
          groups.map((group) => {
            const items = group.items.filter(
              (item) =>
                !item.isAdult || settings?.privacy.showAdultContent === true,
            );
            return (
              <section
                key={group.providerId}
                className="anime-hub-section"
                aria-labelledby={`catalogue-${group.providerId}`}
              >
                <div className="cine-section-head">
                  <h2 id={`catalogue-${group.providerId}`}>
                    Trending on {group.providerName}
                  </h2>
                </div>
                {items.length ? (
                  <div className="anime-grid">
                    {items.map((item) => (
                      <ScreenCard
                        key={mediaKey(item)}
                        item={item}
                        group={group.providerId}
                        detail={[
                          item.year ?? "Year unknown",
                          owned.has(mediaKey(item)) && "in your files",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className="cine-notice"
                    role={group.error ? "alert" : undefined}
                  >
                    <span>
                      {group.error ?? "This catalogue had no results."}
                    </span>
                    <button
                      type="button"
                      className="cine-link"
                      onClick={() => void trending.refetch()}
                    >
                      Retry
                    </button>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
