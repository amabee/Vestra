// extensions/anilist-timetable/src/source.js
var API = "https://graphql.anilist.co/";
var DAY = 86400;
var QUERY = `query FoundryTimetable($page:Int!,$start:Int!,$end:Int!){
 Page(page:$page,perPage:20){pageInfo{currentPage hasNextPage}
  airingSchedules(airingAt_greater:$start,airingAt_lesser:$end,sort:[TIME]){
   id episode airingAt media{id isAdult format title{english userPreferred romaji}}
  }
 }
}`;
var ACTIONS = {
  "previous-day": { id: "previous-day", label: "Previous day" },
  "next-day": { id: "next-day", label: "Next day" },
  today: { id: "today", label: "Today (UTC)" },
  "previous-page": { id: "previous-page", label: "Previous page" },
  "next-page": { id: "next-page", label: "Next page" }
};
var today = () => Math.floor(Date.now() / (DAY * 1e3)) * DAY;
var integer = (n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
var text = (value) => typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) : "";
function activate({ host }) {
  let state = { day: today(), page: 1, hasNext: false, loaded: false };
  async function load(day, page) {
    if (!host.fetch) throw Error("AniList Timetable needs permission to connect to AniList.");
    if (!integer(day) || !integer(day + DAY) || !integer(page)) throw Error("This timetable date is outside the supported range.");
    const response = await host.fetch({ url: API, method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: QUERY, variables: { page, start: day - 1, end: day + DAY } }) });
    if (response.status === 429) throw Error("AniList is rate limiting schedule requests. Wait a minute before refreshing.");
    if (response.status !== 200) throw Error("AniList Timetable returned HTTP " + response.status + ". Try again later.");
    if (typeof response.body !== "string" || response.body.length > 1048576) throw Error("AniList returned an invalid schedule response.");
    let data;
    try {
      data = JSON.parse(response.body);
    } catch {
      throw Error("AniList returned an invalid schedule response.");
    }
    if (!data || data.errors != null && (!Array.isArray(data.errors) || data.errors.length)) throw Error("AniList could not load the airing schedule.");
    const result = data.data?.Page;
    if (!Array.isArray(result?.airingSchedules) || result.airingSchedules.length > 20 || result.pageInfo?.currentPage !== page || typeof result.pageInfo?.hasNextPage !== "boolean") throw Error("AniList returned an invalid schedule page.");
    const items = [], seen = /* @__PURE__ */ new Set();
    let malformed = 0;
    for (const row of result.airingSchedules) {
      if (!row || !integer(row.id) || !integer(row.media?.id) || !integer(row.airingAt) || row.airingAt < day || row.airingAt >= day + DAY || !integer(row.episode) || typeof row.media.isAdult !== "boolean") {
        malformed++;
        continue;
      }
      if (row.media.isAdult || seen.has(row.id)) continue;
      const title = text(row.media.title?.english) || text(row.media.title?.userPreferred) || text(row.media.title?.romaji);
      if (!title) {
        malformed++;
        continue;
      }
      seen.add(row.id);
      const iso = new Date(row.airingAt * 1e3).toISOString();
      items.push({ id: "airing-" + row.id, title, url: "https://anilist.co/anime/" + row.media.id, publishedAt: iso, badge: iso.slice(11, 16) + " UTC", description: "Episode " + row.episode + (text(row.media.format) ? " \xB7 " + text(row.media.format).replace(/_/g, " ") : "") });
    }
    if (malformed && malformed === result.airingSchedules.length) throw Error("AniList returned no usable airing records.");
    const ordered = items.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt)).map(({ publishedAt, ...item }) => item);
    state = { day, page, hasNext: result.pageInfo.hasNextPage, loaded: true };
    return {
      title: "AniList Timetable \u2014 " + new Date(day * 1e3).toISOString().slice(0, 10),
      description: "Public airing schedule \xB7 All times UTC \xB7 Page " + page + ". Air times may change; this is not streaming availability or your personal watchlist.",
      items: ordered,
      actions: [ACTIONS["previous-day"], ACTIONS["next-day"], ...day !== today() ? [ACTIONS.today] : [], ...page > 1 ? [ACTIONS["previous-page"]] : [], ...state.hasNext ? [ACTIONS["next-page"]] : []],
      emptyMessage: "No non-adult airings on this page. Try another day or the next page if available."
    };
  }
  return {
    getPanel(panelId) {
      if (panelId !== "schedule") throw Error("Unknown timetable panel.");
      return load(state.day, state.page);
    },
    runAction(panelId, actionId) {
      if (panelId !== "schedule" || !state.loaded) throw Error("Open the timetable before navigating.");
      if (actionId === "previous-day") return load(state.day - DAY, 1);
      if (actionId === "next-day") return load(state.day + DAY, 1);
      if (actionId === "today") return load(today(), 1);
      if (actionId === "previous-page" && state.page > 1) return load(state.day, state.page - 1);
      if (actionId === "next-page" && state.hasNext) return load(state.day, state.page + 1);
      throw Error("That timetable action is not available.");
    }
  };
}
export {
  activate
};
