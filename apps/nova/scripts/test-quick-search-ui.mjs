import { build } from "esbuild";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.quick-search-ui-"));

/** Runs in the page: a pretend bridge with a few lists and catalogues. */
function installFixture() {
  window.addEventListener("error", (event) =>
    console.error(event.error?.stack?.split("\n").slice(0, 6).join("\n")),
  );
  const item = (kind, sourceId, title, more = {}) => ({
    source: kind === "anime" ? "anilist" : "tmdb",
    kind,
    sourceId,
    title,
    year: 2020,
    images: { poster: null, backdrop: null },
    genres: [],
    isAdult: false,
    ...more,
  });
  const f = (window.fixture = {
    item,
    calls: [],
    searches: [],
    mangaSearches: [],
    screenSearches: [],
    mangaFails: false,
    slow: 0,
    watchlist: [
      {
        ref: { source: "anilist", kind: "anime", sourceId: "7" },
        snapshot: item("anime", "7", "Quiet Garden"),
        status: "planned",
        addedAt: 1,
        updatedAt: 1,
      },
      {
        ref: { source: "anilist", kind: "anime", sourceId: "8" },
        snapshot: item("anime", "8", "Quiet Hidden", { isAdult: true }),
        status: "planned",
        addedAt: 1,
        updatedAt: 1,
      },
    ],
  });
  const off = () => () => {};
  const none = async () => [];
  window.fixtureBridge = {
    mpv: { close: async () => null, onEvent: off, onState: off },
    player: new Proxy({}, { get: () => off }),
    window: {
      isFullscreen: async () => false,
      onFullscreen: off,
      onFullscreenChanged: off,
    },
    settings: {
      get: async () => structuredClone(fixtureDefaults),
      patch: async (patch) => {
        f.calls.push(patch);
        for (const [group, values] of Object.entries(patch))
          Object.assign(fixtureDefaults[group], values);
        return structuredClone(fixtureDefaults);
      },
      onChanged: off,
    },
    app: {
      diagnostics: async () => ({ providers: [], counts: {}, extensions: [] }),
    },
    updates: { state: async () => ({ phase: "idle" }), onChanged: off },
    anilistAccount: {
      status: async () => ({
        connected: false,
        user: null,
        encryptionAvailable: true,
        login: { phase: "idle", message: null, configured: true },
      }),
      onChanged: off,
    },
    continueShelf: { list: async () => ({}) },
    playlists: { list: none },
    watchlist: { list: async () => structuredClone(f.watchlist) },
    history: { list: none },
    progress: { all: async () => ({}) },
    anime: { sources: none, snapshots: none },
    library: { files: none, onChanged: off },
    media: {
      search: async (query) => {
        f.searches.push(query);
        await new Promise((done) => setTimeout(done, f.slow));
        const hit = (row) =>
          row.title.toLowerCase().includes(query.toLowerCase());
        return {
          groups: [
            {
              source: "anilist",
              label: "AniList",
              error: null,
              items: [
                item("anime", "7", "Quiet Garden"),
                item("anime", "9", "A Quiet Star"),
                item("anime", "10", "Quiet Grown-up", { isAdult: true }),
              ].filter(hit),
            },
            {
              source: "tmdb",
              label: "TMDb",
              error: null,
              items: [item("movie", "3", "The Quiet Film")].filter(hit),
            },
          ],
        };
      },
    },
    screen: {
      sources: async (kind) =>
        kind === "movie" ? [{ id: "ext-screen", name: "Screens" }] : [],
      browse: async ({ query }) => {
        f.screenSearches.push(query);
        return {
          items: query.startsWith("quiet")
            ? [
                item("movie", "x1", "The Quiet Film", { source: "ext-screen" }),
                item("movie", "x2", "Quiet Source Film", {
                  source: "ext-screen",
                }),
              ]
            : [],
        };
      },
    },
    manga: {
      sources: async () => [{ id: "ms", name: "Manga source" }],
      recent: async () => ({
        entries: [
          {
            book: { id: "reading", title: "Current Manga" },
            progress: {
              chapterId: "c",
              page: 4,
              updatedAt: new Date(45).toISOString(),
            },
          },
        ],
        unreadable: 0,
        truncated: false,
      }),
      cover: async () => ({ id: "reading", title: "Current Manga" }),
      image: async () => "",
      bookmarks: none,
      discover: async ({ search }) => {
        f.mangaSearches.push(search);
        if (f.mangaFails) throw Error("offline");
        return {
          items: search.startsWith("quiet")
            ? [
                {
                  id: 21,
                  title: "Quiet Pages",
                  origin: "KR",
                  status: "FINISHED",
                  genres: [],
                },
              ]
            : [],
        };
      },
    },
  };
}

