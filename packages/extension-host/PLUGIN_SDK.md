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
