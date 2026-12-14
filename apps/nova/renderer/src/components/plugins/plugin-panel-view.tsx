import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bridge } from "@/lib/bridge";
import { NewsPanel } from "./news-panel";

export function PluginPanelView({
  id,
  panelId,
  animeId,
  mangaId,
  title,
}: {
  id: string;
  panelId: string;
  animeId?: number;
  mangaId?: number;
  title: string;
}) {
  const cache = useQueryClient(),
    key = ["plugin-panel", id, panelId, animeId, mangaId];
  const [playing, setPlaying] = useState<string | null>(null);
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
  return (
    <section aria-label={title} className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl">{content.data?.title ?? title}</h2>
          {content.data?.description && (
            <p className="mt-2 max-w-2xl text-sm text-base-content/65">
              {content.data.description}
            </p>
          )}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={refreshPanel}
          disabled={content.isFetching || action.isPending}
        >
          {content.isFetching ? "Refreshing…" : "Refresh panel"}
        </button>
      </div>
      {content.isPending ? (
        <p role="status" className="mt-6">
          Loading panel…
        </p>
      ) : content.error ? (
        <div
          role="alert"
          className="mt-6 rounded-box border border-error/40 p-5"
        >
          <p>Could not load this panel: {content.error.message}</p>
          <button className="btn btn-sm mt-3" onClick={refreshPanel}>
            Retry panel
          </button>
        </div>
      ) : (
        content.data && (
          <>
            {action.error && (
              <p role="alert" className="mt-4 text-error">
                Action failed: {action.error.message}
              </p>
            )}
            {linkError && (
              <p role="alert" className="mt-4 text-error">
                Could not open this link: {linkError}
              </p>
            )}
            {!!content.data.actions.length && (
              <div className="mt-4 flex flex-wrap gap-2">
                {content.data.actions.map((a) => (
                  <button
                    className="btn btn-sm"
                    key={a.id}
                    disabled={action.isPending || content.isFetching}
                    onClick={() => action.mutate(a.id)}
                  >
                    {action.isPending && action.variables === a.id
                      ? "Working…"
                      : a.label}
                  </button>
                ))}
              </div>
            )}
            {!content.data.items.length ? (
              <p className="mt-6 rounded-box border rule p-6">
                {content.data.emptyMessage}
              </p>
            ) : content.data.layout === "news" ? (
              <NewsPanel
                id={id}
                panelId={panelId}
                items={content.data.items}
                onOpen={(url) => {
                  setLinkError(null);
                  void bridge.shell
                    .openExternal(url)
                    .catch((error) =>
                      setLinkError(
                        error instanceof Error
                          ? error.message
                          : "Browser unavailable.",
                      ),
                    );
                }}
              />
            ) : (
              <ul className="mt-6 divide-y divide-base-content/10">
                {content.data.items.map((item) => (
                  <li key={item.id} className="py-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg break-words">{item.title}</h3>
                        {item.description && (
                          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm text-base-content/65 break-words">
                            {item.description}
                          </p>
                        )}
                        <div className="mt-2 flex gap-3 text-xs text-base-content/50">
                          {item.badge && <span>{item.badge}</span>}
                          {item.publishedAt && (
                            <time dateTime={item.publishedAt}>
                              {new Date(item.publishedAt).toLocaleDateString()}
                            </time>
                          )}
                        </div>
                      </div>
                      {id === "vestra-anime-themes" &&
                        item.url &&
                        isThemeClip(item.url) && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-pressed={playing === item.url}
                            onClick={() =>
                              setPlaying(
                                playing === item.url ? null : item.url!,
                              )
                            }
                          >
                            {playing === item.url
                              ? "Close player"
                              : "Play theme"}
                          </button>
                        )}
                      {item.url && (
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setLinkError(null);
                            void bridge.shell
                              .openExternal(item.url!)
                              .catch((error) =>
                                setLinkError(
                                  error instanceof Error
                                    ? error.message
                                    : "Browser unavailable.",
                                ),
                              );
                          }}
                        >
                          Open link
                        </button>
                      )}
                    </div>
                    {id === "vestra-anime-themes" &&
                      item.url &&
                      item.url === playing &&
                      isThemeClip(item.url) && (
                        <video
                          className="mt-3 max-h-96 w-full max-w-2xl rounded-lg bg-black"
                          src={item.url}
                          controls
                          autoPlay
                          playsInline
                          aria-label={item.title}
                        />
                      )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )
      )}
    </section>
  );
}

function isThemeClip(url: string) {
  return /^https:\/\/v\.animethemes\.moe\/[A-Za-z0-9_.-]+\.webm$/.test(url);
}
