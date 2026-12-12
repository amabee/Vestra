# AniList Timetable

Browse AniList’s public airing schedule in **Plugins → AniList Timetable**. Move between UTC days, return to today, and page through every result. Times are explicitly UTC; they describe broadcast scheduling, not streaming availability. Open an entry to view it on AniList. Adult entries are excluded.

Requires Nova v0.2.14+ (SDK 1.8). Network permission is limited to `graphql.anilist.co`. No login token, account, watchlist, library or progress data is used. This independent public-schedule implementation does not include the reference feature’s personal-list filtering or integration into Nova’s Schedule page.

Refreshing reloads the selected date and page. Failed navigation retains the last successful selection. Disabling/reloading resets to the current UTC date. There is no background polling or persistence.
