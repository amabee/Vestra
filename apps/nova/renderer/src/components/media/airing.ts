import { useQuery } from "@tanstack/react-query";

import { bridge } from "@/lib/bridge";
import { useWatchlist } from "@/lib/queries";
import { localDateKey } from "./anime-hub-model";

/** Broadcasts in the next seven days for the titles in the user's lists. */
export function useAiringWeek(enabled = true) {
  const watchlist = useWatchlist();
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const until = new Date(from);
  until.setDate(until.getDate() + 7);
  const saved = (watchlist.data ?? [])
    .map((row) => `${row.ref.source}:${row.ref.sourceId}:${row.status}`)
    .sort()
    .join();
  return useQuery({
    queryKey: ["anime-calendar", "next-seven-days", localDateKey(from), saved],
    queryFn: () =>
      bridge.anime.schedule({
        from: Math.floor(from.getTime() / 1000),
        until: Math.floor(until.getTime() / 1000),
        status: "all",
      }),
    enabled: enabled && watchlist.isSuccess,
    retry: false,
    staleTime: 10 * 60_000,
  });
}

/** "Tonight 10:30 PM", "Tomorrow 9:00 AM", "Friday 11:00 PM". */
export function airingLabel(airingAt: number, now = new Date()) {
  const date = new Date(airingAt * 1000);
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const distance = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  if (distance === 0)
    return `${date.getHours() >= 18 ? "Tonight" : "Today"} ${time}`;
  if (distance === 1) return `Tomorrow ${time}`;
  return `${date.toLocaleDateString(undefined, { weekday: "long" })} ${time}`;
}
