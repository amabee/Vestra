import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, copyFile, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  scratch = await mkdtemp(join(nova, "node_modules/.plugin-runtime-"));
try {
  await build({
    stdin: {
      contents: `export * from './electron/extensions';export {saveInstalled,getInstalled} from "@vestra/extension-host/store";export {buildInstallRecord} from "@vestra/extension-host/install";export {resolveDataDir,getDriver} from './electron/services';export {getSettings,saveSettings} from '@vestra/storage';export {NativePluginRegistry,extensionManifestSchema} from '@vestra/extension-host';`,
      resolveDir: nova,
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["electron"],
    outfile: join(scratch, "manager.cjs"),
    define: { "import.meta.url": "__bundleURL" },
    banner: {
      js: 'const __bundleURL=require("node:url").pathToFileURL(__filename).href;',
    },
  });
  for (const name of ["extension-worker.js", "emscripten-module.wasm"])
    await copyFile(join(nova, "dist-electron", name), join(scratch, name));
  const source = `export function activate({host}){let count=0;async function view(){const library=host.readLibrary?await host.readLibrary():[];const progress=host.readProgress?await host.readProgress():{};return {title:"Worker plugin",items:[{id:"state",title:library.length+" / "+Object.keys(progress).length+" / "+count}],actions:[{id:"increment",label:"Increment"}]};}return {getPanel:view,async runAction(){count++;return view();},onEvent(){count+=10;}};}`;
  const legacy = {
    id: "vestra-anime-news",
    name: "Anime News",
    version: "1.0.0",
    sdkVersion: "1.8.0",
    main: "index.js",
    role: "plugin",
    kinds: [],
    permissions: ["network"],
    hosts: ["www.animenewsnetwork.com"],
    author: "Vestra contributors",
    homepage: "https://www.animenewsnetwork.com",
    description:
      "Read the latest anime news from Anime News Network in Vestra. Requires Nova native plugin support (SDK 1.8+).",
    plugin: {
      panels: [{ id: "latest", title: "Latest anime news", actions: [] }],
      events: [],
    },
  };
  const legacySource =
    '// extensions/anime-news/src/source.js\nvar ORIGIN = "https://www.animenewsnetwork.com";\nvar FEED = ORIGIN + "/news/rss.xml?ann-edition=us";\nfunction decode(s) {\n  return String(s).replace(/&(#x[0-9a-f]+|#\\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => {\n    const named = { amp: "&", lt: "<", gt: ">", quot: \'"\', apos: "\'", nbsp: " " };\n    if (key[0] !== "#") return named[key.toLowerCase()] ?? _;\n    const code = key[1]?.toLowerCase() === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);\n    return code > 0 && code <= 1114111 && !(code >= 55296 && code <= 57343) ? String.fromCodePoint(code) : "\\uFFFD";\n  });\n}\nfunction text(value, limit) {\n  return decode(String(value).replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, "$1").replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script>/gi, "").replace(/<style\\b[^>]*>[\\s\\S]*?<\\/style>/gi, "").replace(/<[^>]*>/g, " ")).replace(/\\s+/g, " ").trim().slice(0, limit);\n}\nfunction field(item, name) {\n  return new RegExp("<" + name + "(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)</" + name + ">", "i").exec(item)?.[1] ?? "";\n}\nfunction hash(value) {\n  let n = 2166136261;\n  for (let i = 0; i < value.length; i++) {\n    n ^= value.charCodeAt(i);\n    n = Math.imul(n, 16777619);\n  }\n  return (n >>> 0).toString(36);\n}\nfunction activate({ host }) {\n  return { async getPanel(panelId) {\n    if (panelId !== "latest") throw Error("Unknown Anime News panel.");\n    if (!host.fetch) throw Error("Anime News needs permission to connect to Anime News Network.");\n    const response = await host.fetch({ url: FEED, headers: { Accept: "application/rss+xml, application/xml, text/xml" } });\n    if (response.status !== 200) throw Error("Anime News Network returned HTTP " + response.status + ". Try again later.");\n    const body = String(response.body ?? "");\n    if (body.length > 1048576) throw Error("The news feed is too large.");\n    if (!/<rss\\b/i.test(body) || /<!ENTITY\\b/i.test(body)) throw Error("Anime News Network returned an invalid RSS feed.");\n    const items = [], seen = /* @__PURE__ */ new Set();\n    let scanned = 0;\n    for (const match of body.matchAll(/<item(?:\\s[^>]*)?>([\\s\\S]*?)<\\/item>/gi)) {\n      if (++scanned > 200 || items.length >= 30) break;\n      const item = match[1], title = text(field(item, "title"), 300), raw = text(field(item, "link"), 2048);\n      const url = raw.startsWith("/") && !raw.startsWith("//") ? ORIGIN + raw : raw;\n      if (!title || !/^https:\\/\\/www\\.animenewsnetwork\\.com\\/[^\\s]*$/.test(url) || seen.has(url)) continue;\n      seen.add(url);\n      const time = Date.parse(text(field(item, "pubDate"), 100));\n      items.push({ id: "news-" + hash(url), title, url, description: text(field(item, "description"), 1e3), ...Number.isFinite(time) ? { publishedAt: new Date(time).toISOString() } : {}, badge: "Anime News Network" });\n    }\n    if (scanned && !items.length) throw Error("The news feed contains no usable article links.");\n    return { title: "Anime News", description: "Latest headlines from Anime News Network. Open an article to read it on the publisher\\u2019s website.", items, actions: [], emptyMessage: "No news articles are available yet. Refresh to check again." };\n  } };\n}\nexport {\n  activate\n};\n';
  // This is the exact 1.1.0 payload also present in the v0.2.20 release.
  const previousNewsSource = await readFile(
    join(nova, "scripts/fixtures/anime-news-1.1.0.txt"),
    "utf8",
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `const {app}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.whenReady().then(async()=>{const m=require('./manager.cjs');try{const driver=m.getDriver();const settings=await m.getSettings(driver);await m.saveSettings(driver,{...settings,extensions:{...settings.extensions,secureMode:false}});const manifest=m.extensionManifestSchema.parse({id:'native-test',name:'Worker test',version:'1.0.0',sdkVersion:'1.8.0',main:'index.js',role:'plugin',permissions:['library:read','progress:read'],plugin:{panels:[{id:'main',title:'Main',actions:[{id:'increment',label:'Increment'}]}],events:['app:ready']}});const grant={extensionId:manifest.id,granted:manifest.permissions,allowedHosts:[],grantedForVersion:'1.0.0',grantedAt:new Date().toISOString()};const methods=await m.loadExtension({extensionId:manifest.id,source:${JSON.stringify(source)},grant,role:'plugin',pluginEvents:true,pluginActions:true});const registry=new m.NativePluginRegistry(m.callExtension,id=>m.listLoadedExtensions().includes(id));registry.attach({id:manifest.id,name:manifest.name,manifest,grant,type:'plugin',enabled:true},methods);await registry.emit('app:ready');assert.equal((await registry.getPanel(manifest.id,'main')).items[0].title,'0 / 0 / 10');assert.equal((await registry.runAction(manifest.id,'main','increment')).items[0].title,'0 / 0 / 11');await m.saveSettings(driver,{...settings,extensions:{...settings.extensions,secureMode:true}});await assert.rejects(()=>registry.getPanel(manifest.id,'main'),/Secure Mode/);await m.unloadExtension(manifest.id);assert.equal(registry.list().length,0);await assert.rejects(()=>registry.getPanel(manifest.id,'main'),/disabled/);console.log('PASS real utility worker: plugin panels/actions/hooks, permissioned library/progress relay, Secure Mode and unload');const old=m.extensionManifestSchema.parse(${JSON.stringify(legacy)});
const candidate={id:old.id,name:old.name,version:old.version,type:'plugin',manifestURI:'old-install/manifest.json',payloadURI:'old-install/index.js',registryUrl:'local:unpacked'};
const prior=m.buildInstallRecord({candidate,manifest:old,requested:old.permissions,hosts:old.hosts,pinned:false,warnings:[]},old.permissions,${JSON.stringify(legacySource)});
await m.saveInstalled(driver,{...prior.record,enabled:false},prior.source);
await m.loadInstalledExtensions(m.resolveDataDir(),${JSON.stringify(resolve(nova, "../../extensions"))});
assert.equal((await m.getInstalled(driver,old.id)).version,'1.0.0');
const denied=m.buildInstallRecord({candidate,manifest:old,requested:old.permissions,hosts:old.hosts,pinned:false,warnings:[]},[],prior.source);
await m.saveInstalled(driver,denied.record,prior.source);
await m.loadInstalledExtensions(m.resolveDataDir(),${JSON.stringify(resolve(nova, "../../extensions"))});
assert.equal((await m.getInstalled(driver,old.id)).version,'1.0.0');
await m.saveInstalled(driver,prior.record,prior.source);
const upgraded=await m.loadInstalledExtensions(m.resolveDataDir(),${JSON.stringify(resolve(nova, "../../extensions"))});
assert(upgraded.methods[old.id].includes('getPreview'));
const saved=await m.getInstalled(driver,old.id);
assert.equal(saved.version,'1.1.1');
assert.equal(saved.installedAt,prior.record.installedAt);
assert.deepEqual(saved.grant.allowedHosts,prior.record.grant.allowedHosts);
const previous=m.extensionManifestSchema.parse({...old,version:'1.1.0',sdkVersion:'1.9.0',plugin:{...old.plugin,panels:[{...old.plugin.panels[0],previews:true}]}});
const known=m.buildInstallRecord({candidate:{...candidate,version:previous.version},manifest:previous,requested:previous.permissions,hosts:previous.hosts,pinned:false,warnings:[]},previous.permissions,${JSON.stringify(previousNewsSource)});
const custom=m.buildInstallRecord({candidate:{...candidate,version:previous.version},manifest:previous,requested:previous.permissions,hosts:previous.hosts,pinned:false,warnings:[]},previous.permissions,known.source+'\\n// locally modified');
await m.saveInstalled(driver,custom.record,custom.source);
await m.loadInstalledExtensions(m.resolveDataDir(),${JSON.stringify(resolve(nova, "../../extensions"))});
assert.equal((await m.getInstalled(driver,old.id)).version,'1.1.0');
await m.saveInstalled(driver,known.record,known.source);
await m.loadInstalledExtensions(m.resolveDataDir(),${JSON.stringify(resolve(nova, "../../extensions"))});
assert.equal((await m.getInstalled(driver,old.id)).version,'1.1.1');
console.log('PASS installed Anime News upgrades offline, with disabled installs and declined permissions preserved');
m.stopExtensionWorker();app.exit(0);}catch(error){console.error(error);m.stopExtensionWorker();app.exit(1);}});`,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    const child = spawn(
      createRequire(import.meta.url)("electron"),
      [join(scratch, "runner.cjs")],
      { env, windowsHide: true, stdio: "inherit" },
    );
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Plugin worker test timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error("Plugin runtime failed: " + code));
    });
  });
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
