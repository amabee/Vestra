import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { PluginPanelView } from "@/components/plugins/plugin-panel-view";
import { bridge } from "@/lib/bridge";

export function PluginsRoute() {
  const [params, setParams] = useSearchParams();
  const list = useQuery({
    queryKey: ["plugins"],
    queryFn: bridge.plugins.list,
    refetchInterval: 3000,
    staleTime: 0,
  });
  // Panels with a context are about one title. They only open for it.
  const withPages = (list.data ?? []).filter((entry) =>
    entry.panels.some((view) => !view.context),
  );
  const onTitles = (list.data ?? []).filter(
    (entry) => !withPages.includes(entry),
  );
  const plugin =
    list.data?.find((entry) => entry.id === params.get("plugin")) ??
    withPages[0];
  const panel =
    plugin?.panels.find((view) => view.id === params.get("panel")) ??
    plugin?.panels.find((view) => !view.context) ??
    plugin?.panels[0];
  const rawId =
    panel?.context === "anilist-manga"
      ? params.get("mangaId")
      : params.get("animeId");
  const mediaId =
    panel?.context &&
    rawId &&
    /^[1-9]\d{0,9}$/.test(rawId) &&
    Number(rawId) <= 2147483647
      ? Number(rawId)
      : undefined;
  const tabs =
    plugin && !withPages.includes(plugin) ? [...withPages, plugin] : withPages;
  const views =
    plugin?.panels.filter((view) => !view.context || view === panel) ?? [];
  return (
    <div className="cine-page cine-controls plugins-page">
      <header className="cine-heading">
        <h1>Plugins</h1>
        <Link className="btn" to="/extensions">
          <SlidersHorizontal aria-hidden="true" />
          Manage plugins
        </Link>
      </header>
      <div className="plugins-body">
        {tabs.length > 1 && (
          <nav aria-label="Plugins" className="ui-tabs">
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-current={entry === plugin ? "page" : undefined}
                onClick={() => setParams({ plugin: entry.id })}
              >
                {entry.name}
              </button>
            ))}
          </nav>
        )}
        {plugin && views.length > 1 && (
          <div
            role="group"
            aria-label={`${plugin.name} pages`}
            className="cine-pills"
          >
            {views.map((view) => (
              <button
                key={view.id}
                type="button"
                className="cine-pill-toggle"
                aria-pressed={view === panel}
                onClick={() => setParams({ plugin: plugin.id, panel: view.id })}
              >
                {view.title}
              </button>
            ))}
          </div>
        )}
        {list.isPending ? (
          <div role="status" className="ui-panel ui-loading">
            <span className="sr-only">Loading plugins…</span>
            <i />
            <i />
            <i />
          </div>
        ) : list.error ? (
          <div role="alert" className="ui-empty">
            <h2>Your plugins did not load</h2>
            <p>{list.error.message}</p>
            <button
              type="button"
              className="btn"
              disabled={list.isFetching}
              onClick={() => void list.refetch()}
            >
              Try again
            </button>
          </div>
        ) : plugin && panel?.context && mediaId === undefined ? (
          <div className="ui-empty">
            <h2>{plugin.name} works on a title's page</h2>
            <p>
              {panel.context === "anilist-manga"
                ? "Open any manga, then choose this under Manga tools."
                : "Open any anime, then choose this under Anime tools."}
            </p>
            <Link
              className="btn"
              to={panel.context === "anilist-manga" ? "/manga" : "/anime"}
            >
              {panel.context === "anilist-manga"
                ? "Browse manga"
                : "Browse anime"}
            </Link>
          </div>
        ) : plugin && panel ? (
          <PluginPanelView
            key={plugin.id + ":" + panel.id + ":" + (mediaId ?? "")}
            animeId={panel.context === "anilist-anime" ? mediaId : undefined}
            mangaId={panel.context === "anilist-manga" ? mediaId : undefined}
            id={plugin.id}
            panelId={panel.id}
            title={panel.title}
          />
        ) : onTitles.length ? (
          <div className="ui-empty">
            <h2>Your plugins work on title pages</h2>
            <p>
              Open an anime or manga and look in its tools menu for{" "}
              {onTitles.map((entry) => entry.name).join(", ")}.
            </p>
            <Link className="btn" to="/anime">
              Browse anime
            </Link>
          </div>
        ) : (
          <div className="ui-empty">
            <h2>No plugins turned on</h2>
            <p>
              Plugins add extras such as anime news, airing times, theme songs
              and reviews. You choose what each one may do before it is
              installed.
            </p>
            <Link className="btn btn-primary" to="/extensions">
              Find plugins
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
