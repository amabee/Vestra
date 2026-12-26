import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Dialog } from "@/components/ui/dialog";
import { bridge } from "@/lib/bridge";

/** Searches through qBittorrent's own search plugins and Vestra's sources. */
export function TorrentSearch({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [pluginId, setPluginId] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const cache = useQueryClient();
  const plugins = useQuery({
    queryKey: ["torrent-search-plugins"],
    queryFn: bridge.torrents.searchPlugins,
    retry: false,
  });
  const plugin =
    plugins.data?.find(({ id }) => id === pluginId) ?? plugins.data?.[0];
  const search = useMutation({ mutationFn: bridge.torrents.search });
  const add = useMutation({
    mutationFn: (link: string) => bridge.torrents.add([link]),
    onSuccess: (_result, link) => {
      setAdded((links) => [...links, link]);
      void cache.invalidateQueries({ queryKey: ["torrents"] });
    },
  });
  const results = [
    ...new Map(search.data?.map((row) => [row.link, row])).values(),
  ];
  return (
    <Dialog
      title="Find torrents"
      wide
      closeLabel="Close search"
      onClose={onClose}
    >
      {plugins.isPending && (
        <p role="status" className="ui-hint">
          Loading search sources…
        </p>
      )}
      {plugins.isError && (
        <p role="alert" className="ui-error">
          Vestra could not load the search sources. Make sure qBittorrent is
          open.{" "}
          <button
            type="button"
            className="ui-link"
            onClick={() => void plugins.refetch()}
          >
            Try again
          </button>
        </p>
      )}
      {plugins.data?.length === 0 && (
        <p className="ui-hint">No search sources are turned on yet.</p>
      )}
      {plugin && (
        <form
          className="ui-form torrent-search"
          onSubmit={(event) => {
            event.preventDefault();
            search.mutate({ query: query.trim(), plugin: plugin.id });
          }}
        >
          <label>
            Torrent name
            <input
              className="input"
              type="search"
              autoFocus
              data-autofocus
              value={query}
              maxLength={200}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            Search in
            <select
              className="select"
              value={plugin.id}
              onChange={(event) => setPluginId(event.target.value)}
            >
              {plugins.data?.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn btn-primary"
            disabled={search.isPending || query.trim().length < 2}
          >
            {search.isPending ? "Searching…" : "Search"}
          </button>
        </form>
      )}
      {search.isError && (
        <p role="alert" className="ui-error">
          {search.error.message}
        </p>
      )}
      {add.isError && (
        <p role="alert" className="ui-error">
          {add.error.message}
        </p>
      )}
      {search.isSuccess && results.length === 0 && (
        <p role="status" className="ui-hint">
          Nothing found. Try another name or search source.
        </p>
      )}
      {results.length > 0 && (
        <ul className="ui-panel torrent-results" aria-label="Search results">
          {results.map(({ name, link, seeds }) => {
            const done = added.includes(link);
            return (
              <li key={link}>
                <div className="ui-copy">
                  <span className="ui-label">{name}</span>
                  {seeds !== null && (
                    <span className="ui-hint">
                      {seeds === 1
                        ? "1 person sharing"
                        : `${seeds} people sharing`}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn"
                  aria-label={`${done ? "Added" : "Add"} ${name}`}
                  disabled={done || (add.isPending && add.variables === link)}
                  onClick={() => add.mutate(link)}
                >
                  {done ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Plus aria-hidden="true" />
                  )}
                  {done ? "Added" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {plugins.data && (
        <details className="ui-more">
          <summary>Get more search sources</summary>
          <p>
            Turn on search plugins inside qBittorrent, or install a torrent
            extension in Vestra.
          </p>
          <div className="ui-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void bridge.shell.openExternal(
                  "https://github.com/qbittorrent/search-plugins/wiki/Install-search-plugins",
                );
              }}
            >
              Get search plugins
            </button>
            <Link className="btn" to="/extensions">
              Browse extensions
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={plugins.isFetching}
              onClick={() => void plugins.refetch()}
            >
              Refresh sources
            </button>
          </div>
        </details>
      )}
    </Dialog>
  );
}
