import { build } from "esbuild";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.extensions-ui-"));

/** Runs in the page: a pretend bridge that records what the screen asks for. */
function installFixture() {
  const extension = (id, name, type, more = {}) => ({
    id,
    name,
    type,
    version: "1.0.0",
    enabled: more.enabled ?? true,
    manifest: {
      id,
      name,
      version: "1.0.0",
      description: more.text ?? "",
      author: "Fixture",
      ...more.manifest,
    },
    grant: { granted: ["network"], allowedHosts: ["one.example"] },
    driftDetectedAt: null,
  });
  const listing = (id, name, type, more = {}) => ({
    id,
    name,
    type,
    version: "1.0.0",
    author: "",
    description: "",
    icon: "",
    tags: [],
    kinds: [],
    manifestURI: `https://registry.example/${id}.json`,
    payloadURI: "",
    registryUrl: "https://registry.example/list.json",
    ...more,
  });
  const plan = (name, more = {}) => ({
    candidate: {
      id: "new",
      name,
      version: "1.0.0",
      type: "custom-source",
      manifestURI: "https://registry.example/new.json",
      payloadURI: "",
      registryUrl: "https://registry.example/list.json",
    },
    manifest: { id: "new", name, version: "2.0.0", author: "Fixture" },
    requested: ["network", "library:read"],
    hosts: ["one.example"],
    pinned: true,
    warnings: [],
    ...more,
  });
  const source = {
    id: "script",
    name: "Script source",
    type: "onlinestream-provider",
    hosts: ["old.example"],
    preferences: {},
    sourceHash: "a".repeat(64),
    enabled: true,
    status: "ready",
    versions: [{ id: "v0", version: "0.9.0", sourceHash: "b".repeat(64) }],
  };
  const f = (window.fixture = {
    calls: [],
    fail: "",
    registries: ["https://registry.example/list.json"],
    sources: [source],
    installed: [
      extension("alpha", "Alpha", "onlinestream-provider"),
      extension("beta", "Beta", "manga-provider"),
      extension("tool", "Tool", "plugin", { manifest: { role: "plugin" } }),
    ],
  });
  const log =
    (name, result) =>
    async (...args) => {
      f.calls.push([name, ...args]);
      if (f.fail === name) throw Error(`${name} failed`);
      return structuredClone(
        typeof result === "function" ? result(...args) : result,
      );
    };
  window.fixtureBridge = {
    app: {
      sourceHealth: async () => [
        { id: "ext-beta", observation: { state: "failed", code: "timeout" } },
      ],
    },
    extensions: {
      installed: async () => structuredClone(f.installed),
      list: async () => f.installed.filter((e) => e.enabled).map((e) => e.id),
      registries: async () => [...f.registries],
      setRegistries: log("setRegistries", (urls) => (f.registries = urls)),
      browse: async () => ({
        entries: [
          listing("alpha", "Alpha", "onlinestream-provider"),
          listing("new", "New one", "custom-source", { kinds: ["movie"] }),
          listing("odd", "Odd one", "mystery"),
        ],
        errors: [],
        rejected: 0,
      }),
      checkUpdates: log("checkUpdates", () => [
        {
          id: "alpha",
          name: "Alpha",
          kind: "sdk",
          status: "available",
          currentVersion: "1.0.0",
          version: "2.0.0",
          message: "",
        },
        {
          id: "script",
          name: "Script source",
          kind: "provider",
          status: "current",
          currentVersion: "1",
          message: "",
        },
      ]),
      prepareUpdate: log("prepareUpdate", (id) => ({
        token: "update-token",
        id,
        changed: true,
        currentVersion: "1.0.0",
        retainedPermissions: ["network"],
        plan: plan("Alpha"),
      })),
      applyUpdate: log("applyUpdate", () => f.installed[0]),
      setEnabled: log("setEnabled", (id, enabled) => {
        f.installed = f.installed.map((e) =>
          e.id === id ? { ...e, enabled } : e,
        );
      }),
      uninstall: log(
        "uninstall",
        (id) => (f.installed = f.installed.filter((e) => e.id !== id)),
      ),
      prepare: log("prepare", (from) =>
        typeof from === "string" && from.includes("provider")
          ? {
              kind: "provider",
              plan: {
                token: "provider-token",
                id: "p",
                name: "Remote script",
                type: "manga-provider",
                version: "1.0.0",
                manifestUrl: from,
                payloadUrl: "",
                inlinePayload: true,
                sha256: "c",
                checksumVerified: false,
                hosts: ["asked.example"],
                addedHosts: ["asked.example"],
                updating: false,
                changed: true,
              },
            }
          : { kind: "extension", plan: plan("New one") },
      ),
      install: log("install", () => f.installed[0]),
      pickUnpacked: log("pickUnpacked", () =>
        plan("Folder one", {
          candidate: {
            ...plan("").candidate,
            manifestURI: "file:///C:/ext/folder/manifest.json",
            registryUrl: "local:unpacked",
          },
        }),
      ),
      installUnpacked: log("installUnpacked", () => f.installed[0]),
    },
    sources: {
      list: async () => structuredClone(f.sources),
      applyRemote: log("applyRemote"),
      update: log("updateSource"),
      check: log("check"),
      rollback: log("rollback"),
      pick: log("pick", {
        token: "picked",
        filename: "other.ts",
        bytes: 2048,
        sha256: "d".repeat(64),
      }),
      replace: log("replace"),
      install: log("installSource"),
      remove: log("remove", () => {
        f.sources = [];
      }),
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
    window.button=(name)=>shown('button,a,[role=switch]').find(b=>(b.getAttribute('aria-label')??b.textContent).trim()===name);
    window.fill=(css,text)=>{const e=shown(css)[0];Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,text);e.dispatchEvent(new Event('input',{bubbles:true}))};
    window.last=(name)=>fixture.calls.filter(c=>c[0]===name).at(-1);
    window.tab=(id)=>document.getElementById('ext-tab-'+id);0`);
  const click = async (name) => {
    const target = `button(${JSON.stringify(name)})`;
    await wait(`${target} && !${target}.disabled`);
    await run(`${target}.click()`);
  };
  const key = (keyCode) => {
    for (const type of ["keyDown", "keyUp"])
      win.webContents.sendInputEvent({ type, keyCode });
  };
  const last = (name) => run(`last(${JSON.stringify(name)})`);
  const names = () =>
    run(
      `shown('.extension-row h4, .extension-card h3').map(h=>h.firstChild.textContent)`,
    );
  const closed = () => wait("!document.querySelector('dialog')");
  const heading = (text) =>
    wait(
      `document.querySelector('dialog[open] h2')?.textContent===${JSON.stringify(text)}`,
    );

  // Installed: grouping, health, filters, search.
  await wait("shown('.extension-row').length===3");
  assert.deepEqual(await names(), ["Alpha", "Beta", "Tool"]);
  await wait(
    "shown('.extension-row')[1].textContent.includes('Last stream failed')",
  );
  await click("Plugins");
  await wait("shown('.extension-row').length===1");
  await click("All");
  await run("fill('input[type=search]','bet')");
  await wait("shown('.extension-row').length===1");
  await run("fill('input[type=search]','zzz')");
  await wait("document.body.textContent.includes('No matching extensions')");
  await click("Show all");
  await wait("shown('.extension-row').length===3");

  // The switch, and what happens when it cannot be saved.
  await click("Turn on Alpha");
  await wait("!button('Turn on Alpha').checked");
  assert.deepEqual(await last("setEnabled"), ["setEnabled", "alpha", false]);
  await run("fixture.fail='setEnabled'");
  await click("Turn on Alpha");
  await wait("shown('[role=alert]')[0]?.textContent==='setEnabled failed'");
  assert.equal(await run("button('Turn on Alpha').checked"), false);
  await run("fixture.fail=''");

  // Updates keep earlier grants, and only those.
  await click("Check for updates");
  await wait("document.body.textContent.includes('1 update ready: Alpha.')");
  await click("Update to 2.0.0");
  await heading("Update Alpha");
  assert.deepEqual(
    await run("shown('.extension-permissions input').map(i=>i.checked)"),
    [true, false],
  );
  await click("Update");
  await closed();
  assert.deepEqual(await last("applyUpdate"), [
    "applyUpdate",
    "update-token",
    ["network"],
  ]);

  await click("More options for Tool");
  await wait(
    "button('Open plugin')?.getAttribute('href')==='/plugins?plugin=tool'",
  );
  await click("Uninstall");
  await wait("shown('.extension-row').length===2");

  // Browse and the consent step: nothing is ticked, Escape cancels, focus returns.
  await run("tab('installed').focus()");
  key("Right");
  await wait(
    "tab('available').getAttribute('aria-selected')==='true' && document.activeElement===tab('available')",
  );
  assert.deepEqual(await names(), ["Alpha", "New one", "Odd one"]);
  assert.equal(
    await run("!!button('Install Alpha') || !!button('Install Odd one')"),
    false,
    "Installed and unsupported listings cannot be installed",
  );
  await run("button('Install New one').focus()");
  await click("Install New one");
  await heading("Install New one");
  assert.deepEqual(
    await run("shown('.extension-permissions input').map(i=>i.checked)"),
    [false, false],
  );
  assert.equal(await run("!!button('Install with no permissions')"), true);
  key("Escape");
  await closed();
  assert.equal(await last("install"), undefined);
  assert.equal(
    await run("document.activeElement.getAttribute('aria-label')"),
    "Install New one",
  );
  await click("Install New one");
  await heading("Install New one");
  await run(
    "shown('.extension-permissions input')[0].click();fixture.fail='install'",
  );
  await click("Install");
  await wait("shown('dialog [role=alert]')[0]?.textContent==='install failed'");
  await run("fixture.fail=''");
  await click("Install");
  await closed();
  assert.deepEqual((await last("install"))[1].granted, ["network"]);

  // Adding from a link, a folder, and a provider manifest.
  await click("Add extension");
  await run(
    "fixture.fail='prepare';fill('input[type=url]','https://site.example/provider.json')",
  );
  await click("Review installation");
  await wait("shown('dialog [role=alert]')[0]?.textContent==='prepare failed'");
  await run("fixture.fail=''");
  await click("Review installation");
  await heading("Install Remote script");
  await run("fill('textarea','asked.example\\nmore.example')");
  await click("Install extension");
  await closed();
  assert.deepEqual(await last("applyRemote"), [
    "applyRemote",
    "provider-token",
    ["asked.example", "more.example"],
  ]);
  await click("Add extension");
  await click("Choose extension folder");
  await heading("Install Folder one");
  await click("Install with no permissions");
  await closed();
  assert.deepEqual((await last("installUnpacked"))[1].granted, []);

  // Registries.
  await run("tab('registries').click()");
  await wait("shown('input[aria-label=\"Registry address\"]').length");
  await run(
    "fill('input[aria-label=\"Registry address\"]','https://two.example/list.json')",
  );
  await click("Add registry");
  await click("Remove https://two.example/list.json");
  await wait("fixture.registries.length===1");

  // Provider scripts.
  await run("tab('providers').click()");
  await wait("shown('.extension-row').length===1");
  await click("More options for Script source");
  await click("Configure");
  await heading("Configure Script source");
  await run("fill('textarea','new.example')");
  await click("Save settings");
  await closed();
  assert.deepEqual((await last("updateSource"))[2].hosts, ["new.example"]);
  await click("More options for Script source");
  await click("Replace script");
  await heading("Replace the Script source script?");
  await click("Replace script");
  await closed();
  assert.deepEqual(await last("replace"), [
    "replace",
    "script",
    "picked",
    "a".repeat(64),
  ]);
  await run("shown('.extension-row summary')[0].click()");
  await click("Restore");
  await wait("last('rollback')?.[2]==='v0'");
  await click("Import script");
  await heading("Import other.ts");
  await click("Cancel");
  await closed();

  for (const width of [1280, 700, 480]) {
    win.setContentSize(width, 800);
    for (const id of ["installed", "available", "registries", "providers"]) {
      await run(`tab('${id}').click()`);
      await new Promise((done) => setTimeout(done, 60));
      assert.equal(
        await run("document.documentElement.scrollWidth<=innerWidth"),
        true,
        `${id} is too wide at ${width}`,
      );
    }
  }
  await click("More options for Script source");
  await click("Remove");
  await wait("document.body.textContent.includes('No provider scripts')");
  console.log(
    "PASS extension filters, switches, updates, consent, links, folders, registries, provider scripts and narrow windows",
  );
}

try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter} from 'react-router';import {ExtensionsRoute} from './renderer/src/routes/extensions';
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter><ExtensionsRoute/></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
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
  if (code) throw Error("Extensions UI test failed.");
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
