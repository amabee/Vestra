import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Play, RefreshCw, X } from "lucide-react";
import type { PluginPanel } from "@vestra/extension-host/plugin";
import { bridge } from "@/lib/bridge";
import { NewsPanel } from "./news-panel";
import "@/styles/controls.css";
import "./plugins.css";

export function PluginPanelView({
  id,
  panelId,
  animeId,
  mangaId,
  title,
  embedded = false,
}: {
  id: string;
  panelId: string;
  animeId?: number;
  mangaId?: number;
  title: string;
  /** Inside a dialog that already shows `title`. */
  embedded?: boolean;
}) {
  const cache = useQueryClient(),
    key = ["plugin-panel", id, panelId, animeId, mangaId];
  const [linkError, setLinkError] = useState<string | null>(null);
  const content = useQuery({
    queryKey: key,
    queryFn: () => bridge.plugins.panel(id, panelId, animeId, mangaId),
    retry: false,
    staleTime: 60000,
  });
  const refreshPanel = async () => {
    const result = await content.refetch();
    if (result.isSuccess && result.data.layout === "news")
      await cache.invalidateQueries({
        queryKey: ["plugin-preview", id, panelId],
      });
  };
  const action = useMutation({
    mutationFn: (actionId: string) =>
      bridge.plugins.action(id, panelId, actionId),
    onSuccess: (value) => cache.setQueryData(key, value),
  });
  const open = (url: string) => {
    setLinkError(null);
    void bridge.shell
      .openExternal(url)
      .catch((error) =>
        setLinkError(
          error instanceof Error ? error.message : "Browser unavailable.",
        ),
      );
  };
  const panel = content.error ? undefined : content.data;
  return (
    <section aria-label={title} className="plugin-panel">
      <header className="plugin-panel-head">
        <div className="ui-copy">
          {(!embedded || (panel && panel.title !== title)) && (
            <h2>{panel?.title ?? title}</h2>
          )}
          {panel?.description && <p className="ui-hint">{panel.description}</p>}
        </div>
        <button
          type="button"
          className="cine-tool"
          aria-label={content.isFetching ? "Refreshing…" : "Refresh panel"}
          title="Refresh"
          onClick={refreshPanel}
          disabled={content.isFetching || action.isPending}
        >
          <RefreshCw
            size={18}
            className={content.isFetching ? "animate-spin" : ""}
            aria-hidden="true"
          />
        </button>
      </header>
      {content.isPending && (
        <div role="status" className="ui-panel ui-loading">
          <span className="sr-only">Loading panel…</span>
          <i />
          <i />
          <i />
        </div>
      )}
      {content.error && (
        <div role="alert" className="ui-empty">
          <h3>This did not load</h3>
          <p>{content.error.message}</p>
          <button
            type="button"
            className="btn"
            disabled={content.isFetching}
            onClick={refreshPanel}
          >
            Try again
          </button>
        </div>
      )}
      {panel && (
        <>
          {!!panel.actions.length && (
            <div className="ui-actions">
              {panel.actions.map((entry) => (
                <button
                  type="button"
                  className="btn"
                  key={entry.id}
                  disabled={action.isPending || content.isFetching}
                  onClick={() => action.mutate(entry.id)}
                >
                  {action.isPending && action.variables === entry.id
                    ? "Working…"
                    : entry.label}
                </button>
              ))}
            </div>
          )}
          {action.error && (
            <p role="alert" className="ui-error">
              That did not work. {action.error.message}
            </p>
          )}
          {linkError && (
            <p role="alert" className="ui-error">
              Could not open this link. {linkError}
            </p>
          )}
          {!panel.items.length ? (
            <p className="plugin-none">{panel.emptyMessage}</p>
          ) : panel.layout === "news" ? (
            <NewsPanel
              id={id}
              panelId={panelId}
              items={panel.items}
              onOpen={open}
            />
          ) : (
            <ul className="ui-panel plugin-list">
              {panel.items.map((item) => (
                <PanelItem
                  key={item.id}
                  item={item}
                  playable={id === "vestra-anime-themes"}
                  onOpen={open}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function PanelItem({
  item,
  playable,
  onOpen,
}: {
  item: PluginPanel["items"][number];
  playable: boolean;
  onOpen: (url: string) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const clip = playable && item.url && isThemeClip(item.url) ? item.url : null;
  return (
    <li>
      <div className="plugin-item">
        <div className="ui-copy">
          <h3>{item.title}</h3>
          {(item.badge || item.publishedAt) && (
            <p className="ui-hint plugin-meta">
              {item.badge && <span>{item.badge}</span>}
              {item.publishedAt && <PublishedDate value={item.publishedAt} />}
            </p>
          )}
        </div>
        {clip && (
          <button
            type="button"
            className="btn"
            aria-pressed={playing}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <X aria-hidden="true" /> : <Play aria-hidden="true" />}
            {playing ? "Close player" : "Play theme"}
          </button>
        )}
        {item.url && (
          <button
            type="button"
            className="cine-tool"
            aria-label={`Open ${item.title} in your browser`}
            title="Open in your browser"
            onClick={() => onOpen(item.url!)}
          >
            <ArrowUpRight size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {item.description && (
        <p className="plugin-text" data-selectable>
          {item.description}
        </p>
      )}
      {clip && playing && (
        <video
          src={clip}
          controls
          autoPlay
          playsInline
          aria-label={item.title}
        />
      )}
    </li>
  );
}

export function PublishedDate({ value }: { value: string }) {
  return (
    <time dateTime={value}>
      {new Date(value).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}
    </time>
  );
}

function isThemeClip(url: string) {
  return /^https:\/\/v\.animethemes\.moe\/[A-Za-z0-9_.-]+\.webm$/.test(url);
}
