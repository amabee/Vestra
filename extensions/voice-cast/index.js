// extensions/voice-cast/src/source.js
var API = "https://graphql.anilist.co/";
var QUERY = `query VoiceCast($id: Int!) {
  Media(id: $id, type: ANIME) {
    id title { english romaji }
    characters(perPage: 25, sort: [ROLE, RELEVANCE]) {
      pageInfo { hasNextPage }
      edges {
        role
        node { id name { full } }
        japanese: voiceActors(language: JAPANESE) { name { full } }
        english: voiceActors(language: ENGLISH) { name { full } }
      }
    }
  }
}`;
var roles = /* @__PURE__ */ new Map([["MAIN", "Main"], ["SUPPORTING", "Supporting"], ["BACKGROUND", "Background"]]);
var text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
function actorNames(cast) {
  if (!Array.isArray(cast)) return "";
  return [...new Set(cast.slice(0, 8).map((actor) => text(actor?.name?.full, 100)).filter(Boolean))].join(", ");
}
function activate({ host }) {
  return {
    async getPanel(panel, context) {
      if (panel !== "cast") throw Error("Unknown Voice Cast panel.");
      const id = context?.animeId;
      if (id === void 0) return {
        title: "Voice Cast",
        items: [],
        emptyMessage: "Open an AniList anime and choose Anime tools \u2192 Voice cast."
      };
      if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw Error("Invalid AniList anime ID.");
      if (!host.fetch) throw Error("Voice Cast needs network permission.");
      const response = await host.fetch({
        url: API,
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { id } })
      });
      if (response.status === 429) throw Error("AniList is rate limiting requests. Try again shortly.");
      if (response.status !== 200 && response.status !== 404) throw Error("AniList returned HTTP " + response.status + ".");
      if (typeof response.body !== "string" || response.body.length > 262144)
        throw Error("AniList returned an invalid cast response.");
      let payload;
      try {
        payload = JSON.parse(response.body);
      } catch {
        throw Error("AniList returned an invalid cast response.");
      }
      const media = payload?.data?.Media;
      if (response.status === 404 && media === null) return {
        title: "Voice Cast",
        items: [],
        emptyMessage: "AniList could not find this anime."
      };
      const edges = media?.characters?.edges;
      if (payload?.errors?.length || media?.id !== id || !Array.isArray(edges) || edges.length > 25)
        throw Error("AniList could not load the voice cast.");
      const items = /* @__PURE__ */ new Map();
      for (const edge of edges) {
        const character = edge?.node;
        const name = text(character?.name?.full, 300);
        if (!name || !Number.isSafeInteger(character.id) || character.id < 1 || items.has(character.id)) continue;
        const japanese = actorNames(edge.japanese);
        const english = actorNames(edge.english);
        items.set(character.id, {
          id: "character-" + character.id,
          title: name,
          url: "https://anilist.co/character/" + character.id,
          badge: roles.get(edge.role),
          description: [japanese && "Japanese: " + japanese, english && "English: " + english].filter(Boolean).join("\n") || "No Japanese or English voice credits listed."
        });
      }
      const title = text(media.title?.english, 120) || text(media.title?.romaji, 120);
      return {
        title: (title ? "Voice Cast \xB7 " + title : "Voice Cast").slice(0, 120),
        description: media.characters.pageInfo?.hasNextPage ? "Showing the first 25 characters. Open AniList for the full cast." : "Japanese and English credits listed by AniList.",
        items: [...items.values()],
        emptyMessage: "AniList has no character credits for this title."
      };
    }
  };
}
export {
  activate
};
