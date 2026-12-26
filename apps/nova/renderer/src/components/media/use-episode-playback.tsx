import type { PlaybackSource } from "@vestra/types";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Dialog } from "@/components/ui/dialog";
import {
  matchEpisode,
  type EpisodeMatch,
  type EpisodeRow,
} from "../../../../shared/episodes";
import { AddSourceDialog } from "./add-source";
import { episodeLabel } from "./episode-section";
import type { FoundEpisode } from "./use-episode-source";

/** What to play. Films have neither season nor number. */
export type Playable = Pick<EpisodeRow, "key" | "season" | "number" | "entry">;

export interface PlayRequest<T> {
  id: string;
  data: T | null;
  queue: PlaybackSource[];
  index: number;
  startAt: number;
  /** Sources to try in turn if this one will not start. */
  rest: string[];
  /** Set when the usual source did not have this one. */
  notice: string | null;
}

/**
 * From pressing Play to the player opening.
 *
 * The person picks an episode, not a source. This finds one that has it, and
 * only stops to ask when there is nothing installed or the numbering is
 * genuinely unclear.
 */
export function useEpisodePlayback<T>({
  title,
  kind,
  current,
  order,
  names,
  onlyOne,
  find,
  reload,
  open,
}: {
  title: string;
  kind: "anime" | "tv" | "movie";
  current: { id: string; data: T | null; queue: PlaybackSource[] } | null;
  order: string[];
  names: (id: string) => string;
  /** The catalogue has a single episode, so any single video is it. */
  onlyOne: boolean;
  find: (
    ids: string[],
    match: (queue: PlaybackSource[]) => EpisodeMatch,
  ) => Promise<FoundEpisode<T>>;
  /** Reads the installed sources again and gives the new order. */
  reload: () => Promise<string[]>;
  open: (request: PlayRequest<T>) => void;
}) {
  type Ask = { row: Playable; startAt: number };
  const [finding, setFinding] = useState<string | null>(null);
  const [adding, setAdding] = useState<Ask | null>(null);
  const [unclear, setUnclear] = useState<
    (Ask & { id: string; data: T | null; queue: PlaybackSource[] }) | null
  >(null);
  const [problem, setProblem] = useState<
    (Ask & { text: string; failed: boolean }) | null
  >(null);
  // Leaving the page, or asking for another episode, drops the old request.
  const request = useRef(0);
  useEffect(() => {
    setFinding(null);
    setAdding(null);
    setUnclear(null);
    setProblem(null);
    return () => {
      request.current++;
    };
  }, [title]);

  const start = async (ask: Ask, ids: string[]) => {
    const mine = ++request.current;
    setProblem(null);
    setFinding(ask.row.key);
    const found = await find(ids, (queue) =>
      kind === "movie"
        ? queue.length
          ? { index: 0 }
          : "missing"
        : matchEpisode(ask.row, queue, kind === "anime", onlyOne),
    );
    if (mine !== request.current) return;
    setFinding(null);
    if (found.status === "found")
      open({
        ...found,
        startAt: ask.startAt,
        notice:
          current && found.id !== current.id
            ? `Playing from ${names(found.id)}. ${names(current.id)} does not have this one.`
            : null,
      });
    else if (found.status === "unclear") setUnclear({ ...ask, ...found });
    else
      setProblem({
        ...ask,
        failed: found.status === "failed",
        text:
          found.status === "failed"
            ? `Your sources could not be reached. ${found.error.message}`
            : kind === "movie"
              ? `${ids.length === 1 ? names(ids[0]!) : "None of your sources"} ${ids.length === 1 ? "does not have" : "have"} this film.`
              : `${ids.length === 1 ? `${names(ids[0]!)} does not have` : "None of your sources have"} ${episodeLabel(ask.row).toLowerCase()}.`,
      });
  };

  const play = (row: Playable, startAt: number) => {
    if (current && row.entry) {
      const index = current.queue.indexOf(row.entry);
      if (index >= 0) {
        request.current++;
        setProblem(null);
        open({
          ...current,
          index,
          startAt,
          rest: order.filter((id) => id !== current.id),
          notice: null,
        });
        return;
      }
    }
    if (!order.length) setAdding({ row, startAt });
    else
      void start({ row, startAt }, [
        ...(current ? [current.id] : []),
        ...order.filter((id) => id !== current?.id),
      ]);
  };

  const notice: ReactNode = problem && (
    <p role="alert" className="cine-notice">
      {problem.text}
      <button
        type="button"
        className="cine-link"
        onClick={() =>
          problem.failed
            ? void start(problem, order)
            : setAdding({ row: problem.row, startAt: problem.startAt })
        }
      >
        {problem.failed ? "Try again" : "Add another source"}
      </button>
      {problem.failed && (
        <Link className="cine-link" to="/extensions">
          Manage sources
        </Link>
      )}
    </p>
  );

  const dialogs: ReactNode = (
    <>
      {adding && (
        <AddSourceDialog
          kind={kind}
          what={
            kind === "movie"
              ? "this film"
              : episodeLabel(adding.row).toLowerCase()
          }
          onClose={() => setAdding(null)}
          onAdded={() => {
            const ask = adding;
            setAdding(null);
            setFinding(ask.row.key);
            const mine = ++request.current;
            void reload()
              .catch(() => [])
              .then((ids) => {
                if (mine !== request.current) return;
                if (ids.length) return start(ask, ids);
                setFinding(null);
                setProblem({
                  ...ask,
                  failed: true,
                  text: "The source was added, but it is not ready yet.",
                });
              });
          }}
        />
      )}
      {unclear && (
        <Dialog
          title={`Which one is ${episodeLabel(unclear.row).toLowerCase()}?`}
          subtitle={`${names(unclear.id)} numbers its episodes differently, so Vestra did not guess.`}
          closeLabel="Close"
          onClose={() => setUnclear(null)}
        >
          <ol className="episode-choices">
            {unclear.queue.map((entry, index) => (
              <li key={entry.locator}>
                <button
                  type="button"
                  onClick={() => {
                    setUnclear(null);
                    open({ ...unclear, index, rest: [], notice: null });
                  }}
                >
                  {entry.label ??
                    entry.fileName ??
                    (entry.episode == null
                      ? `Video ${index + 1}`
                      : `Episode ${entry.episode}`)}
                </button>
              </li>
            ))}
          </ol>
        </Dialog>
      )}
    </>
  );

  return { play, finding, notice, dialogs };
}
