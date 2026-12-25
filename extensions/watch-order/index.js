// extensions/watch-order/src/source.js
var API = "https://graphql.anilist.co/";
var LIMIT = 25;
var FIELDS = "id type isAdult format title { english romaji } startDate { year month day }";
var QUERY = `query WatchOrder($ids: [Int!]!) {
  Page(page: 1, perPage: 25) {
    media(id_in: $ids, type: ANIME, isAdult: false) {
      ${FIELDS}
      relations { edges { relationType(version: 2) node { ${FIELDS} } } }
    }
  }
}`;
var supplemental = /* @__PURE__ */ new Set(["OVA", "ONA", "SPECIAL", "MUSIC"]);
var sequence = /* @__PURE__ */ new Set(["PREQUEL", "SEQUEL", "PARENT"]);
var extras = /* @__PURE__ */ new Set(["SIDE_STORY", "SPIN_OFF", "SUMMARY", "ALTERNATIVE", "COMPILATION", "CONTAINS"]);
function isAnime(node) {
  return node?.type === "ANIME" && node.isAdult === false && Number.isInteger(node.id) && node.id > 0 && node.id <= 2147483647;
}
function title(node) {
  for (const value of [node.title?.english, node.title?.romaji]) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 300);
  }
  return "AniList anime #" + node.id;
}
function dateKey(node) {
  const { year, month, day } = node.startDate ?? {};
  return Number.isInteger(year) && year > 0 ? year * 1e4 + (month || 13) * 100 + (day || 32) : Infinity;
}
function activate({ host }) {
  async function read(ids) {
    if (!host.fetch) throw Error("Watch Order needs permission to connect to AniList.");
    const response = await host.fetch({
      url: API,
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { ids } })
    });
    if (response.status === 429) throw Error("AniList is rate limiting requests. Try again shortly.");
    if (response.status !== 200) throw Error("AniList returned HTTP " + response.status + ".");
    if (typeof response.body !== "string" || response.body.length > 1048576)
      throw Error("AniList returned an invalid watch order response.");
    let value;
    try {
      value = JSON.parse(response.body);
    } catch {
      throw Error("AniList returned an invalid watch order response.");
    }
    const rows = value?.data?.Page?.media;
    if (value?.errors?.length || !Array.isArray(rows) || rows.length > LIMIT)
      throw Error("AniList could not load related anime.");
    return rows.filter((row) => isAnime(row) && ids.includes(row.id));
  }
  return { async getPanel(panelId, context) {
    if (panelId !== "order") throw Error("Unknown Watch Order panel.");
    if (context?.animeId === void 0) return {
      title: "Watch Order",
      items: [],
      emptyMessage: "Open an AniList anime in Nova and select Watch order."
    };
    const id = context.animeId;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647)
      throw Error("Invalid AniList anime ID.");
    const [root] = await read([id]);
    if (!root) return { title: "Watch Order", items: [], emptyMessage: "No public watch order is available for this anime." };
    const main = /* @__PURE__ */ new Map([[id, root]]);
    const related = /* @__PURE__ */ new Map();
    let frontier = [root];
    let limited = false;
    for (let round = 0; frontier.length; round++) {
      const next = /* @__PURE__ */ new Set();
      for (const row of frontier) {
        const edges = row.relations?.edges;
        for (const edge of Array.isArray(edges) ? edges : []) {
          const node = edge?.node;
          if (!isAnime(node)) continue;
          const continuesSeries = sequence.has(edge.relationType) && (node.format !== "MUSIC" && (!supplemental.has(node.format) || supplemental.has(root.format)));
          if (continuesSeries && !main.has(node.id)) {
            if (main.size >= LIMIT) {
              limited = true;
              continue;
            }
            main.set(node.id, node);
            next.add(node.id);
          } else if (!continuesSeries && (extras.has(edge.relationType) || sequence.has(edge.relationType)) && !related.has(node.id)) {
            related.set(node.id, { node, relation: edge.relationType });
          }
        }
      }
      if (!next.size) break;
      if (round === 3) {
        limited = true;
        break;
      }
      frontier = await read([...next]);
      if (frontier.length !== next.size) limited = true;
    }
    const sort = (a, b) => dateKey(a.node) - dateKey(b.node) || a.node.id - b.node.id;
    const entries = [...main.values()].map((node) => ({ node, relation: node.id === id ? "Selected title" : "Main series" })).sort(sort);
    const extraEntries = [...related.values()].filter(({ node }) => !main.has(node.id)).sort(sort);
    if (entries.length + extraEntries.length > 100) limited = true;
    return {
      title: ("Watch Order \xB7 " + title(root)).slice(0, 120),
      description: "Main series in release order, followed by related anime. Story chronology can differ." + (limited ? " Some links are outside this view. Open AniList for more." : ""),
      items: [...entries, ...extraEntries].slice(0, 100).map(({ node, relation }) => ({
        id: "anime-" + node.id,
        title: title(node),
        url: "https://anilist.co/anime/" + node.id,
        badge: relation.replaceAll("_", " "),
        description: [typeof node.format === "string" ? node.format.replaceAll("_", " ").slice(0, 60) : null, node.startDate?.year].filter(Boolean).join(" \xB7 ")
      }))
    };
  } };
}
export {
  activate
};
