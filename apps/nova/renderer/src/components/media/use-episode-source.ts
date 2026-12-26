import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PlaybackSource } from "@vestra/types";
import { useEffect, useState } from "react";
import type { EpisodeMatch } from "../../../../shared/episodes";

export interface SourceQuery<T> {
  queryKey: readonly unknown[];
  queryFn: () => Promise<T | null>;
  gcTime?: number;
}

export type FoundEpisode<T> =
  | {
      status: "found";
      id: string;
      data: T | null;
      queue: PlaybackSource[];
      index: number;
      /** Sources not asked yet, for when this one fails to start. */
      rest: string[];
    }
  | { status: "unclear"; id: string; data: T | null; queue: PlaybackSource[] }
  | { status: "missing" }
  | { status: "failed"; error: Error };

/**
 * Settles on a source without asking.
 *
 * Works down `order` until one has the title. The episode list never waits for
 * this; it only adds what the source knows once it answers.
 */
export function useEpisodeSource<T>({
  title,
  order,
  query,
  queueOf,
}: {
  /** Identifies the title, so nothing carries over to the next one. */
  title: string;
  order: string[];
  query: (id: string) => SourceQuery<T>;
  queueOf: (data: T | null | undefined) => PlaybackSource[];
}) {
  const cache = useQueryClient();
  const scope = `${title}|${order.join("|")}`;
  const [passed, setPassed] = useState<{
    scope: string;
    ids: string[];
    /** The first reason given, kept for when nothing else works either. */
    error: Error | null;
  }>({ scope, ids: [], error: null });
  const past =
    passed.scope === scope ? passed : { scope, ids: [], error: null };
  const current = order.find((id) => !past.ids.includes(id));
  const result = useQuery({
    ...(current
      ? query(current)
      : {
          queryKey: ["no-episode-source"],
          queryFn: () => Promise.resolve(null),
        }),
    enabled: !!current,
    staleTime: 30000,
    retry: false,
  });
  const queue = current ? queueOf(result.data) : [];
  const unusable = !!current && !result.isFetching && !queue.length;
  const reason = result.error;
  useEffect(() => {
    if (!unusable || !current) return;
    setPassed((known) => {
      const same = known.scope === scope;
      return {
        scope,
        ids: [...(same ? known.ids : []), current],
        error: (same ? known.error : null) ?? reason,
      };
    });
  }, [unusable, current, scope, reason]);

  const find = async (
    ids: string[],
    match: (queue: PlaybackSource[]) => EpisodeMatch,
  ): Promise<FoundEpisode<T>> => {
    let unclear: FoundEpisode<T> | undefined;
    let error: Error | undefined;
    let answered = false;
    for (const [position, id] of ids.entries()) {
      let data: T | null;
      try {
        data = await cache.fetchQuery({
          ...query(id),
          staleTime: 30000,
          retry: false,
        });
        answered = true;
      } catch (reason) {
        error ??= reason instanceof Error ? reason : Error(String(reason));
        continue;
      }
      const found = queueOf(data);
      const at = match(found);
      if (at === "missing") continue;
      if (at === "unclear")
        unclear ??= { status: "unclear", id, data, queue: found };
      else
        return {
          status: "found",
          id,
          data,
          queue: found,
          index: at.index,
          rest: ids.slice(position + 1),
        };
    }
    return (
      unclear ??
      (error && !answered ? { status: "failed", error } : { status: "missing" })
    );
  };

  return {
    /** The source in use, or undefined when none has the title. */
    current,
    data: current ? (result.data ?? null) : null,
    queue,
    searching: !!current && !queue.length,
    /** Why the first choice failed, once every source has been asked. */
    error: current ? null : past.error,
    retry: () => {
      for (const id of order)
        void cache.invalidateQueries({
          queryKey: query(id).queryKey,
          exact: true,
        });
      setPassed({ scope, ids: [], error: null });
    },
    find,
  };
}
