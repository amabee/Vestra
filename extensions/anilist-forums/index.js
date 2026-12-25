// extensions/anilist-forums/src/source.js
var ENDPOINT = "https://graphql.anilist.co/";
var PER_PAGE = 20;
var MODES = {
  active: { title: "Recently active", sort: "REPLIED_AT_DESC" },
  recent: { title: "New threads", sort: "ID_DESC" },
  releases: { title: "Release discussions", sort: "REPLIED_AT_DESC", categoryId: 5 }
};
var ACTIONS = {
  previous: { id: "previous", label: "Previous page" },
  next: { id: "next", label: "Next page" },
  first: { id: "first", label: "Back to first page" }
};
var QUERY = `query FoundryForums($page: Int!, $perPage: Int!, $sort: [ThreadSort]) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage hasNextPage }
    threads(sort: $sort) {
      id title replyCount viewCount createdAt repliedAt isLocked isSticky
      user { name }
      categories { name }
    }
  }
}`;
function text(value, limit) {
  if (typeof value !== "string") return "";
  return value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "").replace(/<[^>]*>/g, " ").replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[key.toLowerCase()]).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}
var positiveInt = (value) => Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
var count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
function date(value) {
  if (!positiveInt(value)) return void 0;
  return new Date(value * 1e3).toISOString();
}
function activate({ host }) {
  const pages = /* @__PURE__ */ new Map();
  async function load(panelId, page) {
    if (!Object.hasOwn(MODES, panelId)) throw Error("Unknown AniList Forums panel.");
    if (!host.fetch) throw Error("AniList Forums needs permission to connect to AniList.");
    const mode = MODES[panelId];
    const response = await host.fetch({
      url: ENDPOINT,
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      // Omit an unused category argument: AniList returns HTTP 500 for categoryId: null.
      body: JSON.stringify({ query: mode.categoryId ? QUERY.replace("threads(sort: $sort)", "threads(sort: $sort, categoryId: 5)") : QUERY, variables: {
        page,
        perPage: PER_PAGE,
        sort: [mode.sort]
      } })
    });
    if (response.status === 429) throw Error("AniList is rate limiting forum requests. Wait a minute before refreshing.");
    if (response.status !== 200) throw Error("AniList Forums returned HTTP " + response.status + ". Try again later.");
    if (typeof response.body !== "string" || response.body.length > 1048576)
      throw Error("AniList returned an invalid forum response.");
    let payload;
    try {
      payload = JSON.parse(response.body);
    } catch {
      throw Error("AniList returned an invalid forum response.");
    }
    if (!payload || typeof payload !== "object" || payload.errors != null && (!Array.isArray(payload.errors) || payload.errors.length))
      throw Error("AniList could not load forum threads. Try again later.");
    const result = payload.data?.Page;
    if (!Array.isArray(result?.threads) || result.threads.length > PER_PAGE || result.pageInfo?.currentPage !== page || typeof result.pageInfo?.hasNextPage !== "boolean")
      throw Error("AniList returned an invalid forum page.");
    const items = [], seen = /* @__PURE__ */ new Set();
    for (const thread of result.threads) {
      if (!thread || !positiveInt(thread.id) || seen.has(thread.id)) continue;
      const title = text(thread.title, 300);
      if (!title) continue;
      seen.add(thread.id);
      const author = text(thread.user?.name, 80);
      const categories = Array.isArray(thread.categories) ? thread.categories.slice(0, 4).map((c) => text(c?.name, 60)).filter(Boolean).join(", ") : "";
      const publishedAt = date(panelId === "recent" ? thread.createdAt : thread.repliedAt) ?? date(thread.createdAt);
      items.push({
        id: "thread-" + thread.id,
        title,
        url: "https://anilist.co/forum/thread/" + thread.id,
        description: [
          author ? "By " + author : "",
          count(thread.replyCount) + " replies",
          count(thread.viewCount) + " views",
          categories
        ].filter(Boolean).join(" \xB7 "),
        ...publishedAt ? { publishedAt } : {},
        badge: thread.isLocked === true ? "Locked" : thread.isSticky === true ? "Pinned" : "AniList"
      });
    }
    if (result.threads.length && !items.length) throw Error("AniList returned no usable forum threads.");
    pages.set(panelId, { page, hasNext: result.pageInfo.hasNextPage });
    return {
      title: "AniList Forums \u2014 " + mode.title,
      description: "Page " + page + ". Public threads; may contain spoilers. Open a thread on AniList to read or reply. No account access is used.",
      items,
      actions: [
        ...page > 1 ? [ACTIONS.previous, ACTIONS.first] : [],
        ...result.pageInfo.hasNextPage && page < 2147483647 ? [ACTIONS.next] : []
      ],
      emptyMessage: "No forum threads on this page. Try another panel or refresh later."
    };
  }
  return {
    getPanel(panelId) {
      return load(panelId, pages.get(panelId)?.page ?? 1);
    },
    runAction(panelId, actionId) {
      if (!Object.hasOwn(MODES, panelId)) throw Error("Unknown AniList Forums panel.");
      const state = pages.get(panelId);
      if (!state) throw Error("Open the forum panel before changing pages.");
      if (actionId === "next" && state.hasNext && state.page < 2147483647) return load(panelId, state.page + 1);
      if (actionId === "previous" && state.page > 1) return load(panelId, state.page - 1);
      if (actionId === "first" && state.page > 1) return load(panelId, 1);
      throw Error("That forum page action is not available.");
    }
  };
}
export {
  activate
};
