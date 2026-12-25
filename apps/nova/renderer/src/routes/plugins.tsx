import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import { Page, PageHeader } from "@/components/layout/page";
import { PluginPanelView } from "@/components/plugins/plugin-panel-view";
export function PluginsRoute() {
  const [params, setParams] = useSearchParams();
  const list = useQuery({
    queryKey: ["plugins"],
    queryFn: bridge.plugins.list,
    refetchInterval: 3000,
    staleTime: 0,
  });
  const plugin =
    list.data?.find((p) => p.id === params.get("plugin")) ?? list.data?.[0];
  const panel =
    plugin?.panels.find((p) => p.id === params.get("panel")) ??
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
  const animeId = panel?.context === "anilist-anime" ? mediaId : undefined;
  const mangaId = panel?.context === "anilist-manga" ? mediaId : undefined;
  return (
    <Page>
      <PageHeader title="Plugins" lead="Tools that make Vestra yours." />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link className="btn btn-ghost btn-sm" to="/extensions">
          Manage plugins
        </Link>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => void list.refetch()}
          disabled={list.isFetching}
        >
          Refresh plugins
        </button>
      </div>
      {list.isPending ? (
        <p role="status" className="mt-8">
          Loading plugins…
        </p>
      ) : list.error ? (
        <div role="alert" className="mt-8">
          <p>Could not load plugins: {list.error.message}</p>
          <button
            className="btn btn-sm mt-3"
            onClick={() => void list.refetch()}
          >
            Retry plugins
          </button>
        </div>
      ) : !plugin || !panel ? (
        <section className="mt-8 rounded-box border rule bg-base-200/40 p-6">
          <h2 className="text-xl">No enabled plugins yet</h2>
          <p className="mt-3 text-base-content/60">
            Install and enable a native plugin from Foundry in Extensions, after
            reviewing its permissions.
          </p>
          <Link className="btn btn-primary btn-sm mt-5" to="/extensions">
            Browse extensions and plugins
          </Link>
        </section>
      ) : (
        <>
          <nav aria-label="Plugin panels" className="mt-8 flex flex-wrap gap-2">
            {list.data?.flatMap((p) =>
              p.panels
                .filter(
                  (view) =>
                    !view.context ||
                    (p.id === plugin.id && view.id === panel.id),
                )
                .map((view) => (
                  <button
                    className={`btn btn-sm ${p.id === plugin.id && view.id === panel.id ? "btn-primary" : "btn-ghost"}`}
                    key={p.id + ":" + view.id}
                    aria-pressed={p.id === plugin.id && view.id === panel.id}
                    onClick={() => setParams({ plugin: p.id, panel: view.id })}
                  >
                    {p.name}
                    {p.panels.length > 1 ? ` / ${view.title}` : ""}
                  </button>
                )),
            )}
          </nav>
          <PluginPanelView
            key={plugin.id + ":" + panel.id + ":" + (mediaId ?? "")}
            animeId={animeId}
            mangaId={mangaId}
            id={plugin.id}
            panelId={panel.id}
            title={panel.title}
          />
        </>
      )}
    </Page>
  );
}
