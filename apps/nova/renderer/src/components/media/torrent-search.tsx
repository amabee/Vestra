import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";

export function TorrentSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pluginId, setPluginId] = useState("");
  const cache = useQueryClient();
  const plugins = useQuery({
    queryKey: ["torrent-search-plugins"],
    queryFn: bridge.torrents.searchPlugins,
    enabled: open,
    retry: false,
  });
  const plugin =
    plugins.data?.find(({ id }) => id === pluginId) ?? plugins.data?.[0];
  const search = useMutation({ mutationFn: bridge.torrents.search });
  const add = useMutation({
    mutationFn: (link: string) => bridge.torrents.add([link]),
    onSuccess: () => void cache.invalidateQueries({ queryKey: ["torrents"] }),
  });

  return (
    <details
      className="my-6 rounded-box border rule p-5"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-medium">Search torrents</summary>
      {open && (
        <>
          {plugins.isPending && (
            <p role="status" className="mt-3">
              Loading search plugins…
            </p>
          )}
          {plugins.isError && (
            <p role="alert" className="mt-3">
              Could not load qBittorrent search plugins.
            </p>
          )}
          {plugins.data && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <Link className="btn btn-link btn-sm" to="/extensions">
                Browse Foundry extensions
              </Link>
              {plugins.data.every(({ id }) => id === "vestra-archive") && (
                <p>Enable plugins in qBittorrent to add more search sources.</p>
              )}
              <button
                type="button"
                className="btn btn-link btn-sm"
                onClick={() => {
                  void bridge.shell.openExternal(
                    "https://github.com/qbittorrent/search-plugins/wiki/Install-search-plugins",
                  );
                }}
              >
                Get search plugins
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={plugins.isFetching}
                onClick={() => void plugins.refetch()}
              >
                Refresh plugins
              </button>
            </div>
          )}
          {plugin && (
            <form
              className="mt-4 flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                search.mutate({ query: query.trim(), plugin: plugin.id });
              }}
            >
              <label className="grid gap-1 text-sm">
                Search plugin
                <select
                  className="select select-sm"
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
              <label className="grid gap-1 text-sm">
                Torrent name
                <input
                  className="input input-sm"
                  type="search"
                  value={query}
                  maxLength={200}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                className="btn btn-sm"
                disabled={search.isPending || query.trim().length < 2}
              >
                Search
              </button>
            </form>
          )}
          {search.isPending && (
            <p role="status" className="mt-3">
              Searching…
            </p>
          )}
          {search.isError && (
            <p role="alert" className="mt-3 text-error">
              {search.error.message}
            </p>
          )}
          {search.data?.length === 0 && (
            <p className="mt-3">No supported torrent results.</p>
          )}
          {add.isError && (
            <p role="alert" className="mt-3 text-error">
              {add.error.message}
            </p>
          )}
          {!!search.data?.length && (
            <ul className="mt-4 divide-y divide-base-content/10">
              {[
                ...new Map(search.data.map((row) => [row.link, row])).values(),
              ].map(({ name, link, seeds }) => (
                <li
                  key={link}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0 break-words">
                    {name}
                    {seeds !== null && ` · ${seeds} seeds`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm shrink-0"
                    disabled={
                      add.isPending || (add.isSuccess && add.variables === link)
                    }
                    onClick={() => add.mutate(link)}
                  >
                    {add.isSuccess && add.variables === link
                      ? "Added"
                      : "Add transfer"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </details>
  );
}
