# AniList Forums

Browse public AniList threads in Nova’s Plugins page: **Recently active**, **New threads**, and **Release discussions**. Each panel has independent paging, with 20 threads per page. Open a thread on AniList to read the conversation or reply. Thread titles may contain spoilers.

Requires Nova **v0.2.14 or newer**, with native plugin SDK 1.8. Install this plugin from Foundry, enable it in Extensions, then open Plugins. It requests only network access to `graphql.anilist.co`. It does not use your AniList token, account, lists, library, playback history, cookies or filesystem. Nothing is posted or changed on AniList.

This is an independent implementation of public forum browsing using AniList’s documented GraphQL API. It does not include authenticated subscriptions, likes, search, or in-app comments. Pages are held only while the plugin is running. Refresh reloads the current page; disabling/reloading resets to page one. Failed requests retain the last successful page. Rate limits and upstream failures are shown with retry controls; there is no background polling.

API reference: [threads](https://docs.anilist.co/reference/object/page), [thread fields](https://docs.anilist.co/reference/object/thread), [sort order](https://docs.anilist.co/reference/enum/threadsort).
