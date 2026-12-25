const BLENDER_VIDEO = "https://video.blender.org";
const ARCHIVE_ITEM = "https://archive.org/details/Caminandes1LlamaDrama";

function blenderVideo(id) {
  return {
    url: BLENDER_VIDEO + "/videos/watch/" + id,
    image: BLENDER_VIDEO + "/lazy-static/thumbnails/" + id + ".jpg",
    stream: BLENDER_VIDEO + "/object-storage/web_videos/" + id + "-720.mp4",
    quality: "720p",
    server: "Blender",
  };
}

function film(id, title, year, overview, video) {
  return {
    id,
    title,
    kind: "movie",
    year,
    overview: overview + " © Blender Foundation.",
    cover: video.image,
    backdrop: video.image,
    url: video.url,
    episodes: [{ title: "Watch film", ...video }],
  };
}

const granDillama = blenderVideo("fb70d459-48d2-4db5-adba-813c84f9200a");
const catalogue = [
  film(
    "big-buck-bunny",
    "Big Buck Bunny",
    2008,
    "A gentle rabbit stands up to three woodland bullies.",
    blenderVideo("bf1f3fb5-b119-4f9f-9930-8e20e892b898"),
  ),
  film(
    "sintel",
    "Sintel",
    2010,
    "A traveller sets out to find the young dragon she once rescued.",
    blenderVideo("0eb052d0-fd51-43e6-aa33-ecdbf77a5d40"),
  ),
  film(
    "tears-of-steel",
    "Tears of Steel",
    2012,
    "In a future Amsterdam, a group of fighters and scientists confronts an army of robots.",
    blenderVideo("8533ea43-4271-4a57-9694-e9d0b35e1aa1"),
  ),
  {
    id: "caminandes",
    title: "Caminandes",
    kind: "tv",
    year: 2013,
    overview:
      "Three animated adventures follow Koro the llama through Patagonia. By Pablo Vazquez and collaborators.",
    cover: granDillama.image,
    backdrop: granDillama.image,
    url: "https://caminandes.com/",
    episodes: [
      {
        title: "Llama Drama",
        url: ARCHIVE_ITEM,
        stream:
          "https://archive.org/download/Caminandes1LlamaDrama/01_llama_drama_1080p.mp4",
        quality: "1080p",
        server: "Internet Archive",
      },
      { title: "Gran Dillama", ...granDillama },
      {
        title: "Llamigos",
        ...blenderVideo("23f3ef79-15dc-44c5-aa45-cf92e78a4509"),
      },
    ],
  },
];

function titles(kind) {
  return catalogue.filter((entry) => !kind || entry.kind === kind);
}

function publicTitle({ episodes, ...title }) {
  return title;
}

function episodeId(id, index) {
  return id + "|" + (index + 1);
}

const streams = new Map(
  catalogue.flatMap(({ id, episodes }) =>
    episodes.map((episode, index) => [episodeId(id, index), episode]),
  ),
);

export function activate() {
  return {
    search(query, { kind, limit = 20 } = {}) {
      const term = query.trim().toLowerCase();
      if (!term) return [];
      return titles(kind)
        .filter(
          ({ title, kind: entryKind, episodes }) =>
            title.toLowerCase().includes(term) ||
            (entryKind === "tv" &&
              episodes.some((episode) =>
                episode.title.toLowerCase().includes(term),
              )),
        )
        .slice(0, limit)
        .map(publicTitle);
    },
    browse(category, { kind, page = 1, limit = 24 } = {}) {
      if (category !== "popular" && category !== "latest")
        throw Error("Blender Open Movies offers Popular and Latest.");
      const results = titles(kind);
      if (category === "latest") results.sort((a, b) => b.year - a.year);
      const start = (page - 1) * limit;
      return {
        items: results.slice(start, start + limit).map(publicTitle),
        hasMore: start + limit < results.length,
      };
    },
    getEpisodes(id) {
      const entry = catalogue.find((item) => item.id === id);
      if (!entry) return [];
      return entry.episodes.map(({ title, url }, index) => ({
        id: episodeId(id, index),
        animeId: id,
        number: index + 1,
        ...(entry.kind === "tv" ? { season: 1 } : {}),
        title,
        url,
      }));
    },
    getStreams(id, { excludeServers = [] } = {}) {
      const episode = streams.get(id);
      if (!episode || excludeServers.includes(episode.server)) return [];
      return [
        {
          server: episode.server,
          videoSources: [
            { url: episode.stream, type: "mp4", quality: episode.quality },
          ],
        },
      ];
    },
  };
}
