// extensions/anime-trailers/src/source.js
var API = "https://graphql.anilist.co/";
var QUERY = `query AnimeTrailer($id: Int!) {
  Media(id: $id, type: ANIME) {
    id isAdult title { english romaji } trailer { id site }
  }
}`;
function trailerLink(trailer) {
  if (typeof trailer?.id !== "string" || typeof trailer.site !== "string") return null;
  const site = trailer.site.toLowerCase();
  if (site === "youtube" && /^[A-Za-z0-9_-]{11}$/.test(trailer.id))
    return { url: "https://www.youtube.com/watch?v=" + trailer.id, badge: "YouTube" };
  if (site === "dailymotion" && /^[A-Za-z0-9]{1,32}$/.test(trailer.id))
    return { url: "https://www.dailymotion.com/video/" + trailer.id, badge: "Dailymotion" };
  return null;
}
function activate({ host }) {
  return {
    async getPanel(panel, context) {
      if (panel !== "trailer") throw Error("Unknown Anime Trailers panel.");
      const id = context?.animeId;
      if (id === void 0) return {
        title: "Anime trailer",
        items: [],
        emptyMessage: "Open an AniList anime and choose Anime tools \u2192 Trailer."
      };
      if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw Error("Invalid AniList anime ID.");
      if (!host.fetch) throw Error("Anime Trailers needs network permission.");
      const response = await host.fetch({
        url: API,
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { id } })
      });
      if (response.status === 429) throw Error("AniList is rate limiting requests. Try again shortly.");
      if (response.status !== 200 && response.status !== 404) throw Error("AniList returned HTTP " + response.status + ".");
      if (typeof response.body !== "string" || response.body.length > 262144)
        throw Error("AniList returned an invalid trailer response.");
      let payload;
      try {
        payload = JSON.parse(response.body);
      } catch {
        throw Error("AniList returned an invalid trailer response.");
      }
      const media = payload?.data?.Media;
      if (response.status === 404 && media === null) return {
        title: "Anime trailer",
        items: [],
        emptyMessage: "AniList could not find this anime."
      };
      if (payload?.errors?.length || media?.id !== id || typeof media.isAdult !== "boolean")
        throw Error("AniList could not load the trailer.");
      const name = [media.title?.english, media.title?.romaji].find((value) => typeof value === "string" && value.trim())?.trim() ?? "Anime";
      const link = media.isAdult ? null : trailerLink(media.trailer);
      return {
        title: ("Trailer \xB7 " + name).slice(0, 120),
        items: link ? [{ id: "trailer-" + id, title: name.slice(0, 300), ...link }] : [],
        description: link ? "Open the trailer on " + link.badge + "." : "",
        emptyMessage: "AniList has no supported trailer for this anime."
      };
    }
  };
}
export {
  activate
};
