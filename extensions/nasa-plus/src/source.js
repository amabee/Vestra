import catalogue from "./catalogue.json";

const origin = "https://plus.nasa.gov";
const server = "NASA+";
const movies = catalogue.films.map(({ slug, title, image, stream }) => ({
  id: slug,
  title,
  image,
  kind: "movie",
  episodes: [{ slug, title: "Watch film", stream }],
}));
const series = catalogue.series.map((show) => ({ ...show, kind: "tv" }));
const titles = [...movies, ...series];
const byId = new Map(titles.map((title) => [title.id, title]));
const playback = new Map(
  titles.flatMap(({ episodes }) =>
    episodes.map(({ slug, stream }) => [slug, stream]),
  ),
);

function videoPage(slug) {
  return origin + "/video/" + slug + "/";
}

function card({ id, title, image, kind }) {
  return {
    id,
    title,
    kind,
    cover: image,
    url: kind === "movie" ? videoPage(id) : origin + "/series/" + id + "/",
  };
}

function forKind(kind) {
  return titles.filter((value) => !kind || value.kind === kind);
}

export function activate() {
  return {
    search(query, { kind, limit = 20 } = {}) {
      const term = query.trim().toLowerCase();
      if (!term) return [];
      return forKind(kind)
        .filter(
          ({ kind, title, episodes }) =>
            title.toLowerCase().includes(term) ||
            (kind === "tv" &&
              episodes.some((episode) =>
                episode.title.toLowerCase().includes(term),
              )),
        )
        .slice(0, limit)
        .map(card);
    },
    browse(category, { kind, page = 1, limit = 24 } = {}) {
      if (category !== "popular")
        throw Error("NASA+ offers a featured catalogue.");
      const rows = forKind(kind);
      const start = (page - 1) * limit;
      return {
        items: rows.slice(start, start + limit).map(card),
        hasMore: start + limit < rows.length,
      };
    },
    getEpisodes(id) {
      const title = byId.get(id);
      if (!title) return [];
      // NASA labels the Elements of Webb introduction as episode zero.
      const first = id === "elements-of-webb" ? 0 : 1;
      return title.episodes.map(({ slug, title: label }, index) => ({
        id: slug,
        animeId: id,
        title: label,
        number: index + first,
        ...(title.kind === "tv" ? { season: 1 } : {}),
        url: videoPage(slug),
      }));
    },
    getStreams(slug, { excludeServers = [] } = {}) {
      const stream = playback.get(slug);
      if (!stream || excludeServers.includes(server)) return [];
      return [
        {
          server,
          videoSources: [
            {
              url: "https://nasaplus.akamaized.net/output/" + stream + ".m3u8",
              type: "hls",
              quality: "Auto",
            },
          ],
        },
      ];
    },
  };
}
