// extensions/anime-recommendations/src/source.js
var API = "https://graphql.anilist.co/";
var QUERY = `query SimilarAnime($id: Int!) {
  Media(id: $id, type: ANIME, isAdult: false) {
    id title { english romaji }
    recommendations(perPage: 25, sort: RATING_DESC) {
      nodes {
        rating
        mediaRecommendation { id type isAdult format seasonYear title { english romaji } }
      }
    }
  }
}`;
function title(media) {
  for (const value of [media?.title?.english, media?.title?.romaji]) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 300);
  }
  return "";
}
function activate({ host }) {
  return {
    async getPanel(panel, context) {
      if (panel !== "similar") throw Error("Unknown recommendations panel.");
      const id = context?.animeId;
      if (id === void 0) return {
        title: "Similar anime",
        items: [],
        emptyMessage: "Open an AniList anime in Nova and select Similar anime."
      };
      if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw Error("Invalid AniList anime ID.");
      if (!host.fetch) throw Error("Anime Recommendations needs network permission.");
      const response = await host.fetch({
        url: API,
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { id } })
      });
      if (response.status === 429) throw Error("AniList is rate limiting recommendations. Try again shortly.");
      if (response.status !== 200) throw Error("AniList returned HTTP " + response.status + ".");
      if (typeof response.body !== "string" || response.body.length > 1048576)
        throw Error("AniList returned an invalid recommendations response.");
      let data;
      try {
        data = JSON.parse(response.body);
      } catch {
        throw Error("AniList returned an invalid recommendations response.");
      }
      if (!data?.data || data.errors?.length) throw Error("AniList could not load recommendations.");
      const anime = data.data.Media;
      if (anime === null) return {
        title: "Similar anime",
        items: [],
        emptyMessage: "No public recommendations are available for this anime."
      };
      const rows = anime?.recommendations?.nodes;
      if (anime?.id !== id || !Array.isArray(rows) || rows.length > 25)
        throw Error("AniList returned an invalid recommendations list.");
      const items = /* @__PURE__ */ new Map();
      for (const row of rows) {
        const media = row?.mediaRecommendation;
        if (media?.type !== "ANIME" || media.isAdult !== false || media.id === id || !Number.isInteger(media.id) || media.id < 1 || media.id > 2147483647 || items.has(media.id)) continue;
        if (!Number.isSafeInteger(row.rating) || row.rating <= 0) continue;
        const name2 = title(media);
        if (!name2) continue;
        const format = typeof media.format === "string" ? media.format.replaceAll("_", " ").slice(0, 40) : "";
        const year = Number.isInteger(media.seasonYear) && media.seasonYear > 0 ? media.seasonYear : "";
        items.set(media.id, {
          id: "anime-" + media.id,
          title: name2,
          url: "https://anilist.co/anime/" + media.id,
          description: [format, year].filter(Boolean).join(" \xB7 "),
          badge: "+" + row.rating + " community score"
        });
      }
      const name = title(anime);
      return {
        title: (name ? "Similar to " + name : "Similar anime").slice(0, 120),
        description: "Recommendations from the AniList community, ordered by recommendation score.",
        items: [...items.values()],
        emptyMessage: "No positively rated anime recommendations are available for this title."
      };
    }
  };
}
export {
  activate
};
