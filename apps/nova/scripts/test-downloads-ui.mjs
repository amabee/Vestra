import { build } from "esbuild";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.downloads-ui-"));

/** Runs in the page: a pretend bridge that records what the screen asks for. */
function installFixture() {
  const hash = (digit) => digit.repeat(40);
  const torrent = (digit, name, state, progress, more = {}) => ({
    hash: hash(digit),
    name,
    state,
    progress,
    sizeBytes: 1073741824,
    downloadedBytes: progress * 1073741824,
    downloadSpeed: 0,
    uploadSpeed: 0,
    etaSeconds: null,
    ...more,
  });
  const file = (id, name, kind, available = true) => ({
    id,
    name,
    kind,
    available,
    sizeBytes: 1048576,
    bytesOnDisk: available ? 1048576 : 0,
  });
  const f = (window.fixture = {
    calls: [],
    fail: "",
    enabled: true,
    transfers: [
      torrent("a", "Active", "downloading", 0.5, {
        downloadSpeed: 2097152,
        etaSeconds: 300,
      }),
      torrent("b", "Finished", "seeding", 1),
    ],
    offline: [
      {
        hash: hash("c"),
        title: "Film",
        torrent: true,
        files: [file("v1", "Folder/Film.mkv", "video")],
      },
      {
        hash: hash("d"),
        title: "Manga book",
        torrent: false,
        files: [
          file("m1", "Chapter 1", "manga"),
          file("m2", "Chapter 2", "manga", false),
        ],
      },
    ],
  });
  const log =
    (name, result) =>
    async (...args) => {
      // The rest is what TanStack Query adds to every call.
      f.calls.push([name, args[0]]);
      if (f.fail === name) throw Error(`${name} failed`);
      return structuredClone(
        typeof result === "function" ? result(...args) : result,
      );
    };
  const state = (to) => (id) => {
    f.transfers = f.transfers.map((entry) =>
      entry.hash === id ? { ...entry, state: to } : entry,
    );
  };
  window.fixtureBridge = {
    settings: {
      get: async () => ({
        downloads: {
          qbittorrentEnabled: f.enabled,
          category: "vestra",
          pollIntervalMs: 200,
        },
      }),
    },
    shell: { openExternal: log("open") },
    torrents: {
      list: async () => {
        if (f.fail === "list") throw Error("offline");
        return structuredClone(f.transfers);
      },
      offlineList: async () => structuredClone(f.offline),
      offlineVideo: log("offlineVideo", () => {
        throw Error("The file is gone.");
      }),
      offlineRemove: log("offlineRemove", ({ hash, files, keepFiles }) => {
        if (f.locked)
          return {
            removed: 0,
            freedBytes: 0,
            failed: [{ name: "Folder/Film.mkv", reason: "It is open." }],
          };
        let freedBytes = 0;
        f.offline = f.offline.flatMap((entry) => {
          if (entry.hash !== hash) return [entry];
          const gone = entry.files.filter(
            (x) => !files || files.includes(x.id),
          );
          if (!keepFiles)
            freedBytes = gone.reduce((sum, x) => sum + x.bytesOnDisk, 0);
          const left = entry.files.filter((x) => !gone.includes(x));
          return left.length ? [{ ...entry, files: left }] : [];
        });
        return { removed: 1, freedBytes, failed: [] };
      }),
      offlineClearMissing: log("offlineClearMissing", () => {
        f.offline = f.offline.map((entry) => ({
          ...entry,
          files: entry.files.filter((x) => x.bytesOnDisk),
        }));
        return 1;
      }),
      pause: log("pause", state("paused")),
      resume: log("resume", state("downloading")),
      verifyOffline: log("verifyOffline", { available: 2, unavailable: 1 }),
      add: log("add"),
      searchPlugins: async () => [
        { id: "one", name: "One" },
        { id: "two", name: "Two" },
      ],
      search: log("search", [
        { name: "First result", link: "magnet:1", seeds: 4 },
        { name: "First result", link: "magnet:1", seeds: 4 },
        { name: "Second result", link: "magnet:2", seeds: null },
      ]),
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
    window.last=(name)=>fixture.calls.filter(c=>c[0]===name).at(-1);
    window.text=()=>document.body.innerText;0`);
  const click = async (name) => {
    const target = `button(${JSON.stringify(name)})`;
    await wait(`${target} && !${target}.disabled`);
    await run(`${target}.click()`);
  };
  const last = (name) => run(`last(${JSON.stringify(name)})`);
  const says = (words) => wait(`text().includes(${JSON.stringify(words)})`);

  // Transfers: facts, pausing one without locking the rest, offline check.
  await says("5 min left");
  await says("2.0 MB/s down");
  assert.equal(
    await run("document.querySelector('.download progress').value"),
    0.5,
  );
  await click("Pause Active");
  await wait("button('Resume Active')");
  await run("fixture.fail='resume'");
  await click("Resume Active");
  await says("resume failed");
  assert.equal(await run("button('Pause Finished').disabled"), false);
  await run("fixture.fail=''");
  await click("Resume Active");
  await wait("button('Pause Active')");
  await click("Make available offline");
  await says("2 files are ready offline. 1 could not be checked.");
  assert.deepEqual(await last("verifyOffline"), [
    "verifyOffline",
    "b".repeat(40),
  ]);

  // qBittorrent closing keeps the saved files usable, and it recovers.
  await run("fixture.fail='list'");
  await says("could not reach qBittorrent");
  assert.equal(await run("!!button('Play Folder/Film.mkv offline')"), true);
  await run("fixture.fail=''");
  await click("Try again");
  await wait("!text().includes('could not reach qBittorrent')");

  // Saved files.
  await click("Play Folder/Film.mkv offline");
  await says("The file is gone.");
  assert.deepEqual(await last("offlineVideo"), ["offlineVideo", "v1"]);
  await says("1 missing.");
  await says("They take up 2.0 MB.");
  const href = await run(
    "button('Read Chapter 1 offline').getAttribute('href')",
  );
  assert.equal(new URLSearchParams(href.split("?")[1]).get("chapter"), "m1");
  assert.equal(await run("!!button('Read Chapter 2 offline')"), false);
  assert.equal(await run("!!button('Read or resume Manga book')"), true);

  // Clearing what is gone, then deleting with a confirmation.
  const dialog = "document.querySelector('dialog[open]')";
  await says("1 saved file is not on this computer any more.");
  await click("Clear it from the list");
  await says("Cleared 1 from the list.");
  assert.equal(await run("text().includes('any more')"), false);
  await click("Delete Film");
  await wait(`${dialog}?.innerText.includes("This frees 1.0 MB")`);
  assert.match(await run(`${dialog}.innerText`), /goes from qBittorrent too/);
  assert.equal(await run("document.activeElement.textContent"), "Cancel");
  await click("Cancel");
  await wait(`!${dialog}`);
  assert.equal(await last("offlineRemove"), undefined);
  await run("fixture.locked=true");
  await click("Delete Film");
  await click("Delete");
  await wait(
    `${dialog}?.innerText.includes("Film.mkv could not be deleted. It is open.")`,
  );
  assert.equal(await run("!!button('Try again')"), true);
  await run("fixture.locked=false");
  await click("Keep files, remove from list");
  await says("Film is off the list.");
  assert.equal((await last("offlineRemove"))[1].keepFiles, true);
  await click("Delete Manga book");
  await wait(dialog);
  assert.equal(
    await run("!!button('Keep files, remove from list')"),
    false,
    "Vestra's own files have no reason to be left behind",
  );
  await click("Delete");
  await says("Deleted Manga book. 1.0 MB freed.");
  await says("Nothing saved yet");
  await wait("document.activeElement.id==='offline-downloads-heading'");

  // Adding links.
  await click("Add transfer");
  await run(
    "fill('textarea','magnet:one\\n\\n  magnet:two  ');fixture.fail='add'",
  );
  await click("Add to qBittorrent");
  await says("add failed");
  await run("fixture.fail=''");
  await click("Add to qBittorrent");
  await wait("!document.querySelector('dialog')");
  assert.deepEqual(await last("add"), ["add", ["magnet:one", "magnet:two"]]);

  // Searching: every result added stays marked.
  await run("button('Find torrents').focus()");
  await click("Find torrents");
  await wait("shown('input[type=search]').length");
  await run("fill('input[type=search]','result')");
  await click("Search");
  await wait("shown('.torrent-results li').length===2");
  assert.deepEqual(await last("search"), [
    "search",
    { query: "result", plugin: "one" },
  ]);
  await click("Add First result");
  await wait("button('Added First result')");
  await click("Add Second result");
  await wait("button('Added Second result')");
  assert.equal(await run("!!button('Added First result')"), true);
  await click("Close search");
  await wait("!document.querySelector('dialog')");
  await wait("document.activeElement.textContent.trim()==='Find torrents'");
  await click("Find torrents");
  await wait("document.activeElement.type==='search'");
  await click("Close search");

  for (const width of [1280, 700, 480]) {
    win.setContentSize(width, 800);
    await new Promise((done) => setTimeout(done, 80));
    assert.equal(
      await run("document.documentElement.scrollWidth<=innerWidth"),
      true,
      `Too wide at ${width}`,
    );
  }

  // Without qBittorrent, and with nothing saved.
  await run(
    "fixture.enabled=false;fixture.offline=[];fixture.cache.invalidateQueries()",
  );
  await says("Connect qBittorrent");
  await says("Nothing saved yet");
  assert.equal(await run("!!button('Add transfer')"), false);
  console.log(
    "PASS downloads: transfers, pausing, offline check, lost connection, saved files, adding, searching, narrow windows and empty states",
  );
}

try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter} from 'react-router';import {DownloadsRoute} from './renderer/src/routes/downloads';
fixture.cache=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')).render(<QueryClientProvider client={fixture.cache}><MemoryRouter><DownloadsRoute/></MemoryRouter></QueryClientProvider>);`,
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
  // Downloads loads on demand, so its stylesheet is not in the entry page.
  const own = (await readdir(join(renderer, "assets"))).filter((name) =>
    /^downloads-.*\.css$/.test(name),
  );
  if (!styles) throw Error("No built renderer stylesheets found.");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head>${styles}${own.map((name) => `<link rel="stylesheet" href="${pathToFileURL(join(renderer, "assets", name)).href}">`).join("")}</head><body style="height:auto;overflow:auto"><div id="root"></div><script>(${installFixture})()</script><script src="ui.js"></script></body></html>`,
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
  if (code) throw Error("Downloads UI test failed.");
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
