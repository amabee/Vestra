import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import { keys, useLibrary, useSettings } from "@/lib/queries";
import {
  preferredAnimeSource,
  rememberAnimeSource,
} from "./anime-source-preference";
import { useAnimeActions } from "./anime-actions";
import { PlaylistPicker } from "./playlist-picker";
import type { MediaItem, WatchlistStatus } from "@vestra/types";
import "./anime-hub.css";

/** Where anime plays from, going by the setting and then the last one used. */
export function useAnimeSource() {
  const sources = useQuery({
    queryKey: ["anime-sources"],
    queryFn: bridge.anime.sources,
    refetchInterval: 5000,
  });
  const files = useLibrary();
  const { data: settings } = useSettings();
  const preferred = settings?.playback.defaultEpisodeSource;
  const hasLocal = !!files.data?.length;
  const provider =
    preferred &&
    (sources.data?.some((s) => s.id === preferred) ||
      (preferred === "local" && hasLocal))
      ? preferred
      : preferredAnimeSource(sources.data, hasLocal);
  return { sources, hasLocal, provider };
}

/** The same, with the page's address deciding first. */
export function useAnimeHub() {
  const [params, setParams] = useSearchParams();
  const latestParams = useRef(params);
  useEffect(() => {
    latestParams.current = params;
  }, [params]);
  const { sources, hasLocal, provider: usual } = useAnimeSource();
  const provider = params.get("source") ?? usual;
  const patch = (values: Record<string, string>) => {
    // Router functional setters do not queue like React state setters.
    const next = new URLSearchParams(latestParams.current);
    for (const [key, value] of Object.entries(values))
      value ? next.set(key, value) : next.delete(key);
    // Adding it afterwards would rewrite the address the user may already have
    // left, and Back could no longer find its place.
    if (provider && !("source" in values) && !next.has("source"))
      next.set("source", provider);
    latestParams.current = next;
    setParams(next);
  };
  useEffect(() => {
    if (!params.get("source") && provider)
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set("source", provider);
          return next;
        },
        { replace: true },
      );
    if (provider) rememberAnimeSource(provider);
  }, [provider, params, setParams]);
  return {
    params,
    patch,
    provider,
    sources,
    hasLocal,
    available:
      provider === "local"
        ? hasLocal
        : !!sources.data?.some((row) => row.id === provider),
  };
}
export function useAnimeHubActions(provider: string) {
  const cache = useQueryClient();
  const actions = useAnimeActions();
  const [saving, setSaving] = useState<MediaItem | null>(null);
  useEffect(() => {
    actions.cancel();
  }, [provider, actions.cancel]);
  const status = useMutation({
    mutationFn: ({
      item,
      status,
    }: {
      item: MediaItem;
      status: WatchlistStatus;
    }) => bridge.watchlist.add(item, status),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  return {
    actions,
    status,
    setSaving,
    playlist: saving ? (
      <PlaylistPicker
        item={saving}
        provider={provider}
        onClose={() => setSaving(null)}
      />
    ) : null,
  };
}
