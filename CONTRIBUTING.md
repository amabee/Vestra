# Contributing to Vestra

Thanks for helping out. This guide covers the code. To install the app, see the [README](README.md).

## Set up

You need Node.js 22 or newer, pnpm 11 and the .NET 10 SDK. Run everything from the repository root.

```sh
pnpm install
pnpm build:server                       # the C# worker that runs some sources
pnpm --filter @vestra/nova fetch:mpv    # the video player
pnpm dev:nova                           # the app, reloading as you edit
```

To run the built app instead:

```sh
pnpm --filter @vestra/nova build
pnpm --filter @vestra/nova start
```

## Where things are

```text
apps/
  nova/                Desktop app: Electron main process, preload and React interface
  server/              C# worker and backend
  docs/                Documentation site
packages/
  types/               Shared data shapes
  config/              Settings, constants and navigation
  api/                 Clients for outside services
  core/                Search, discovery and file name parsing
  storage/             Saving to disk
  providers/           Built-in media sources
  server-providers/    Source code used by the C# worker
  extension-host/      The sandbox extensions run in
  provider-sdk/        Tools for writing extensions
  ui/                  Shared React components
extensions/            Reviewed copy of the published extensions
tests/                 Tests for the C# sources
tooling/               Shared TypeScript, ESLint and Tailwind settings
```

The mobile app is planned in its own repository, [Vestra Pulse](https://github.com/amabee/Pulse).

### How the parts connect

```mermaid
flowchart TD
  A("App window") --> B("Preload bridge")
  B --> C("Main process")
  C --> D("Extension sandbox")
  D --> E("Request relay")
  E --> F("Websites")
  C --> G("mpv player")
```

The window reaches the main process only through a small bridge of allowed calls. Extensions never use the network directly. Their requests go through the main process, which checks each one against the websites the user approved.

## Check your work

```sh
pnpm typecheck
pnpm test:anime          # anime sources and playback queue
pnpm test:playback       # the player
pnpm test:server         # C# sources
pnpm format
```

Many more `test:*` scripts are in [package.json](package.json). Those ending in `:live` contact real websites, so they can fail when a site is down.

TypeScript stays on 6.x for now, because `typescript-eslint` 8 does not support 7.

## Branches and commits

`main` is always ready to release. Work on a short-lived branch, open a pull request, and it is squashed into one commit.

Name branches after what they touch, such as `nova/player-quality` or `docs/readme`. Write commit subjects as a short instruction that says what changes for the person using it, such as "Stop waiting forever for a video that will not start".

## Releases

1. Run `pnpm release:version patch`, `minor` or `major`, and merge the change.
2. Tag that commit on `main` as `vX.Y.Z` and push the tag.
3. GitHub builds and tests the installer, then leaves a draft release to review and publish.

The [release guide](docs/app-updates.md) has the details. Older `nova-v`, `server-v` and `pulse-v` tags are kept for history.

## Extensions

Extensions are written in [Vestra Foundry](https://github.com/amabee/Foundry). The `extensions/` folder here is a pinned copy, checked against the hashes in `extensions.snapshot.json`, so please don't edit it directly.

After a change is reviewed in Foundry:

```sh
pnpm extensions:update <full-commit-sha>
pnpm extensions:verify
pnpm test:foundry
```

More to read:

- [Make your first extension](docs/extension-quickstart.md)
- [Extension host and SDK](packages/extension-host/README.md)
- [Where extensions are heading](docs/extension-direction.md)
- [Notes on the bundled film and TV sources](docs/nuvio-provider-review.md)

## Optional services

| Service     | What it is for                        | Set up                                                                                          |
| ----------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| TMDb        | Film and TV details                   | **Settings → Accounts**, or `TMDB_ACCESS_TOKEN` / `TMDB_API_KEY`. A key saved in Settings wins. |
| qBittorrent | Managing your own downloads           | [Settings and torrents](docs/settings-and-source-health.md)                                     |
| Vyla        | A film and TV server you run yourself | [Vyla connector](docs/website/vyla.md)                                                          |

[.env.example](.env.example) lists the environment variables.
