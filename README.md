<p align="center">
  <img src=".github/images/banner.webp" alt="Vestra: anime, manga, films and TV in one desktop app" width="100%">
</p>

<p align="center">
  <a href="https://github.com/amabee/Vestra/releases/latest"><img src="https://img.shields.io/github/v/release/amabee/Vestra?label=version&color=f0702c" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Windows-10%20and%2011-2f3a37" alt="For Windows 10 and 11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f3a37" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://github.com/amabee/Vestra/releases/latest"><b>Download for Windows</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#getting-started">Getting started</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/extension-quickstart.md">Make an extension</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://github.com/amabee/Vestra/issues">Report a problem</a>
</p>

Vestra keeps everything you watch and read in one place. Follow anime, read manga, watch films and TV shows, play the videos already on your computer, and pick up exactly where you left off.

<img src=".github/images/home.webp" alt="Vestra's home screen, with a film ready to resume and a row of other titles in progress">

## What you can do

**Press Play and it plays.** Vestra picks a source from the ones you have installed and tries the next if it does not start. You can switch source, quality, audio and subtitles while you watch.

**Find anything with Ctrl+K.** One search covers titles, pages and settings, wherever you are in the app.

**Keep one library.** What you are watching, planning and have finished sits together, across anime, manga, films and TV.

**Read comfortably.** Choose single pages, double pages, a long strip or webtoon mode. Vestra remembers your page and your layout for each series.

**Never miss an episode.** The schedule shows when the anime on your lists air, in your own time zone. Up next takes you into the following episode.

**Sync with AniList.** Sign in if you like, and your anime and manga lists stay up to date in both directions.

**Save it for later.** Download videos and chapters from sources that allow it, or connect your own qBittorrent.

**Make it yours.** Use the dark or light theme, pick your own colors and background, and change the text size.

<table>
  <tr>
    <td width="50%"><img src=".github/images/episodes.webp" alt="An anime's page, with its episodes and their pictures"></td>
    <td width="50%"><img src=".github/images/search.webp" alt="The Ctrl+K search, showing matching anime and manga with a preview"></td>
  </tr>
  <tr>
    <td>Every episode, with its picture and details</td>
    <td>One search for titles, pages and settings</td>
  </tr>
  <tr>
    <td><img src=".github/images/library.webp" alt="The library, showing titles in progress with how much is left"></td>
    <td><img src=".github/images/light.webp" alt="The home screen in the light theme"></td>
  </tr>
  <tr>
    <td>Your library, with what is left to watch</td>
    <td>The light theme</td>
  </tr>
</table>

## Getting started

1. **Download** the installer (`Vestra-Nova-…-Setup-x64.exe`) from the [latest release](https://github.com/amabee/Vestra/releases/latest) and run it. You need 64-bit Windows 10 or 11.
2. **Follow the short setup.** Tell Vestra what you want to watch or read, and it suggests extensions for it.
3. **Press Play.**

> [!NOTE]
> The installer is not code-signed yet, so Windows may warn you before it runs. Only download Vestra from this page.

**Playing your own videos?** Add their folder in **Settings → Library**. No extension needed.

**Browsing films and TV shows?** Some catalogues and extensions need a free [TMDb key](https://www.themoviedb.org/settings/api). Add yours in **Settings → Accounts**.

**Updating.** Vestra tells you when a new version is ready. You choose when to download it and when to restart.

## Extensions

Extensions connect Vestra to the places you watch and read. None are installed at first: you choose them during setup or on the **Extensions** page. Each one lists the websites it wants to reach before you approve it, then runs in a sandbox with access to only those.

A good first choice is [Internet Archive](extensions/internet-archive/README.md), which plays classic films with no account or key.

Want to make your own? Start with the [extension quickstart](docs/extension-quickstart.md). The published extensions live in [Vestra Foundry](https://github.com/amabee/Foundry).

## Player shortcuts

| Key                              | What it does                                             |
| -------------------------------- | -------------------------------------------------------- |
| <kbd>Space</kbd> or <kbd>K</kbd> | Play or pause                                            |
| <kbd>←</kbd> <kbd>→</kbd>        | Back or forward 5 seconds                                |
| <kbd>J</kbd> <kbd>L</kbd>        | Back or forward by your chosen step, 10 seconds at first |
| <kbd>↑</kbd> <kbd>↓</kbd>        | Volume                                                   |
| <kbd>M</kbd>                     | Mute                                                     |
| <kbd>F</kbd>                     | Full screen                                              |
| <kbd>V</kbd>                     | Subtitles on or off                                      |
| <kbd>S</kbd>                     | Skip the opening or ending                               |
| <kbd>P</kbd> <kbd>N</kbd>        | Previous or next episode                                 |
| <kbd>[</kbd> <kbd>]</kbd>        | Slower or faster                                         |
| <kbd>0</kbd> to <kbd>9</kbd>     | Jump to that part of the video                           |

## Your data

Your lists, history, progress and settings are stored on your computer. If you connect AniList, your lists are also synced with your AniList account. Sign-in details are encrypted with Windows' own secure storage.

## Building from source

You need [Node.js](https://nodejs.org) 22 or newer, [pnpm](https://pnpm.io) 11 and the [.NET 10 SDK](https://dotnet.microsoft.com/download).

```sh
git clone https://github.com/amabee/Vestra.git
cd Vestra
pnpm install
pnpm build:server
pnpm --filter @vestra/nova fetch:mpv
pnpm dev:nova
```

The [contributing guide](CONTRIBUTING.md) covers how the project is laid out, how to run the tests and how releases are made. The [desktop app's own guide](apps/nova/README.md) goes into packaging and security.

## Good to know

Vestra does not host or upload any videos or manga. Extensions connect to websites run by other people, which Vestra does not control. Please use sources you have the right to use where you live.

Artwork and titles in the screenshots belong to their owners. This product uses the TMDB API but is not endorsed or certified by TMDB. Vestra is not affiliated with AniList or any source.

Vestra is built with [Electron](https://www.electronjs.org), [React](https://react.dev) and [mpv](https://mpv.io), and is available under the [MIT license](LICENSE).
