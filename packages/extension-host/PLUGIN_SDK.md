# Native plugins (SDK 1.8)

Native plugins use the same reviewed install records, QuickJS isolates, host allowlists, integrity checks and enable/disable lifecycle as sources. They declare `role: "plugin"`, `sdkVersion: "1.8.0"`, no media `kinds`, and a `plugin` contribution with one to eight panels. They cannot simultaneously register as a catalogue, streaming or manga source.

```json
{
  "plugin": {
    "panels": [{ "id": "latest", "title": "Latest news", "actions": [] }],
    "events": []
  }
}
```

Export `activate({host})`, returning `getPanel(panelId)`. A panel is plain JSON with `title`, optional `description`, `items`, optional `actions`, and optional `emptyMessage`. Items have unique `id`, `title`, optional `description`, HTTPS `url`, ISO `publishedAt`, and `badge`. Nova renders these as text; guest HTML, scripts, components and renderer object references are not accepted. The first panel API is a list; arbitrary layouts are not exposed.

Declare actions inside the relevant manifest panel as `{id,label}`. If any exist, also export `runAction(panelId, actionId)`, returning the next panel. Both the requested action and the returned action IDs must be declared. Operations on the same plugin are serialized, capped at 24 queued calls, and invalidated on disable or reload. Panel results are capped at 100 items and 256 KiB. IDs in a panel and action lists must be unique. Errors are shown with retry controls; no exception disables unrelated sources.

Subscribe through `plugin.events` and implement `onEvent({type,at})`. Events are `app:ready`, `library:changed`, and `progress:changed` (playback progress). Events carry no titles, paths or viewing data. Repeated pending events of the same type are coalesced; handler failures are logged without failing host operations.

The `host.fetch`, `host.readLibrary` and `host.readProgress` capabilities exist only with the corresponding approved permissions. Network calls are brokered by Nova to declared hosts. Library and progress reads are checked again by the privileged process, blocked in Secure Mode, capped at 2 MiB, and refused if the active grant changes during a read. `readProgress` currently returns stored playback progress, not manga page positions. Personal data read permissions combined with network permission can transmit that data; the existing permission review describes this risk.

Plugins have no direct filesystem, browser DOM, Node, application credentials or browser cookie access. Persistent plugin-owned storage and privileged application mutations are not part of this first API; add only the capabilities a subsequent port actually needs with explicit consent. Install/enable/manage plugins in Extensions, and open their panels from the Plugins navigation entry.

## Story previews (SDK 1.9)

A panel may return `layout: "news"` for a featured story and responsive image-card grid. Declare `previews: true` on its manifest panel, set `sdkVersion: "1.9.0"` or newer, and export `getPreview(panelId, itemId)`. It returns `{imageUrl?: string}`; an empty object is an honest missing-preview result. Preview calls happen lazily for visible cards after `getPanel` has returned their IDs. Do not fetch every article while building the headline list. Cache public metadata with a bounded lifetime.

Nova binds requests to the current panel’s items, validates the preview object, requires network permission and an exact approved HTTPS host, and downloads image bytes through its DNS-guarded transport. Redirects, credentials, nonstandard ports, SVG and non-raster responses are refused. PNG, JPEG and WebP are accepted up to 2 MiB with an eight-second download budget. The renderer receives a validated image data URL, never a guest-supplied remote image address. A bounded 32-entry / 16 MiB memory cache reduces repeat downloads. Disabling or replacing a plugin invalidates pending results. No publisher HTML is mounted or executed. Image failures retain an accessible text-first fallback card.

List panels remain the default for SDK 1.8 plugins. The preview update requires a new Nova build; v0.2.14 implements SDK 1.8.

## Anime context (SDK 1.10)

A manifest panel can declare `context: "anilist-anime"` (SDK 1.10+) or `context: "anilist-manga"` (SDK 1.12+). Nova passes `{ animeId }` from Anime Tools or `{ mangaId }` from Manga Tools as the second argument to `getPanel`. Both values are positive numeric AniList IDs. When the panel is opened without a selected title, return instructions for opening it from a detail page. Context panels support read-only results without actions or previews.
