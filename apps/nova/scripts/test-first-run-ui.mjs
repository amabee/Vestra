import { build } from "esbuild";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.first-run-ui-"));

/** Runs in the page: a pretend bridge that records what setup asks for. */
function installFixture() {
  window.addEventListener("error", (event) =>
    console.error(event.error?.stack?.split("\n").slice(0, 6).join("\n")),
  );
  const entry = (id, name, type, lang, more = {}) => ({
    id,
    name,
    type,
    lang,
    version: "1.0.0",
    author: "Fixture",
    description: `${name} description`,
    language: "javascript",
    icon: "",
    manifestURI: `https://list.test/${id}.json`,
    payloadURI: `https://list.test/${id}.js`,
    website: "",
    flags: "Unscanned",
    workingTag: true,
    brokenTag: false,
    deprecatedTag: false,
    official: false,
    kinds: [],
    tags: [],
    registryUrl: "https://list.test/",
    ...more,
  });
  const f = (window.fixture = {
    calls: [],
    browseFails: false,
    installFails: "",
    folders: [],
    installed: [],
    watchlist: [],
    account: {
      connected: false,
      user: null,
      encryptionAvailable: true,
      login: { phase: "idle", message: null, configured: true },
    },
    entries: [
      entry("adult", "Lewd (18+)", "onlinestream-provider", "en"),
      entry("flagged", "Flagged", "onlinestream-provider", "en", {
        adult: true,
      }),
      entry("broken", "Broken", "onlinestream-provider", "en", {
        brokenTag: true,
      }),
      entry("lab", "Lab", "onlinestream-provider", "en", {
        tags: ["experimental"],
      }),
      entry("unknown", "Unknown", "onlinestream-provider", "en", {
        workingTag: false,
      }),
      entry("sol", "Sol", "onlinestream-provider", "es"),
      entry("shiro", "Shiro", "onlinestream-provider", "en"),
      entry("heaven", "Heaven", "onlinestream-provider", "en"),
      entry("dex", "Dex", "manga-provider", "en"),
    ],
  });
  const log =
    (name, result) =>
    async (...args) => {
      f.calls.push([name, ...args.slice(0, 2)]);
      return structuredClone(
        typeof result === "function" ? await result(...args) : result,
      );
    };
  const off = () => () => {};
  window.fixtureBridge = {
    // Listeners only: nothing plays here.
    screen: { sources: async () => [] },
    mpv: { close: async () => null, onEvent: off, onState: off },
    player: new Proxy({}, { get: () => off }),
    window: {
      isFullscreen: async () => false,
      onFullscreen: off,
      onFullscreenChanged: off,
    },
    settings: {
      get: async () => structuredClone(fixtureDefaults),
      patch: log("patch", (patch) => {
        Object.assign(fixtureDefaults.app, patch.app);
        return fixtureDefaults;
      }),
      onChanged: off,
    },
    app: {
      diagnostics: async () => ({ providers: [], counts: {}, extensions: [] }),
    },
    updates: { state: async () => ({ phase: "idle" }), onChanged: off },
    watchlist: { list: async () => f.watchlist },
    history: { list: async () => [] },
    progress: { all: async () => ({}) },
    bookmarks: { all: async () => ({}) },
    anime: {
      explore: async () => {
        throw Error("offline");
      },
      sources: async () => [],
    },
    manga: {
      discover: async () => {
        throw Error("offline");
      },
      sources: async () => [],
    },
    library: {
      files: async () => [],
      onChanged: off,
      folders: async () => f.folders,
      pickFolder: log("pickFolder", () => {
        f.folders = [{ id: "one", path: "D:/Videos" }];
        fixtureDefaults.library.folders = f.folders;
        return f.folders;
      }),
      scan: log("scan", {}),
    },
    sources: { list: async () => [], applyRemote: log("applyRemote") },
    extensions: {
      browse: log("browse", () => {
        if (f.browseFails) throw Error("offline");
        return { entries: f.entries, errors: [] };
      }),
      installed: async () => f.installed,
      prepare: log("prepare", (candidate) => ({
        kind: "sdk",
        plan: {
          candidate,
          requested: ["network", "network:session"],
          hosts: [`${candidate.name ?? "site"}.test`.toLowerCase()],
          warnings: [],
        },
      })),
      install: log("install", ({ candidate }) => {
        if (
          f.installFails &&
          JSON.stringify(candidate).includes(f.installFails)
        )
          throw Error("Download failed.");
        f.installed.push({ id: JSON.stringify(candidate) });
      }),
    },
    anilistAccount: {
      status: async () => structuredClone(f.account),
      onChanged: off,
      signIn: log("signIn", () => {
        f.account.login.phase = "waiting";
        return f.account;
      }),
      cancelSignIn: log("cancelSignIn", () => {
        f.account.login.phase = "idle";
        return f.account;
      }),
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
  const has = (text) =>
    run(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const find = (text) =>
    `[...document.querySelectorAll('button,a')].find(b=>(b.getAttribute('aria-label')??b.innerText).trim()===${JSON.stringify(text)}&&!b.disabled)`;
  const click = async (text) => {
    await until(find(text));
    await run(`${find(text)}.click()`);
  };
  const want = (title) =>
    run(
      `[...document.querySelectorAll('.setup-want')].find(b=>b.innerText.startsWith(${JSON.stringify(title)})).click()`,
    );
  const calls = (name) =>
    run(`fixture.calls.filter(([n])=>n===${JSON.stringify(name)}).length`);
  const setup = () => run("fixtureDefaults.app.setup");
  const open = async (before = "") => {
    await win.loadFile(page);
    await run(`${before};start()`);
  };
  const shot = async (name) => {
    if (!shots) return;
    const fs = require("node:fs");
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(
      require("node:path").join(shots, `${name}.png`),
      (await win.webContents.capturePage()).toPNG(),
    );
  };
  try {
    // Someone who already has something never sees setup.
    await open("fixture.watchlist=[{ref:{},status:'planned'}]");
    await says("Home page");
    await until("fixtureDefaults.app.setup==='hidden'");
    await open("fixture.installed=[{id:'x'}]");
    await says("Home page");
    await until("fixtureDefaults.app.setup==='hidden'");

    // Not knowing is not the same as nothing being there.
    await open(
      "fixtureBridge.history.list=async()=>{throw Error('unreadable')}",
    );
    await says("Home page");
    assert.equal(await setup(), "new");

    // Skipping from the first screen leaves a reminder on Home.
    await open();
    await says("What will you watch and read?");
    assert.equal(
      await run("document.querySelector('.setup-foot .cine-pill').disabled"),
      true,
    );
    assert.equal(await calls("browse"), 0);
    await click("Skip for now");
    await says("Vestra needs a source before it can play anything");
    assert.equal(await setup(), "skipped");
    await click("Not now");
    await until("!document.querySelector('.setup-card')");
    assert.equal(await setup(), "hidden");

    // Two kinds: nothing is installed until the button that says so.
    await open();
    await says("What will you watch and read?");
    await want("Anime");
    await want("Manga");
    assert.equal(
      await run(
        "document.querySelectorAll('.setup-want[aria-pressed=true]').length",
      ),
      2,
    );
    await shot("want");
    await click("Continue");
    await until(find("Add both and continue"));
    assert.equal(
      await run(
        "document.activeElement===document.querySelector('.setup-title h1')",
      ),
      true,
    );
    assert.equal(await calls("install"), 0);
    assert.equal(await has("Shiro"), true);
    assert.equal(await has("Dex"), true);
    assert.equal(await has("Use source sessions"), true);
    assert.equal(await has("Can send its own API authorization"), false);
    await run("document.querySelector('.setup-access summary').click()");
    await says("Can send its own API authorization");
    await shot("sources");

    // Only working, everyday sources are offered.
    await click("Choose another source for Anime");
    await until("document.querySelector('dialog[open]')");
    assert.deepEqual(
      await run(
        "[...document.querySelectorAll('.setup-choices .ui-label')].map(e=>e.textContent).sort()",
      ),
      ["Heaven", "Shiro", "Sol"],
    );
    await run(
      "[...document.querySelectorAll('.setup-choices button')].find(b=>b.innerText.includes('Heaven')).click()",
    );
    await until("!document.querySelector('dialog[open]')");
    await says("Heaven");
    assert.equal(await has("Shiro"), false);

    // One fails: the other stays, and only the failed one is tried again.
    await run("fixture.installFails='dex'");
    await click("Add both and continue");
    await says("It could not be added. Download failed.");
    assert.equal(await run("fixture.installed.length"), 1);
    await run(
      "fixture.installed=[{id:'heaven'}];fixture.installFails='';fixture.calls=[];fixture.cache.invalidateQueries({queryKey:['extensions','installed-ids']})",
    );
    await says("Added.");
    await click("Try again");

    // AniList is optional, can be cancelled, and can be passed by.
    await says("Do you keep a list on AniList?");
    assert.equal(await calls("install"), 1);
    assert.deepEqual(
      await run("fixture.calls.find(([n])=>n==='install')[1].granted"),
      ["network", "network:session"],
    );
    await shot("anilist");
    await click("Sign in with AniList");
    await says("Approve Vestra in your browser");
    await click("Cancel sign-in");
    await until(find("Sign in with AniList"));
    await click("Sign in with AniList");
    await run(
      "fixture.account={...fixture.account,connected:true,user:{name:'Rin',avatar:null},login:{phase:'idle',message:null,configured:true}}",
    );
    await says("Signed in as Rin");
    await click("Open Vestra");
    await says("You are ready to watch and read");
    assert.equal(await setup(), "ready");
    await says("One more thing, whenever you like.");
    assert.equal(await run(`!!${find("Bring your AniList list")}`), false);
    await click("Add a folder of videos");
    await until("!document.querySelector('.setup-card')");
    assert.equal(await calls("scan"), 1);

    // Without a connection there is still a way through.
    await open("fixture.browseFails=true;fixture.account.connected=true");
    await says("What will you watch and read?");
    await want("Films and TV");
    await click("Continue");
    await says("The list of sources did not load");
    await run("fixture.browseFails=false");
    await click("Try again");
    await says("Nothing suggested in English yet");
    await click("Continue");
    await says("Vestra needs a source before it can play anything");

    // Own files need a folder and nothing from the internet.
    await open();
    await says("What will you watch and read?");
    await want("My own files");
    await click("Continue");
    await says("Where are your videos?");
    assert.equal(await calls("browse"), 0);
    await click("Choose folder");
    await says("D:/Videos");
    await click("Continue");
    await says("You are ready to watch and read");
    assert.equal(await calls("scan"), 1);

    // The smallest window fits every screen.
    await open();
    await says("What will you watch and read?");
    win.setContentSize(960, 640);
    await want("Anime");
    await want("Manga");
    await want("My own files");
    for (const name of ["want", "sources"]) {
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(
        await run("document.documentElement.scrollWidth<=innerWidth"),
        true,
        name,
      );
      assert.equal(
        await run(
          "document.querySelector('.setup-foot .cine-pill').getBoundingClientRect().bottom<=innerHeight",
        ),
        true,
        name,
      );
      await shot(`${name}-small`);
      if (name === "want") {
        await click("Continue");
        await until(find("Add both and continue"));
      }
    }
    console.log("First run UI passed.");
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
import {MemoryRouter,Route,Routes} from "react-router";
import {createQueryClient} from "./renderer/src/lib/query-client";
import {AppShell} from "./renderer/src/components/chrome/app-shell";
import {SetupCard} from "./renderer/src/components/first-run/home-card";
import {WelcomeRoute} from "./renderer/src/routes/welcome";
function Home(){fixture.cache=useQueryClient();return <div className="cine-page"><h1>Home page</h1><SetupCard/></div>;}
function Probe(){fixture.cache=useQueryClient();return null;}
window.start=()=>createRoot(document.getElementById("root")).render(<QueryClientProvider client={createQueryClient()}><Probe/><MemoryRouter><Routes><Route path="/welcome" element={<WelcomeRoute/>}/><Route element={<AppShell/>}><Route path="/" element={<Home/>}/></Route></Routes></MemoryRouter></QueryClientProvider>);`,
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
    shots: process.env.VESTRA_FIRST_RUN_SCREENSHOTS ?? "",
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
