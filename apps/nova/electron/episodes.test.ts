import { describe, expect, it } from "vitest";
import {
  episodeSchema,
  type PlaybackSource,
  type WatchProgress,
} from "@vestra/types";
import { normaliseAnimeDetails } from "../../../packages/api/src/anilist/normalize";
import {
  episodeRows,
  matchEpisode,
  sourceOrder,
  watchLookup,
} from "../shared/episodes";

const info = (episodeNumber: number, seasonNumber = 1) =>
  episodeSchema.parse({ id: `${episodeNumber}`, seasonNumber, episodeNumber });
const stream = (
  episode: number | null,
  season?: number,
  id = `${season}-${episode}`,
): PlaybackSource => ({
  kind: "stream",
  locator: `vestra-stream://${id}`,
  progressId: id,
  mimeType: null,
  label: null,
  priority: 80,
  episode,
  season,
});
const saved = (row: Partial<WatchProgress>): WatchProgress => ({
  ref: { source: "anilist", kind: "anime", sourceId: "1" },
  episodeId: null,
  positionSeconds: 5,
  durationSeconds: 10,
  percent: 0.5,
  completed: false,
  updatedAt: 1,
  ...row,
});

describe("episodes without a source", () => {
  const count = (media: object) =>
    normaliseAnimeDetails({ id: 1, ...media }).seasons[0]?.episodes.length ?? 0;
  it("numbers what has aired and nothing that has not", () => {
    expect(count({ episodes: 12, status: "FINISHED" })).toBe(12);
    expect(
      count({
        episodes: 12,
        status: "RELEASING",
        nextAiringEpisode: { episode: 5 },
      }),
    ).toBe(4);
    expect(count({ status: "RELEASING" })).toBe(0);
    expect(count({ episodes: 12, status: "NOT_YET_RELEASED" })).toBe(0);
  });
  it("lists the catalogue alone, then attaches what a source has", () => {
    const catalogue = [info(1), info(2), info(3)];
    expect(
      episodeRows(catalogue, [], true).map((row) => [row.number, row.index]),
    ).toEqual([
      [1, -1],
      [2, -1],
      [3, -1],
    ]);
    expect(
      episodeRows(catalogue, [stream(4), stream(2)], true).map((row) => [
        row.number,
        row.index,
      ]),
    ).toEqual([
      [1, -1],
      [2, 1],
      [3, -1],
      [4, 0],
    ]);
  });
  it("reads a lone S02 as this title's own season for anime only", () => {
    const queue = [stream(1, 2)];
    expect(episodeRows([info(1)], queue, true)).toHaveLength(1);
    expect(episodeRows([info(1)], queue, false)).toHaveLength(2);
  });
  it("keeps duplicate and unnumbered files playable", () => {
    const rows = episodeRows(
      [info(1)],
      [stream(1, 1, "a"), stream(1, 1, "b"), stream(null, 1, "c")],
      true,
    );
    expect(rows.map((row) => row.index)).toEqual([0, 1, 2]);
  });
  it("does not mix in a source that counts from an earlier season", () => {
    const rows = episodeRows(
      [info(1), info(2)],
      [stream(29), stream(30)],
      true,
    );
    expect(rows.map((row) => [row.number, row.index])).toEqual([
      [1, -1],
      [2, -1],
    ]);
  });
});

describe("matching an episode on another source", () => {
  const row = { season: 1, number: 2 };
  it("finds one exact match", () => {
    expect(matchEpisode(row, [stream(1), stream(2)], true)).toEqual({
      index: 1,
    });
    expect(matchEpisode(row, [stream(2, 3)], true)).toEqual({ index: 0 });
    expect(matchEpisode(row, [stream(2, 3)], false)).toBe("missing");
  });
  it("asks instead of guessing", () => {
    expect(matchEpisode(row, [stream(29), stream(30)], true)).toBe("unclear");
    expect(matchEpisode(row, [stream(null)], true)).toBe("unclear");
    expect(
      matchEpisode(row, [stream(2, 1, "a"), stream(2, 1, "b")], true),
    ).toBe("unclear");
  });
  it("says when it is simply not there", () => {
    expect(matchEpisode(row, [], true)).toBe("missing");
    expect(matchEpisode(row, [stream(1)], true)).toBe("missing");
    expect(matchEpisode({ season: 1, number: 9 }, [stream(1)], true)).toBe(
      "missing",
    );
  });
  it("takes the only video of a one-episode title", () => {
    expect(
      matchEpisode({ season: 1, number: 1 }, [stream(null)], true, true),
    ).toEqual({ index: 0 });
  });
});

describe("progress across sources", () => {
  const [row] = episodeRows([info(2, 3)], [stream(2, 3, "new")], false);
  it("uses the newest record for the same episode", () => {
    const old = saved({
      episodeId: "old",
      episodeNumber: 2,
      seasonNumber: 3,
      completed: true,
      updatedAt: 9,
    });
    const own = saved({ episodeId: "new", episodeNumber: 2, updatedAt: 3 });
    expect(watchLookup([own, old], false)(row!)).toBe(old);
    expect(watchLookup([own], false)(row!)).toBe(own);
  });
  it("does not guess the season of an older record", () => {
    const loose = saved({ episodeId: "old", episodeNumber: 2 });
    expect(watchLookup([loose], false)(row!)).toBeNull();
    expect(watchLookup([loose], true)(row!)).toBe(loose);
  });
});

it("tries sources in order of what is known to work", () => {
  const installed = [{ id: "a" }, { id: "b" }, { id: "c" }];
  expect(sourceOrder(installed, null, [undefined, "gone", "c", "b"])).toEqual([
    "c",
    "b",
    "a",
  ]);
  expect(sourceOrder(installed, "local", [])).toEqual(["local", "a", "b", "c"]);
});
