// extensions/anime-themes/src/source.js
var API = "https://graphql.animethemes.moe/";
var QUERY = `query NovaThemes($ids: [Int!]) {
  findAnimeByExternalSite(site: ANILIST, id: $ids) {
    title { english romaji }
    animethemes {
      id type sequence
      song { title { romaji } }
      animethemeentries { nsfw spoiler videos { nodes { link } } }
    }
  }
}`;
var clip = /^https:\/\/v\.animethemes\.moe\/[A-Za-z0-9_.-]+\.webm$/;
var label = (value) => typeof value === "string" ? value.trim() : "";
function activate({ host }) {
  return {
    async getPanel(panel, context) {
      if (panel !== "themes") throw Error("Unknown AnimeThemes panel.");
      const id = context?.animeId;
      if (id === void 0) return {
        title: "Openings & endings",
        items: [],
        emptyMessage: "Open an AniList anime in Nova and select Openings & endings."
      };
      if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw Error("Invalid AniList anime ID.");
      if (!host.fetch) throw Error("AnimeThemes needs network permission.");
      const response = await host.fetch({
        url: API,
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { ids: [id] } })
      });
      if (response.status !== 200) throw Error("AnimeThemes returned HTTP " + response.status + ".");
      if (typeof response.body !== "string" || response.body.length > 1048576)
        throw Error("AnimeThemes returned an invalid response.");
      let data;
      try {
        data = JSON.parse(response.body);
      } catch {
        throw Error("AnimeThemes returned an invalid response.");
      }
      const anime = data?.data?.findAnimeByExternalSite;
      if (data?.errors?.length || !Array.isArray(anime)) throw Error("AnimeThemes could not load themes.");
      const items = /* @__PURE__ */ new Map();
      for (const entry of anime.slice(0, 5)) {
        for (const theme of Array.isArray(entry?.animethemes) ? entry.animethemes.slice(0, 100) : []) {
          if (!Number.isSafeInteger(theme?.id) || !["OP", "ED"].includes(theme.type)) continue;
          const entries = Array.isArray(theme.animethemeentries) ? theme.animethemeentries.slice(0, 20) : [];
          const urls = entries.filter((row) => row?.nsfw === false && row.spoiler === false).flatMap((row) => Array.isArray(row.videos?.nodes) ? row.videos.nodes.slice(0, 20) : []).map((video) => video?.link);
          const url = urls.find((value) => typeof value === "string" && value.length <= 2048 && clip.test(value));
          if (!url) continue;
          const kind = theme.type === "OP" ? "Opening" : "Ending";
          const badge = kind + (Number.isSafeInteger(theme.sequence) && theme.sequence > 0 ? " " + theme.sequence : "");
          items.set(theme.id, {
            id: "theme-" + theme.id,
            title: (label(theme.song?.title?.romaji) || badge).slice(0, 300),
            badge,
            url,
            description: (label(entry.title?.english) || label(entry.title?.romaji)).slice(0, 300)
          });
        }
      }
      return {
        title: "Openings & endings",
        description: "Clips from AnimeThemes. Entries marked as spoilers or adult are filtered out.",
        items: [...items.values()].slice(0, 100),
        emptyMessage: "AnimeThemes has no eligible opening or ending clips for this title."
      };
    }
  };
}
export {
  activate
};
