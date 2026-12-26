import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  scratch = await mkdtemp(join(nova, "node_modules/.plugin-ui-"));
try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClientProvider,useQueryClient} from '@tanstack/react-query';import {createQueryClient} from './renderer/src/lib/query-client';import {MemoryRouter,useNavigate} from 'react-router';import {PluginsRoute} from './renderer/src/routes/plugins';function Probe(){fixture.cache=useQueryClient();fixture.navigate=useNavigate();return <PluginsRoute/>;}createRoot(document.getElementById('root')).render(<QueryClientProvider client={createQueryClient()}><MemoryRouter><Probe/></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    tsconfig: join(nova, "renderer/tsconfig.json"),
    bundle: true,
    format: "iife",
    outfile: join(scratch, "fixture.js"),
    plugins: [
      {
        name: "bridge",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "bridge",
            namespace: "fixture",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const bridge=window.fixtureBridge;",
            loader: "js",
          }));
        },
      },
    ],
  });
  const css = (await readdir(join(nova, "dist-renderer/assets"))).find(
    (n) => n.startsWith("theme-") && n.endsWith(".css"),
  );
  const fixtureImage =
    "data:image/png;base64," +
    (await readFile(join(nova, "build/icon.png"))).toString("base64");
  const newsFixture = process.env.VESTRA_NEWS_UI_DATA
    ? JSON.parse(await readFile(process.env.VESTRA_NEWS_UI_DATA, "utf8"))
    : {
        items: Array.from({ length: 30 }, (_, i) => ({
          id: "story-" + i,
          title:
            i === 0
              ? "A new season begins: the stories shaping anime this week"
              : "Anime news story " + (i + 1),
          description:
            "Trailers, release dates and fresh announcements from across the world of anime.",
          badge: "Anime News Network",
          publishedAt: "2026-12-12T08:00:00.000Z",
          url: "https://www.animenewsnetwork.com/news/fixture/" + i,
        })),
        images: {},
      };
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head><link rel="stylesheet" href="${pathToFileURL(join(nova, "dist-renderer/assets", css)).href}"></head><body><div id="root"></div><script>window.newsFixture=${JSON.stringify(newsFixture).replaceAll("<", "\\u003c")};window.fixture={enabled:true,count:0,urls:[],previews:[]};const panel=()=>({title:'Anime News',description:'The latest headlines from Anime News Network.',layout:fixture.news?'news':'list',items:fixture.empty?[]:fixture.news?newsFixture.items:[{id:'one',title:'<img src=x onerror=alert(1)>',description:'Plain feed text',url:'https://www.animenewsnetwork.com/news/fixture'}],actions:fixture.news?[]:[{id:'increment',label:'Increment '+fixture.count}],emptyMessage:'No news available.'});window.fixtureBridge={plugins:{preview:async(id,panel,item)=>{fixture.previews.push(item);if(item===newsFixture.items[1]?.id)return null;return newsFixture.images[item]??${JSON.stringify(fixtureImage)};},list:async()=>{if(fixture.listFailure)throw Error('Plugin listing unavailable');const titleOnly=fixture.titleOnly?[{id:'trailers',name:'Trailers',panels:[{id:'t',title:'Trailer',context:'anilist-anime'}]}]:[];return fixture.enabled?[...titleOnly,{id:'news',name:'Anime News',panels:[{id:'latest',title:'Latest'}]}]:titleOnly;},panel:async()=>{if(fixture.panelFailure)throw Error('Source offline');if(fixture.hold)await new Promise(resolve=>fixture.release=resolve);return panel();},action:async()=>{if(fixture.actionFailure)throw Error('Action refused');fixture.count++;return panel();}},shell:{openExternal:async url=>fixture.urls.push(url)}};</script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');app.whenReady().then(async()=>{let win;try{win=new BrowserWindow({show:false,width:1280,height:900,webPreferences:{offscreen:true,contextIsolation:false,nodeIntegration:false}});const run=s=>win.webContents.executeJavaScript(s);const until=async s=>{for(let i=0;i<250;i++){if(await run('Boolean('+s+')'))return;await new Promise(r=>setTimeout(r,20));}throw Error('UI did not reach '+s);};const click=label=>run('Array.from(document.querySelectorAll("button")).find(b=>(b.getAttribute("aria-label")??b.textContent).trim()==='+JSON.stringify(label)+').click()');await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});await until('document.querySelector("li")');assert.equal(await run('document.querySelectorAll("li img").length'),0);assert.equal(await run('document.querySelector("li h3").textContent'),'<img src=x onerror=alert(1)>');await click('Open <img src=x onerror=alert(1)> in your browser');await until('fixture.urls.length===1');await click('Increment 0');await until('fixture.count===1 && document.body.textContent.includes("Increment 1")');await run('fixture.actionFailure=true');await click('Increment 1');await until('document.body.textContent.includes("Action refused")');await run('fixture.actionFailure=false;fixture.panelFailure=true');await click('Refresh panel');await until('document.body.textContent.includes("Source offline")');await run('fixture.panelFailure=false');await click('Try again');await until('document.querySelector("li")');await run('fixture.empty=true');await click('Refresh panel');await until('document.body.textContent.includes("No news available.")');await run('fixture.empty=false;fixture.hold=true');await click('Refresh panel');await until('document.querySelector("button.cine-tool[disabled] .animate-spin")');await run('fixture.hold=false;fixture.release()');await until('document.querySelector("li")');for(const width of [1280,700,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,100));assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true,'Overflow '+width);}await run('fixture.enabled=false;fixture.cache.invalidateQueries({queryKey:["plugins"]})');await until('document.body.textContent.includes("No plugins turned on")');await run('fixture.listFailure=true;fixture.cache.invalidateQueries({queryKey:["plugins"]})');await until('document.body.textContent.includes("Plugin listing unavailable")');await run('fixture.listFailure=false');await click('Try again');await until('document.body.textContent.includes("No plugins turned on")');await run('fixture.titleOnly=true;fixture.cache.invalidateQueries({queryKey:["plugins"]})');await until('document.body.textContent.includes("Your plugins work on title pages") && document.body.textContent.includes("Trailers")');await run('fixture.navigate("/plugins?plugin=trailers")');await until('document.body.textContent.includes("Trailers works on a title")');assert.equal(await run('Boolean(document.querySelector(".plugin-panel"))'),false,'A title panel must not open without a title');await run('fixture.navigate("/plugins");fixture.enabled=true;fixture.news=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.cache.invalidateQueries({queryKey:["plugin-panel"]})');await until('document.querySelectorAll("article").length===30');win.setContentSize(1280,1000);await run('scrollTo(0,0)');await until('document.querySelector("article img")?.complete && document.querySelector("article img")?.naturalWidth>0');assert.equal(await run('fixture.previews.length<30'),true,'Below-fold previews must be lazy');assert.equal(await run('document.querySelectorAll("article")[1].querySelector("img")===null'),true,'Missing image uses fallback');await run('document.querySelector("article button").click()');await until('fixture.urls.length===2');for(const mode of ['dark','light'])for(const width of [1440,768,375,320]){win.setContentSize(width,1000);await run('document.documentElement.dataset.colorMode='+JSON.stringify(mode));await new Promise(r=>setTimeout(r,100));assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true,'News overflow '+width+' '+mode);}win.setContentSize(1440,1100);await run('document.documentElement.dataset.colorMode="dark";scrollTo(0,0)');await new Promise(r=>setTimeout(r,250));if(${JSON.stringify(process.env.VESTRA_PLUGIN_SCREENSHOT ?? null)})require('node:fs').writeFileSync(${JSON.stringify(process.env.VESTRA_PLUGIN_SCREENSHOT ?? null)},(await win.webContents.capturePage()).toPNG());console.log('PASS news UI: featured story, lazy images, missing-image fallback, publisher links, 320–1440px and light/dark');console.log('PASS plugin UI: escaped text, actions, links, refresh/loading/empty/error/retry, title-only plugins, disable and responsive layout');win.destroy();app.exit(0);}catch(e){console.error(e);win?.destroy();app.exit(1);}});`,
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
      reject(Error("Plugin UI test timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error("Plugin UI failed: " + code));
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
