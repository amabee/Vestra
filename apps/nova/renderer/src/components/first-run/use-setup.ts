import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Settings } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import {
  keys,
  useHistory,
  useProgress,
  useSettings,
  useWatchlist,
} from "@/lib/queries";

type SetupState = Settings["app"]["setup"];

/** Everything installed that can play or show something. */
export function useInstalledIds(enabled = true) {
  return useQuery({
    queryKey: ["extensions", "installed-ids"],
    queryFn: async () => {
      const [installed, managed] = await Promise.all([
        bridge.extensions.installed(),
        bridge.sources.list(),
      ]);
      return [...installed, ...managed].map(({ id }) => id);
    },
    enabled,
    retry: false,
  });
}

/** Remembers how far setup got. Never blocks: at worst it is asked again. */
export function useSaveSetup() {
  const cache = useQueryClient();
  return async (setup: SetupState) => {
    cache.setQueryData<Settings>(
      keys.settings,
      (current) => current && { ...current, app: { ...current.app, setup } },
    );
    await bridge.settings.patch({ app: { setup } }).catch(() => undefined);
  };
}

/**
 * Whether this is someone's first time here.
 *
 * Decided once per launch. Anyone who already has something, such as a list, a
 * folder or a source, is never sent to setup.
 */
export function useFirstRun(): boolean | "checking" {
  const { data: settings } = useSettings();
  const watchlist = useWatchlist();
  const history = useHistory();
  const progress = useProgress();
  const save = useSaveSetup();
  const [settled, setSettled] = useState(false);
  const fresh = settings?.app.setup === "new" && !settled;
  const lists = [watchlist, history, progress];
  const loaded = lists.every((list) => !list.isPending);
  const empty =
    loaded &&
    !lists.some((list) => list.isError) &&
    !settings?.library.folders.length &&
    !watchlist.data?.length &&
    !history.data?.length &&
    !Object.keys(progress.data ?? {}).length;
  const installed = useInstalledIds(fresh && empty);
  // Something that could not be read is not proof that nothing is there.
  const unsure = lists.some((list) => list.isError) || installed.isError;
  const used = loaded && (!empty || !!installed.data?.length);
  const settle = !!settings && (!fresh || unsure || used);
  useEffect(() => {
    if (!settle || settled) return;
    setSettled(true);
    if (fresh && used && !unsure) void save("hidden");
  }, [settle, settled, fresh, used, unsure]);
  if (!fresh || settle) return false;
  return installed.data ? true : "checking";
}
