# Anime News

A native Vestra plugin that reads Anime News Network’s public RSS feed and presents up to 30 headlines in **Plugins → Anime News**. Open links in your browser to read the publisher’s articles. Version 1.1 adds a featured story and image-card previews and requires Nova SDK 1.9 (a newer build than v0.2.14). Version 1.0 remains the text-only option for SDK 1.8.

Only `www.animenewsnetwork.com` is granted network access. The plugin does not read library data, viewing history, account tokens or browser cookies. Feed HTML is converted to text; external XML entities, foreign article links and non-RSS responses are refused. Fetching happens on panel open or refresh, not during installation.

This is an independent native implementation of the anime-news plugin feature. It uses the publisher’s public RSS format and contains no copied upstream plugin code or foreign runtime dependencies. News content belongs to Anime News Network and its authors.

Story images are discovered from public article metadata only when their cards come into view. Metadata is cached for one hour (missing previews for five minutes) in a bounded 48-entry cache; refreshing the feed does not fetch every article. Images stay on the approved publisher host. Nova downloads and validates bounded raster images through its network guard; publisher HTML never runs in the renderer. Stories remain usable with a styled fallback if an image is missing or fails. Reporting, excerpts and artwork remain attributed to the publisher.
