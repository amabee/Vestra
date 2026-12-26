import { describe, expect, it } from "vitest";
import { mediaDetailsSchema } from "@vestra/types";
import { normaliseAnimeDetails } from "../../../packages/api/src/anilist/normalize";

describe("AniList anime artwork and recommendations", () => {
  it("uses explicitly numbered stills and keeps recommendations separate from relations", () => {
    const details = mediaDetailsSchema.parse(
      normaliseAnimeDetails({
        id: 1,
        episodes: 12,
        duration: 24,
        characters: {
          edges: [
            {
              node: { id: 6, name: { full: "Frieren" } },
              voiceActors: [
                { name: { full: " Atsumi Tanezaki " } },
                { name: { full: "Atsumi Tanezaki" } },
              ],
            },
          ],
        },
        streamingEpisodes: [
          {
            title: "Episode 2 – Second episode",
            thumbnail: "https://example.test/two.jpg",
          },
          { title: "Episode 1", thumbnail: "https://example.test/one.jpg" },
          {
            title: "Episode 1",
            thumbnail: "https://example.test/duplicate.jpg",
          },
          { title: "Episode 3", thumbnail: "http://example.test/insecure.jpg" },
          { title: "Preview", thumbnail: "https://example.test/preview.jpg" },
        ],
        relations: { edges: [{ node: { id: 2, type: "ANIME" } }] },
        recommendations: {
          nodes: [
            { rating: 5, mediaRecommendation: { id: 3, type: "ANIME" } },
            { rating: 4, mediaRecommendation: { id: 3, type: "ANIME" } },
            { rating: 3, mediaRecommendation: { id: 1, type: "ANIME" } },
            { rating: 2, mediaRecommendation: { id: 4, type: "MANGA" } },
            { rating: 0, mediaRecommendation: { id: 5, type: "ANIME" } },
          ],
        },
      }),
    );

    expect(details.cast[0]?.japaneseVoiceActors).toEqual(["Atsumi Tanezaki"]);
    expect(details.seasons[0]?.episodeCount).toBe(12);
    expect(details.seasons[0]?.episodes).toHaveLength(12);
    expect(details.seasons[0]?.episodes.slice(0, 3)).toMatchObject([
      { episodeNumber: 1, still: "https://example.test/one.jpg" },
      {
        episodeNumber: 2,
        title: "Second episode",
        still: "https://example.test/two.jpg",
      },
      { episodeNumber: 3, title: null, still: null },
    ]);
    expect(details.related.map(({ sourceId }) => sourceId)).toEqual(["2"]);
    expect(details.recommendations?.map(({ sourceId }) => sourceId)).toEqual([
      "3",
    ]);
  });
});
