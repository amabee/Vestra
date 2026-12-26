import { build } from "esbuild";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.search-ui-"));

/** Runs in the page: a pretend bridge with two catalogues, one of them down. */
function installFixture() {
  const item = (id, title, more = {}) => ({
    source: "anilist",
    kind: "anime",
    sourceId: id,
    title,
    year: 2020,
    images: { poster: null, backdrop: null },
    genres: [],
    isAdult: false,
    rating: { score: null, votes: 0 },
    ...more,
  });
  const f = (window.fixture = {
    searches: [],
    fail: false,
    down: true,
    adult: false,
  });
  window.fixtureBridge = {
    settings: {
      get: async () => ({
        privacy: {
          showAdultContent: f.adult,
          blurAdultContent: true,
          hideAudienceScores: false,
        },
      }),
    },
    library: {
      files: async () => [
        { matchedRef: { source: "anilist", kind: "anime", sourceId: "1" } },
      ],
    },
    watchlist: { list: async () => [] },
    progress: { all: async () => [] },
    media: {
      search: async (query) => {
        f.searches.push(query);
        if (f.fail) throw Error("The network is not available.");
        if (query === "zzz") return { groups: [] };
        return {
          groups: [
            {
              source: "anilist",
              label: "AniList",
              error: null,
              items: [
                item("1", "First show", { rating: { score: 84.6, votes: 9 } }),
                item("2", "Grown-up show", { isAdult: true }),
              ],
            },
            f.down
              ? { source: "tmdb", label: "TMDb", error: "offline", items: [] }
              : {
                  source: "tmdb",
                  label: "TMDb",
                  error: null,
                  items: [
                    item("9", "A film", { source: "tmdb", kind: "movie" }),
                  ],
                },
          ],
        };
      },
    },
  };
}

/** Runs in Electron: drives the page the way a person would. */
async function runner(win, assert) {
  const run = async (script) => {
    try {
      return await win.webContents.executeJavaScript(script);
    } catch (error) {
      console.error("Failed script:", script);
      throw error;
    }
  };
  const wait = async (condition) => {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      if (await run(`Boolean(${condition})`)) return;
      await new Promise((done) => setTimeout(done, 20));
    }
    throw Error(`UI did not reach ${condition}`);
  };
  await run(`window.shown=(css)=>[...(document.querySelector('dialog[open]')??document).querySelectorAll(css)].filter(e=>e.offsetParent);
    window.button=(name)=>shown('button,a').find(b=>(b.getAttribute('aria-label')??b.textContent).trim()===name);
    window.fill=(css,text)=>{const e=shown(css)[0];Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,text);e.dispatchEvent(new Event('input',{bubbles:true}))};
    window.text=()=>document.body.innerText;0`);
  const click = async (name) => {
    const target = `button(${JSON.stringify(name)})`;
    await wait(`${target} && !${target}.disabled`);
    await run(`${target}.click()`);
  };
  const says = (words) => wait(`text().includes(${JSON.stringify(words)})`);

  const search = async (words) => {
    await run(`fill('[type=search]',${JSON.stringify(words)})`);
    await run("shown('[role=search]')[0].requestSubmit()");
  };

  // Nothing typed yet: the field is ready and nothing is asked for.
  await says("What are you looking for?");
  assert.equal(await run("document.activeElement.type"), "search");
  assert.equal(await run("fixture.searches.length"), 0);

  // One catalogue down does not hide the other, and can be tried again.
  await search("  show ");
  await says("First show");
  assert.equal(await run("shown('h1')[0].textContent"), "Results for “show”");
  assert.deepEqual(await run("fixture.searches"), ["show"]);
  await says("2020, anime, 85%, in your files");
  await says("TMDb could not be searched: offline");
  assert.equal(await run("text().includes('Grown-up show')"), false);
  await run("fixture.down=false");
  await click("Try again");
  await says("A film");
  await says("2020, film");
  assert.equal(await run("!!document.querySelector('[role=alert]')"), false);

  // Adult titles appear only when allowed, and stay blurred.
  await run("fixture.adult=true;fixture.cache.invalidateQueries()");
  await says("Grown-up show");
  assert.equal(await run("shown('.search-title[data-blurred]').length"), 1);

  // Both themes, down to the narrowest window.
  for (const mode of ["dark", "light"]) {
    await run(`document.documentElement.dataset.colorMode='${mode}'`);
    win.setContentSize(960, 640);
    await wait("innerWidth===960");
    assert.equal(
      await run("document.documentElement.scrollWidth<=innerWidth"),
      true,
    );
  }

  // Clearing keeps you in the field; no match and failure both say so.
  await click("Clear search");
  assert.equal(await run("document.activeElement.type"), "search");
  await search("zzz");
  await says("Nothing found for “zzz”");
  await run("fixture.fail=true");
  await search("other");
  await says("The search did not finish");
  await says("The network is not available.");
  await run("fixture.fail=false");
  await click("Try again");
  await says("First show");
  console.log(
    "PASS search: every catalogue, one down, adult titles, both themes, clearing, no match and failure",
  );
}

try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter} from 'react-router';import {SearchRoute} from './renderer/src/routes/search';
fixture.cache=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')).render(<QueryClientProvider client={fixture.cache}><MemoryRouter initialEntries={['/search']}><SearchRoute/></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    loader: { ".png": "dataurl", ".woff": "file", ".woff2": "file" },
    tsconfig: join(nova, "renderer/tsconfig.json"),
    outfile: join(scratch, "ui.js"),
    plugins: [
      {
        name: "bridge-fixture",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "bridge",
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents: "export const bridge=window.fixtureBridge;",
          }));
        },
      },
    ],
  });
  const renderer = join(nova, "dist-renderer");
  const entry = await readFile(join(renderer, "index.html"), "utf8");
  const styles = [
    ...entry.matchAll(/<link rel="stylesheet"[^>]* href="([^"]+)"/g),
  ]
    .map(
      ([, href]) =>
        `<link rel="stylesheet" href="${pathToFileURL(join(renderer, href)).href}">`,
    )
    .join("");
  if (!styles) throw Error("No built renderer stylesheets found.");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head>${styles}</head><body style="height:auto;overflow:auto"><div id="root"></div><script>(${installFixture})()</script><script src="ui.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(async()=>{try{const win=new BrowserWindow({show:false,width:1280,height:900,webPreferences:{contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,offscreen:true}});
win.webContents.on('console-message',(_e,d)=>{if(d?.level==='error')console.error(d.message)});await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});await (${runner})(win,assert);win.destroy();app.exit(0)}catch(error){console.error(error);app.exit(1)}});`,
  );
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  const code = await new Promise((done) =>
    spawn(
      createRequire(import.meta.url)("electron"),
      [join(scratch, "runner.cjs")],
      { stdio: "inherit", env: environment },
    ).on("exit", done),
  );
  if (code) throw Error("Search UI test failed.");
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