/** Runs in Electron: walks the screens the way a person would. */
async function drive({ page, profile, shots }) {
  const { app, BrowserWindow } = require("electron");
  const assert = require("node:assert/strict");
  app.setPath("userData", profile);
  app.commandLine.appendSwitch("disable-gpu");
  await app.whenReady();
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      offscreen: true,
      contextIsolation: false,
      nodeIntegration: false,
    },
  });
  win.webContents.on("console-message", (event) => {
    if (event.level === "error") console.error(event.message);
  });
  const run = async (code) => {
    try {
      return await win.webContents.executeJavaScript(code);
    } catch (error) {
      throw Error(`${code} | ${error.message}`);
    }
  };
  const until = async (code) => {
    for (let i = 0; i < 200; i++) {
      if (await run(`Boolean(${code})`)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error(`Timed out: ${code}\n${await run("document.body.innerText")}`);
  };
  const says = (text) =>
    until(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const find = (text) =>
    `[...(document.querySelector('dialog[open]')??document).querySelectorAll('button,a')].find(b=>(b.getAttribute('aria-label')??b.innerText).trim()===${JSON.stringify(text)}&&!b.disabled)`;
  const click = async (text) => {
    await until(find(text));
    await run(`${find(text)}.click()`);
  };
  const open = async (before = "") => {
    await win.loadFile(page);
    await run(`${before};start()`);
  };
  const shot = async (name) => {
    if (!shots) return;
    await new Promise((r) => setTimeout(r, 400));
    const fs = require("node:fs");
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(
      require("node:path").join(shots, `${name}.png`),
      (await win.webContents.capturePage()).toPNG(),
    );
  };
  const key = (name, more = {}) =>
    run(
      `(document.activeElement??window).dispatchEvent(new KeyboardEvent('keydown',${JSON.stringify({ key: name, bubbles: true, cancelable: true, ...more })}))`,
    );
  const ctrlK = () => key("k", { ctrlKey: true });
  const isOpen = "document.querySelector('dialog.quick-search[open]')";
  const type = (text) =>
    run(
      `(()=>{const e=document.querySelector('.quick-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  /** What is offered, as group names with the titles below them. */
  const groups = () =>
    run(
      "Object.fromEntries([...document.querySelectorAll('.quick-search [role=listbox] [role=group]')].map(g=>[g.getAttribute('aria-label'),[...g.querySelectorAll('[role=option] b')].map(b=>b.textContent)]))",
    );
  const chosen = () =>
    run(
      "document.querySelector('.quick-search [aria-selected=true] b')?.textContent",
    );
  const settled = () =>
    until(`${isOpen}&&!document.querySelector('.quick-search-busy')`);
  const at = (path) =>
    until(`fixture.at.pathname+fixture.at.search===${JSON.stringify(path)}`);
  try {
    // Opens anywhere, with the last thing first, and Enter goes back into it.
    await open("fixtureDefaults.app.setup='hidden'");
    await says("Home page");
    await run("document.querySelector('.home-button').focus()");
    await ctrlK();
    await until(isOpen);
    await until(
      "document.querySelector('.quick-search [aria-selected=true] b')?.textContent==='Current Manga'",
    );
    assert.equal(
      await run("document.activeElement.getAttribute('role')"),
      "combobox",
    );
    assert.deepEqual((await groups()).Continue, ["Current Manga"]);
    await says("Enter to resume");
    await shot("open");
    await ctrlK();
    await until(`!${isOpen}`);
    assert.equal(await run("document.activeElement.className"), "home-button");
    await ctrlK();
    await until(
      "document.querySelector('.quick-search [aria-selected=true] b')?.textContent==='Current Manga'",
    );
    await key("Enter");
    await until(
      "fixture.at.pathname==='/manga'&&fixture.at.search.includes('book=reading')&&fixture.at.search.includes('resume=1')",
    );
    assert.equal(await run(`!!${isOpen}`), false);

    // Typing finds own titles first, then each catalogue, without repeats.
    await ctrlK();
    await until(isOpen);
    await type("q");
    await type("qu");
    await type("quiet");
    await until(
      "document.querySelector('.quick-search [aria-label=Manga] [role=option]')",
    );
    await settled();
    const found = await groups();
    assert.deepEqual(found["In your lists"], ["Quiet Garden"]);
    assert.deepEqual(found.Anime, ["A Quiet Star"]);
    assert.deepEqual(found.Manga, ["Quiet Pages"]);
    assert.deepEqual(found["Films and TV"], [
      "The Quiet Film",
      "Quiet Source Film",
    ]);
    assert.deepEqual(Object.values(found).at(-1), [
      "See every result for “quiet”",
    ]);
    // A pause in typing is one search, not one for each letter.
    assert.deepEqual(await run("fixture.searches"), ["quiet"]);
    assert.deepEqual(await run("fixture.mangaSearches"), ["quiet"]);
    assert.equal(
      await run("document.querySelector('.quick-search mark').textContent"),
      "Quiet",
    );
    await shot("typing");

    // The arrows go round, and the preview follows.
    assert.equal(await chosen(), "Quiet Garden");
    await key("ArrowDown");
    await until(
      "document.querySelector('.quick-search-preview h2').textContent==='A Quiet Star'",
    );
    await key("ArrowUp");
    await key("ArrowUp");
    assert.equal(await chosen(), "See every result for “quiet”");

    // Titles already found stay while a half-typed word finds nothing.
    await type("quiet st");
    await until("fixture.searches.at(-1)==='quiet st'");
    await settled();
    assert.deepEqual((await groups()).Anime, ["A Quiet Star"]);
    await type("quiet pa");
    await until("fixture.searches.at(-1)==='quiet pa'");
    await settled();
    assert.deepEqual((await groups()).Manga, ["Quiet Pages"]);
    assert.equal((await groups()).Anime, undefined);
    await type("quiet");
    await settled();

    // One kind at a time.
    await click("Manga");
    await until(
      "!document.querySelector('.quick-search [aria-label=Anime][role=group]')",
    );
    assert.deepEqual(Object.keys(await groups())[0], "Manga");
    await key("Enter");
    await until(
      "fixture.at.pathname==='/manga'&&fixture.at.search.includes('catalogue=21')",
    );

    // What was searched is offered again, and can be cleared.
    await run("fixture.go('/')");
    await ctrlK();
    await until(
      "document.querySelector('.quick-search [aria-label=\"Recent searches\"]')",
    );
    assert.deepEqual((await groups())["Recent searches"], ["quiet"]);
    await click("Clear");
    await until(
      "!document.querySelector('.quick-search [aria-label=\"Recent searches\"]')",
    );
    assert.equal(
      await run("localStorage.getItem('vestra-recent-searches')"),
      null,
    );

    // A setting changes in place; one that should not opens its page.
    await type("reduce");
    await until("document.querySelector('.quick-search-switch')");
    assert.equal(await chosen(), "Reduce motion");
    await shot("settings");
    await key("Enter");
    await until("document.querySelector('.quick-search-switch[data-on=true]')");
    assert.deepEqual(await run("fixture.calls"), [
      { appearance: { reducedMotion: true } },
    ]);
    assert.equal(await run(`!!${isOpen}`), true);
    await type("watch history");
    await settled();
    assert.equal(await chosen(), "Enable watch history");
    assert.equal(
      await run("!!document.querySelector('.quick-search-switch')"),
      false,
    );
    await key("Enter");
    await at("/settings?section=playback&setting=Enable+watch+history");
    await run("fixture.go('/')");
    await ctrlK();
    await until(isOpen);
    await type("add manga");
    await until(
      "document.querySelector('.quick-search [aria-label=Extensions] [role=option]')",
    );
    await run(
      "document.querySelector('.quick-search [aria-label=Extensions] [role=option]').click()",
    );
    await at("/extensions?add=manga");

    // One catalogue down is said, and can be tried again.
    await run("fixture.go('/');fixture.mangaFails=true");
    await ctrlK();
    await until(isOpen);
    await type("quiet p");
    await says("Manga did not answer");
    await run("fixture.mangaFails=false");
    await run(
      "document.querySelector('.quick-search [aria-label=\"Not searched\"] [role=option]').click()",
    );
    await until(
      "document.querySelector('.quick-search [aria-label=Manga] [role=option]')",
    );
    assert.deepEqual((await groups()).Manga, ["Quiet Pages"]);

    // Slow answers never show under newer words.
    await run("fixture.slow=500");
    await type("quiet s");
    await new Promise((r) => setTimeout(r, 480));
    await type("zzzz");
    await says("Nothing found for “zzzz”");
    await says("Check the spelling");
    assert.deepEqual((await groups())["Titles from your lists"], [
      "Quiet Garden",
    ]);
    await shot("nothing");
    await run("fixture.slow=0");

    // With history off nothing is remembered.
    await run(
      "localStorage.removeItem('vestra-recent-searches');fixtureDefaults.privacy.trackHistory=false;fixtureDefaults.privacy.showAdultContent=true;fixture.cache.invalidateQueries()",
    );
    await type("quiet");
    await until(
      "document.querySelector('.quick-search').innerText.includes('Quiet Grown-up')",
    );
    assert.equal(
      await run(
        "document.querySelectorAll('.quick-search-art[data-blurred]').length",
      ),
      2,
    );
    await key("Enter");
    await until(`!${isOpen}`);
    assert.equal(
      await run("localStorage.getItem('vestra-recent-searches')"),
      null,
    );

    // Both themes, down to the smallest window.
    for (const mode of ["dark", "light"]) {
      await run(
        `document.documentElement.dataset.colorMode='${mode}';document.documentElement.dataset.theme='${mode === "light" ? "vestra-light" : "vestra"}'`,
      );
      for (const [width, height] of [
        [1440, 900],
        [960, 640],
      ]) {
        win.setContentSize(width, height);
        await run("fixture.go('/')");
        await ctrlK();
        await until(isOpen);
        await type("quiet");
        await until(
          "document.querySelector('.quick-search [aria-label=Manga] [role=option]')",
        );
        await new Promise((r) => setTimeout(r, 350));
        assert.equal(
          await run(
            "(()=>{const r=document.querySelector('.quick-search-box').getBoundingClientRect(),l=document.querySelector('.quick-search-results');return r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&l.scrollWidth<=l.clientWidth})()",
          ),
          true,
          `${mode} ${width}`,
        );
        await shot(`${mode}-${width}`);
        await click("Close search");
        await until(`!${isOpen}`);
      }
    }
    console.log("Quick search UI passed.");
    app.exit(0);
  } catch (error) {
    console.error(error);
    await shot("failed").catch(() => {});
    app.exit(1);
  }
}

try {
  await build({
    stdin: {
      contents: `import {DEFAULT_SETTINGS} from "@vestra/types";window.fixtureDefaults=structuredClone(DEFAULT_SETTINGS);
import {createRoot} from "react-dom/client";
import {QueryClientProvider,useQueryClient} from "@tanstack/react-query";
import {MemoryRouter,Route,Routes,useLocation,useNavigate} from "react-router";
import {createQueryClient} from "./renderer/src/lib/query-client";
import {AppShell} from "./renderer/src/components/chrome/app-shell";
function Page(){return <div className="cine-page"><h1>Home page</h1><button className="home-button">Here</button></div>;}
function Probe(){fixture.cache=useQueryClient();fixture.at=useLocation();fixture.go=useNavigate();return null;}
window.start=()=>createRoot(document.getElementById("root")).render(<QueryClientProvider client={createQueryClient()}><MemoryRouter><Probe/><Routes><Route element={<AppShell/>}><Route path="*" element={<Page/>}/></Route></Routes></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    jsx: "automatic",
    tsconfig: join(nova, "renderer/tsconfig.json"),
    loader: {
      ".woff": "file",
      ".woff2": "file",
      ".png": "dataurl",
      ".webp": "dataurl",
      ".svg": "dataurl",
    },
    outfile: join(scratch, "fixture.js"),
    plugins: [
      {
        name: "fixture-bridge",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "fixture",
            namespace: "fixture-bridge",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture-bridge" }, () => ({
            contents: "export const bridge=window.fixtureBridge;",
          }));
        },
      },
    ],
  });
  const dist = join(nova, "dist-renderer");
  const entry = await readFile(join(dist, "index.html"), "utf8");
  const styles = [
    ...entry.matchAll(/<link rel="stylesheet"[^>]* href="([^"]+)"/g),
  ]
    .map(([, href]) => join(dist, href))
    .concat(join(scratch, "fixture.css"))
    .map((file) => `<link rel="stylesheet" href="${pathToFileURL(file).href}">`)
    .join("");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html lang="en" data-theme="vestra" data-color-mode="dark"><head><meta charset="utf-8">${styles}</head><body style="margin:0"><div id="root" style="height:100vh"></div><script>(${installFixture})()</script><script src="./fixture.js"></script></body></html>`,
  );
  const options = {
    page: join(scratch, "index.html"),
    profile: join(scratch, "profile"),
    shots: process.env.VESTRA_QUICK_SEARCH_SCREENSHOTS ?? "",
  };
  await writeFile(
    join(scratch, "runner.cjs"),
    `(${drive})(${JSON.stringify(options)})`,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = createRequire(import.meta.url)("electron");
  const code = await new Promise((done, fail) => {
    const child = spawn(electron, [join(scratch, "runner.cjs")], {
      env,
      stdio: "inherit",
    });
    child.on("error", fail);
    child.on("exit", done);
  });
  if (code !== 0) process.exitCode = 1;
} finally {
  await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
}
