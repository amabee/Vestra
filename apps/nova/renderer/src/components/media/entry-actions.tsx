import { useMutation } from "@tanstack/react-query";
import type { MediaItem } from "@vestra/types";
import { useNavigate, useSearchParams } from "react-router";

import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";

/** Plays a title straight from a list, or opens its details to choose. */
export function useEntryPlayback(item: MediaItem) {
  const openPlayer = usePlayer((state) => state.open);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selectedSource =
    item.kind === "anime" ? (params.get("source") ?? undefined) : undefined;

  return useMutation({
    mutationFn: async () => {
      if (item.kind === "anime") {
        void navigate(
          `/media/${item.source}/${item.kind}/${encodeURIComponent(item.sourceId)}${selectedSource ? `?${new URLSearchParams({ source: selectedSource })}` : ""}`,
        );
        return;
      }
      const sources = await bridge.media.resolvePlayback(item, selectedSource);
      const best = sources[0];
      if (!best) throw new Error("No playable source found.");

      // More than one source means episodes. Picking the first for someone is
      // a guess, and usually the wrong one — send them to the list instead.
      if (sources.length > 1) {
        void navigate(
          `/media/${item.source}/${item.kind}/${encodeURIComponent(item.sourceId)}${selectedSource ? `?${new URLSearchParams({ source: selectedSource })}` : ""}`,
        );
        return;
      }

      // Deep links open in the browser; extension streams stay in the player.
      if (best.kind === "external") {
        await bridge.shell.openExternal(best.locator);
        return;
      }

      openPlayer(item, [best]);
    },
  });
}
