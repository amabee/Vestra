import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const scratch = await mkdtemp(join(nova, "node_modules/.reader-ui-"));
// Synthetic local PNG: no provider traffic, real decoding and real scroll geometry.
function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}
function chunk(type, bytes) {
  const name = Buffer.from(type),
    length = Buffer.alloc(4),
    crc = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, bytes])));
  return Buffer.concat([length, name, bytes, crc]);
}
const width = 256,
  height = 1024,
  header = Buffer.alloc(13);
header.writeUInt32BE(width);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 2;
const pixels = Buffer.alloc((width * 3 + 1) * height);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const offset = y * (width * 3 + 1) + 1 + x * 3;
    pixels[offset] = 40 + Math.floor(y / 128) * 20;
    pixels[offset + 1] = 90;
    pixels[offset + 2] = 120;
  }
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(pixels)),
  chunk("IEND", Buffer.alloc(0)),
]);
try {
  await build({
    stdin: {
      contents: `
      import {DEFAULT_SETTINGS} from '@vestra/types';window.readerFixture.defaults=structuredClone(DEFAULT_SETTINGS);
      import {createQueryClient} from './renderer/src/lib/query-client';import {onlineManager} from '@tanstack/react-query';onlineManager.setOnline(false);
      import React, { StrictMode, useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
      import { BookReader, MangaRoute } from './renderer/src/routes/manga';
      import { MemoryRouter, useNavigate } from 'react-router';
      import {QuickSearch} from './renderer/src/components/search/quick-search';
        import { seriesOptionsKey } from './renderer/src/lib/manga-reader';
      {const none=async()=>[],defaults={
          anime:{sources:none,snapshots:none},manga:{sources:none,recent:async()=>({entries:[]}),bookmarks:none,discover:async()=>({items:[]}),image:async()=>""},
          screen:{sources:none,browse:async()=>({items:[]})},media:{search:async()=>({groups:[]})},playlists:{list:none},watchlist:{list:none},history:{list:none},progress:{all:async()=>({})},library:{files:none},continueShelf:{list:async()=>({})}};
          for(const [name,calls] of Object.entries(defaults))window.readerFixture.bridge[name]={...calls,...window.readerFixture.bridge[name]};}
        
      const f = window.readerFixture;
      localStorage.setItem(seriesOptionsKey('fixture','a'), JSON.stringify({layout:'webtoon'}));
      function Fixture() {
        f.navigate = useNavigate();f.cache=useQueryClient();
        const [book, choose] = useState(location.search.includes('details=1')?'__library__':'a'); f.choose = choose;
        if(book==='__library__') return <main style={{height:'100vh',overflowY:'auto'}}><MangaRoute /><QuickSearch/></main>;
        return <BookReader key={book} provider="fixture" book={{id:book,title:'Fixture '+book}} onBack={() => { f.exited = true; }} />;
      }
      createRoot(document.getElementById('root')).render(<StrictMode><QueryClientProvider client={createQueryClient()}><MemoryRouter initialEntries={[location.search.includes("details=1")?"/?source=fixture&book=result-0&title=A%20Quiet%20Journey":"/"]}><Fixture /></MemoryRouter></QueryClientProvider></StrictMode>);
    `,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    jsx: "automatic",
    format: "iife",
    platform: "browser",
    outfile: join(scratch, "fixture.js"),
    tsconfig: join(nova, "renderer/tsconfig.json"),
    plugins: [
      {
        name: "fixture-bridge",
        setup(build) {
          build.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "bridge",
            namespace: "fixture",
          }));
          build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const bridge = window.readerFixture.bridge;",
            loader: "js",
          }));
        },
      },
    ],
  });
  const cssNames = (await readdir(join(nova, "dist-renderer/assets")))
    .filter((name) => name.endsWith(".css"))
    .sort(
      (a, b) => Number(b.startsWith("theme")) - Number(a.startsWith("theme")),
    );
  if (!cssNames.length)
    throw new Error("Build the renderer before this UI fixture.");
  const css = (
    await Promise.all(
      cssNames.map((name) =>
        readFile(join(nova, "dist-renderer/assets", name), "utf8"),
      ),
    )
  ).join("\n");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra-dark"><head><style>${css}</style></head><body style="margin:0;height:100vh"><div id="root"></div><script>
    window.readerFixture = { calls: [], saves: [], fail: true, exited:false, bridge: {plugins:{list:async()=>[{id:'vestra-manga-credits',panels:[{id:'staff',title:'Manga credits',context:'anilist-manga'}]},{id:'vestra-voice-cast',panels:[{id:'cast',title:'Voice cast',context:'anilist-anime'}]}],panel:async(id,panel,animeId,mangaId)=>{readerFixture.toolRequest={id,panel,animeId,mangaId};return {title:'Manga credits',items:[{id:'creator',title:'Fixture Artist'}],actions:[]};}},continueShelf:{list:async()=>structuredClone(readerFixture.dismissed??{}),dismiss:async target=>{if(readerFixture.dismissFailure)throw Error('Fixture dismissal failed');readerFixture.dismissed??={};readerFixture.dismissed[JSON.stringify(target.kind==='anime'?['anime',target.ref.source+':anime:'+target.ref.sourceId]:['manga',target.source,target.book])]=Date.now();return structuredClone(readerFixture.dismissed);},restore:async target=>{delete readerFixture.dismissed[JSON.stringify(target.kind==='anime'?['anime',target.ref.source+':anime:'+target.ref.sourceId]:['manga',target.source,target.book])];return structuredClone(readerFixture.dismissed);}}, settings:{get:async()=>{if(readerFixture.settingsFail)throw Error("Fixture settings unavailable");return structuredClone(window.readerFixture.defaults);}}, window:{setFullscreen:async value=>{(readerFixture.fullscreen??=[]).push(value);return value},isFullscreen:async()=>readerFixture.fullscreen?.at(-1)??false}, manga: {
      bookmarks: async () => window.readerFixture.saved??[],
      bookmark: async (kind,source,id,saved) => {const f=window.readerFixture;f.saved??=[];f.saved=f.saved.filter(entry=>!(entry.kind===kind&&entry.source===source&&entry.book.id===id));if(saved)f.saved.push({kind,source,book:{id,title:kind==='catalogue'?(id==='102'?'Popular Korean Tale':'Popular Adventure'):'A Quiet Journey',cover:kind==='catalogue'?'catalogue-'+id:'fixture-cover-0'},savedAt:'2026-10-30T00:00:00Z'});},
      book: async (_p,id,title) => ({id,title:title||'A Quiet Journey',cover:'fixture-cover-0'}),
      resolve: async (provider,selection) => {
        const f=window.readerFixture;f.resolutions??=[];f.resolutions.push({provider,selection});
        if(f.resolveFailure) throw new Error('Source matching unavailable');
        if(f.resolveEmpty)return null;
        return {id:selection.kind==='catalogue'?provider+'-catalogue-'+selection.id:(selection.source===provider?selection.id:provider+'-cross-source'),title:selection.kind==='catalogue'?(selection.id===102?'Popular Korean Tale':'Popular Adventure'):(selection.title||'A Quiet Journey'),cover:provider+'-details-cover'};
      },
      info: async () => ({id:101,title:'A Quiet Journey',cover:'catalogue-info',genres:['Action','Fantasy'],origin:'JP',status:'RELEASING',score:85,description:'A catalogue synopsis supplied by the metadata service.',chapters:2,volumes:1,year:2025,titles:['A Quiet Journey']}),
      details: async (id) => ({id,title:id===102?'Popular Korean Tale':'Popular Adventure',cover:'catalogue-'+id,genres:['Action','Fantasy'],origin:id===102?'KR':'JP',status:'FINISHED',score:85,description:'A catalogue synopsis supplied by the metadata service.',chapters:2,volumes:1,year:2025,titles:['Popular Adventure']}),
      catalogueCover: async (id) => 'catalogue-refreshed-'+id,
      discover: async (filters) => {
        const f=window.readerFixture;f.discoveries??=[];f.discoveries.push(filters);
        return {genres:['Action','Fantasy'],page:filters.page,hasNextPage:filters.page<3,stale:false,items:[{id:filters.origin==='KR'?102:101,title:filters.origin==='KR'?'Popular Korean Tale':'Popular Adventure',cover:'catalogue-'+(filters.origin==='KR'?102:101),genres:filters.genre?[filters.genre]:['Action','Fantasy'],origin:filters.origin==='all'?'JP':filters.origin,status:filters.status==='all'?'RELEASING':filters.status,score:85}]};
      },
      cover: async (_provider,id,refresh) => {
        if(id==='recent-b')return {id,title:'City of Lanterns',cover:'cover-backfilled'};
        if(id==='recent-c'&&refresh)return {id,title:'After the Rain',cover:'cover-refreshed'};
        if(id==='result-3'&&refresh)return {id,title:'After the Rain',cover:'cover-search-refreshed'};
        return {id,title:'City of Lanterns'};
      },
      sources: async () => [{id:'fixture',name:'Manga source'},{id:'second',name:'Second source'}],
      searchPage: async(provider,query,page)=>{readerFixture.pageCalls??=[];readerFixture.pageCalls.push({provider,query,page});if(query==='infinite'){return {page,hasMore:page<3,items:Array.from({length:24},(_,index)=>({id:'page-'+page+'-'+index,title:'Paged Fixture '+page+' '+index}))};}return {page,hasMore:false,items:await readerFixture.bridge.manga.search(provider,query)};},
      search: async (provider,query) => { const f=window.readerFixture; f.searches??=[]; f.searches.push({provider,query});if(f.failedSource===provider)throw Error('Fixture source unavailable');if(f.slowSource===provider)await new Promise(resolve=>f.releaseSearch=resolve); if(query==='none')return []; return Array.from({length:9},(_,index)=>({id:'result-'+index,title:['A Quiet Journey','The Last Horizon','City of Lanterns','After the Rain','Moonlit Garden','A New Beginning','Paper Worlds','Beyond the Clouds','Small Adventures'][index],...(index===2?{}:{cover:provider+'-cover-'+index})})); },
      recent: async () => ({entries:[{book:{id:'recent-a',title:'A Quiet Journey',cover:'cover-recent'},progress:{chapterId:'one',page:13,updatedAt:'2026-10-29T16:00:00Z'}},{book:{id:'recent-b',title:'City of Lanterns'},progress:{chapterId:'one',page:3,updatedAt:'2026-10-29T12:00:00Z'}},{book:{id:'recent-c',title:'After the Rain',cover:'cover-broken'},progress:{chapterId:'one',page:0,updatedAt:'2026-10-28T16:00:00Z'}}],unreadable:0,truncated:false}),
      downloadChapter: async input => {readerFixture.chapterDownload=input;if(readerFixture.failDownload)throw Error("Fixture download failed");},
      chapters: async (provider,book) => {const f=window.readerFixture;f.chapterCalls??=[];f.chapterCalls.push({provider,book}); if(f.chapterFailure)throw new Error("Chapter failure"); if(f.chapterEmpty)return [];return [{id:'one',title:'Chapter 1',chapter:'1',index:0},{id:'two',title:'Chapter 2',chapter:'2',index:1}];},
      progress: async (_p,b) => readerFixture.progressFailure ? Promise.reject(new Error('Saved progress unavailable')) : readerFixture.progressOverride ?? (b==='recent-a'?{chapterId:'one',page:13,updatedAt:'2026-10-29T16:00:00Z'}:null),
      pages: async (_p,_b,c) => {const f=readerFixture;f.pageLoads=(f.pageLoads??0)+1;if(f.pageFailure)throw Error("Error invoking remote method 'manga:pages': Error: getPages() failed: AsuraScans has locked this chapter for early access.");if(f.pageEmpty)return [];if(f.holdPages)await new Promise(resolve=>f.releasePages=resolve);const prefix=f.expirePages?((f.pageGeneration=(f.pageGeneration??0)+1)===1?'expired-':'fresh-'):'';return Array.from({length:40},(_,index)=>({handle:prefix+c+'-'+index,index}));},
      image: async (handle) => { const f=window.readerFixture; f.calls.push(handle);if(handle.startsWith('expired-'))throw new Error('Page image HTTP 403.'); if(handle==='cover-broken'||handle==='fixture-cover-3')return 'data:image/png;base64,AAE='; if(f.slow===handle) await new Promise(resolve=>{f.releaseSlow=resolve;}); if(f.fail && handle==='one-5') throw new Error('Fixture image failure'); return ${JSON.stringify("data:image/png;base64," + png.toString("base64"))}; },
      save: async (_p,b,c,page) => { window.readerFixture.saves.push({provider:_p,book:b,chapter:c,page}); },
    }}};
  </script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
    const {app,BrowserWindow}=require('electron');
    app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});
    const assert=require('node:assert/strict');
    app.disableHardwareAcceleration();
    app.whenReady().then(async()=>{
      // Offscreen and never shown: this fixture cannot take over the user's desktop.
      const win=new BrowserWindow({show:false,width:1100,height:850,webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true}});
      win.webContents.on('console-message',(event)=>{if(event.level==='error') console.error(event.message);});
      const run=(source)=>win.webContents.executeJavaScript(source).catch(error=>{console.error('Eval failed:',source);throw error;});
      const pause=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
      const until=async(source)=>{for(let n=0;n<160;n++){if(await run(source))return;await pause(50);}throw new Error('Timed out: '+source+'; '+(await run('document.body.innerText')).slice(0,1800));};
      const key=(value)=>run('window.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(value)+',bubbles:true,cancelable:true}))');
      const jump=(page)=>run('(()=>{const e=document.querySelector("input[aria-label^=Reading]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+page+');e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));})()');
      try {
        await win.loadURL(${JSON.stringify(pathToFileURL(join(scratch, "index.html")).href)});
        await until('window.readerFixture.saves.some(s=>s.page===0)');
        assert.ok(await run('window.readerFixture.calls.length < 12'),'vertical reader must not fetch the entire chapter');
        assert.equal(await run('document.querySelectorAll("[aria-label^=Vertical]").length'),1);
        console.log('PASS vertical initial load is bounded and saves the decoded visible page');
        await jump(6);
        await until('document.body.textContent.includes("Fixture image failure")');
        await pause(400);
        assert.equal(await run('window.readerFixture.saves.some(s=>s.page===5)'),false);
        assert.deepEqual(await run('(()=>{const r=document.querySelector("section[aria-label^=Manga]").getBoundingClientRect();return [r.top,r.left,r.right===innerWidth,r.bottom===innerHeight]})()'),[0,0,true,true]);
        assert.equal(await run('document.querySelectorAll("section[aria-label^=Manga] .cine-window button").length'),3);
        await run('window.readerFixture.fail=false;[...document.querySelectorAll("button")].find(e=>e.textContent==="Retry image").click()');
        await until('window.readerFixture.saves.some(s=>s.page===5)');
        console.log('PASS slider jumps, failed images do not advance progress, and retry resumes saving');
        await jump(15);
        await until('window.readerFixture.saves.some(s=>s.page===14)');
        await key('ArrowRight');
        await until('window.readerFixture.saves.some(s=>s.page===15)');
        await until('document.querySelector("[aria-label^=Vertical]").getAttribute("aria-busy")==="false"');
        await run('document.querySelector("[aria-label^=Vertical]").scrollBy({top:4200})');
        await until('window.readerFixture.saves.some(s=>s.page>15)');
        assert.ok(await run('document.querySelectorAll("img").length < 12'));
        console.log('PASS actual vertical scrolling tracks progress while releasing offscreen images');
        const beforeSpace=await run('document.querySelector("[aria-label^=Vertical]").scrollTop');
        await key(' ');
        await until('document.querySelector("[aria-label^=Vertical]").scrollTop > '+beforeSpace);
        await run('document.querySelector("[aria-label^=Vertical]").dispatchEvent(new WheelEvent("wheel",{deltaY:-100,ctrlKey:true,bubbles:true,cancelable:true}))');
        await until('Object.entries(localStorage).filter(([key])=>key.startsWith("vestra-manga-reader-v1")).some(([,value])=>JSON.parse(value).zoom===105)');
        await run('document.querySelector("[aria-label^=Vertical]").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
        await until('Object.entries(localStorage).filter(([key])=>key.startsWith("vestra-manga-reader-v1")).every(([,value])=>JSON.parse(value).zoom===100)');
        console.log('PASS Space scrolls the vertical canvas and wheel zoom/reset persists per series');
        await run('window.readerFixture.slow="one-29"');
        await jump(30);
        await until('typeof window.readerFixture.releaseSlow==="function"');
        await key(' ');
        await until('document.querySelector("[aria-label^=Vertical]").getAttribute("aria-busy")==="false"');
        await until('document.querySelector("[aria-label^=Vertical]").getBoundingClientRect().top-document.querySelectorAll("[data-page]")[29].getBoundingClientRect().top>100');
        await run('window.readerFixture.releaseSlow()');
        await until('document.querySelectorAll("[data-page]")[29].querySelector("img")?.complete');
        assert.ok(await run('document.querySelector("[aria-label^=Vertical]").getBoundingClientRect().top-document.querySelectorAll("[data-page]")[29].getBoundingClientRect().top>100'));
        console.log('PASS keyboard scrolling interrupts a pending image jump instead of snapping back');
        await key('f');
        await until('!!document.querySelector("button[aria-label^=Exit]") && !document.querySelector("section[aria-label^=Manga] .cine-window")');
        await key('Escape');
        await until('!!document.querySelector("button[aria-label=Fullscreen]")');
        assert.deepEqual(await run('window.readerFixture.fullscreen'),[true,false]);
        console.log('PASS F fills the screen and Escape returns to the window');
        await key('s');
        await until('document.querySelector("[data-player-panel][aria-label^=Reader]")');
        await key('Escape');
        await until('!document.querySelector("[data-player-panel][aria-label^=Reader]")');
        const clickPage=()=>run('(()=>{const e=document.querySelector("[data-reader-canvas]");e.dispatchEvent(new PointerEvent("pointerdown",{clientX:100,clientY:150,bubbles:true}));e.dispatchEvent(new MouseEvent("click",{detail:1,clientX:100,clientY:150,bubbles:true}));})()');
        const canvasHeight=await run('document.querySelector("[data-reader-canvas]").clientHeight');
        await clickPage();
        await until('document.querySelector("header").inert');
        await run('document.querySelector("section").dispatchEvent(new PointerEvent("pointermove",{bubbles:true}))');
        await pause(2600);
        assert.equal(await run('document.querySelector("header").inert'),true);
        assert.equal(await run('document.querySelector("[data-reader-canvas]").clientHeight'),canvasHeight);
        await clickPage();
        await until('!document.querySelector("header").inert');
        console.log('PASS page click hides/reveals controls without timers, pointer reveal or canvas resizing');
        assert.equal(await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Immersive reading").textContent'), '');
        assert.equal(await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Reader settings").textContent'), '');
        assert.ok(await run('(()=>{const r=document.querySelector("[data-reader-title]").getBoundingClientRect();return Math.abs(r.left+r.width/2-innerWidth/2)<2;})()'));
        assert.ok(await run('(()=>{const r=document.querySelector("[data-reader-pagination]").getBoundingClientRect();return Math.abs(r.left+r.width/2-innerWidth/2)<2;})()'));
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Choose chapter").click()');
        await until('document.querySelector("#reader-chapters")');
        assert.ok(await run('document.querySelector("#reader-chapters").getBoundingClientRect().bottom < document.querySelector("[data-reader-actions]").getBoundingClientRect().top'));
        if(process.env.VESTRA_READER_SCREENSHOT) require('node:fs').writeFileSync(process.env.VESTRA_READER_SCREENSHOT,(await win.webContents.capturePage()).toPNG());
        await key('Escape');
        console.log('PASS the reader fills the window with centered title/pagination, icon controls and an upward chapter menu');
        const savedBefore=await run('JSON.stringify(window.readerFixture.saves)');
        await run('(()=>{const e=document.querySelector("input[aria-label^=Reading]"),r=e.getBoundingClientRect();e.dispatchEvent(new PointerEvent("pointermove",{pointerType:"mouse",clientX:r.left+r.width/2,bubbles:true}));})()');
        await until('document.querySelector("[role=tooltip] img")?.complete');
        assert.ok(await run('document.querySelector("[role=tooltip]").textContent.includes("Page 21")'));
        assert.equal(await run('JSON.stringify(window.readerFixture.saves)'),savedBefore);
        await run('document.querySelector("input[aria-label^=Reading]").parentElement.dispatchEvent(new PointerEvent("pointerleave",{bubbles:false}))');
        console.log('PASS progress hover displays the requested page thumbnail without changing reading progress');
        await run('window.readerFixture.choose("b")');
        await until('document.body.textContent.includes("Fixture b") && !document.querySelector("[aria-label^=Vertical]")');
        await until('document.body.textContent.includes("Try Webtoon mode?")');
        await key('s');
        await until('document.querySelector("[data-player-panel][aria-label^=Reader]")');
        await run('window.readerFixture.settingsBefore=document.querySelector("[data-player-panel][aria-label^=Reader]");document.querySelector("input[aria-label$=zoom]").dispatchEvent(new KeyboardEvent("keydown",{key:"s",bubbles:true,cancelable:true}))');
        assert.equal(await run('!!document.querySelector("[data-player-panel][aria-label^=Reader]")'),true);
        const choose=(label)=>run('[...document.querySelectorAll("[data-player-panel] button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+').click()');
        const saved=(name)=>run('JSON.parse(localStorage.getItem('+JSON.stringify('vestra-manga-reader-v1:'+JSON.stringify(['fixture','b']))+'))['+JSON.stringify(name)+']');
        for (const [label,name,value] of [['Double page','layout','double'],['Right to left','direction','rtl'],['Whole page','fit','page']]) {
          await choose(label);await pause(100);
          assert.equal(await saved(name),value);
        }
        assert.equal(await run('getComputedStyle(document.querySelector("[data-reader-pagination]")).flexDirection'),'row-reverse');
        await key('Escape');
        await until('!document.querySelector("[data-player-panel][aria-label^=Reader]")');
        console.log('PASS layout, direction and fit choices apply and are remembered');
        await key('End');
        await until('[...document.querySelectorAll("[data-reader-pagination] button")].some(e=>e.textContent.trim()==="Next chapter")');
        await run('[...document.querySelectorAll("[data-reader-pagination] button")].find(e=>e.textContent.trim()==="Next chapter").click()');
        await until('document.querySelector("[data-reader-title]").nextElementSibling.textContent==="Chapter 2"');
        console.log('PASS the last page offers the next chapter');
        // Turning past the last page of the last chapter says so, and turns back.
        const end='document.querySelector("[data-reader-end]")';
        const endButton=(label)=>'[...document.querySelectorAll("[data-reader-end] button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+')';
        await key('End');
        assert.equal(await run('!!'+end),false);
        await key('ArrowLeft');await until(end);
        assert.match(await run(end+'.textContent'),/You have read the latest chapter/);
        assert.equal(await run('document.activeElement.textContent.startsWith("Back to ")'),true);
        await key('ArrowLeft');await pause(80);assert.equal(await run('!!'+end),true,'There is nowhere further to go');
        await key('ArrowRight');await until('!'+end);
        // From the first chapter the same turn leads on, but not while the key is held.
        await key('ArrowLeft');await until(end);await run(endButton('Choose chapter')+'.click()');await until('document.querySelector("#reader-chapters")');
        await run('[...document.querySelectorAll("#reader-chapters .player-row")][0].click()');
        await until('document.querySelector("[data-reader-title]").nextElementSibling.textContent==="Chapter 1" && document.querySelector(".reader-count")');
        await key('End');await key('ArrowLeft');await until(end);
        assert.match(await run(end+'.textContent'),/You finished Chapter 1Next is Chapter 2\\./);
        await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",repeat:true,bubbles:true,cancelable:true}))');await pause(80);
        assert.equal(await run('!!'+end),true);
        await key('ArrowLeft');await until('document.querySelector("[data-reader-title]").nextElementSibling.textContent==="Chapter 2"');
        console.log('PASS turning past the last page shows what comes next, then goes there');
        console.log('PASS tall images recommend Webtoon and editable settings retain their keys');
        await run('window.readerFixture.choose("a")');
        await until('document.querySelector("[aria-label^=Vertical]")');
        assert.equal(await run('!!document.querySelector("[data-strip] [data-reader-end]")'),true);
        console.log('PASS a second series keeps its own defaults and the first restores Webtoon mode');
        await run('window.readerFixture.choose("__library__")');
        await until('document.querySelector("[data-manga-library]")');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of A Quiet Journey" && e.complete && e.naturalWidth>0)');
        assert.equal(await run('[...document.querySelectorAll("section[aria-labelledby=manga-continue-heading] button")].filter(e=>e.getAttribute("aria-label")?.startsWith("Continue reading ")).length'),6);
        await until('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Continue reading After the Rain").textContent.includes("Cover could not load")');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of City of Lanterns" && e.complete && e.naturalWidth>0)');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Retry cover for After the Rain").click()');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of After the Rain" && e.complete && e.naturalWidth>0)');
        assert.equal(await run('!!document.querySelector("[data-reader-title]")'),false);
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="More for A Quiet Journey").click()');
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Remove A Quiet Journey from Continue")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Remove A Quiet Journey from Continue").click()');
        await until('[...document.querySelectorAll("button")].filter(e=>e.getAttribute("aria-label")==="Continue reading A Quiet Journey").length===1');
        assert.equal(await run('Object.keys(readerFixture.dismissed).length'),1);
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Undo").click()');
        await until('[...document.querySelectorAll("button")].filter(e=>e.getAttribute("aria-label")==="Continue reading A Quiet Journey").length===2');
        assert.equal(await run('Object.keys(readerFixture.dismissed).length'),0);
        console.log('PASS manga dismissal is scoped to the source edition and Undo restores it');
        console.log('PASS legacy shelf covers backfill automatically and failed covers retry without opening the reader');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Continue reading A Quiet Journey").click()');
        await until('document.querySelector("[data-reader-title]")?.textContent==="A Quiet Journey"');
        await until('document.querySelector("input[aria-label^=Reading]")?.value==="14"');
        assert.equal(await run('!!document.querySelector("[data-manga-details]")'),false);
        const pageLoads=await run('readerFixture.pageLoads');
        await key('s');
        await until('document.querySelector("[data-player-panel][aria-label^=Reader]")');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent==="Refresh chapter").click()');
        await until('readerFixture.pageLoads>'+pageLoads+' && document.querySelector("input[aria-label^=Reading]")?.value==="14"');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Manga")).click()');
        await until('document.querySelector("section[aria-labelledby=manga-continue-heading]")');
        await until('document.activeElement?.getAttribute("aria-label")==="Continue reading A Quiet Journey"');
        console.log('PASS one-click Continue Reading resumes the saved page, chapter refresh retains it and Back returns to the shelf');
        await run('window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"k",cancelable:true}))');
        await until('document.querySelector(".quick-search[open]")');
        await run('(()=>{const e=document.querySelector(".quick-search input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"quiet");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
        assert.equal(await run('document.querySelector(".quick-search-tabs [aria-pressed=true]").textContent'),"Manga");
        await until('[...document.querySelectorAll(".quick-search [role=option]")].at(-1)?.textContent.includes("quiet")');
        await run('document.querySelector(".quick-search input").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",bubbles:true,cancelable:true}))');
        await until('[...document.querySelectorAll(".quick-search [role=option]")].at(-1).getAttribute("aria-selected")==="true"');
        await run('document.querySelector(".quick-search input").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}))');
        await until('document.body.textContent.includes("Results for")');
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Details for A Quiet Journey")');
        assert.equal(await run('document.querySelectorAll("section[aria-labelledby=manga-continue-heading]").length'),0);
        await until('window.readerFixture.searches?.some(c=>c.provider==="fixture"&&c.query==="quiet") && window.readerFixture.searches?.some(c=>c.provider==="second"&&c.query==="quiet")');
        assert.equal(await run('document.querySelector("select[aria-label$=source]")'),null);
        await until('Array.from(document.querySelectorAll("section[aria-label$=results] button")).filter(b=>b.getAttribute("aria-label")?.startsWith("Details for")).length===18');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of A Quiet Journey" && e.complete && e.naturalWidth>0)');
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Retry cover for After the Rain")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Retry cover for After the Rain").click()');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of After the Rain" && e.complete && e.naturalWidth>0)');
        if(process.env.VESTRA_LIBRARY_SCREENSHOT) require('node:fs').writeFileSync(process.env.VESTRA_LIBRARY_SCREENSHOT,(await win.webContents.capturePage()).toPNG());
        await run('(()=>{const cover=[...document.querySelectorAll("[data-manga-cover]")].find(e=>e.getAttribute("aria-label")==="Details for A Quiet Journey");const main=cover.closest("main");main.scrollTop=240;readerFixture.cover=cover;readerFixture.libraryTop=main.scrollTop;cover.click();})()');
        assert.ok(await run('readerFixture.libraryTop>0'));
        await until('document.querySelector("[data-manga-details]")');
        const beforeDetails=await run('JSON.stringify(window.readerFixture.saves)');
        await until('document.querySelector("[data-manga-details]").textContent.includes("catalogue synopsis")');
        const toolsMenu='document.querySelector(".cine-menu[aria-label$=tools]")';
        await until('document.querySelector("button[aria-label$=tools]")');
        await run('document.querySelector("button[aria-label$=tools]").click()');
        await until(toolsMenu+'?.querySelector("button")');
        assert.deepEqual(await run('Array.from('+toolsMenu+'.querySelectorAll("button"), b=>b.textContent.trim())'), ["Manga credits"]);
        const detail=await run('document.querySelector("[data-manga-details]") && location.href');
        await run(toolsMenu+'.querySelector("button").click()');
        await until('document.querySelector("dialog:modal")?.textContent.includes("Fixture Artist")');
        assert.deepEqual(await run('readerFixture.toolRequest'),{id:"vestra-manga-credits",panel:"staff",animeId:undefined,mangaId:101});
        assert.equal(await run('location.href'),detail);
        await run('document.querySelector("dialog:modal").dispatchEvent(new Event("cancel",{cancelable:true}))');
        await until('!document.querySelector("dialog:modal")');
        await until('document.activeElement?.getAttribute("aria-label")==="Manga tools"');
        assert.equal(await run('!!document.querySelector("[data-reader-title]")'),false);
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Bookmark A Quiet Journey").click()');
        await until('window.readerFixture.saved?.some(entry=>entry.kind==="source"&&entry.book.id==="result-0")');
        assert.equal(await run('JSON.stringify(window.readerFixture.saves)'),beforeDetails);
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Remove bookmark for A Quiet Journey")');
        await pause(150);
        assert.equal(await run('(()=>{const r=document.querySelector(".manga-info__art").getBoundingClientRect();return Math.abs(r.width/r.height-2/3)<0.01})()'),true);
        if(process.env.VESTRA_DETAILS_SCREENSHOT) {
          for (const width of [1440,375]) {
            const shot=new BrowserWindow({show:false,width,height:1000,webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true}});
            await shot.loadURL('${pathToFileURL(join(scratch, "index.html")).href}?details=1');
            for(let count=0;count<100;count++) {
              if(await shot.webContents.executeJavaScript('!!document.querySelector(".manga-info__chapter") && !!document.querySelector(".manga-info__art img")?.naturalWidth')) break;
              await pause(50);
            }
            assert.equal(await shot.webContents.executeJavaScript('document.documentElement.scrollWidth<=window.innerWidth'),true);
            await pause(200);
            require('node:fs').writeFileSync(process.env.VESTRA_DETAILS_SCREENSHOT.replace('.png','-'+width+'.png'),(await shot.webContents.capturePage()).toPNG());
            shot.destroy();
          }
        }
        await run('readerFixture.failDownload=true;[...document.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")==="Download Chapter 2").click()');
        await until('document.body.textContent.includes("Fixture download failed")');
        await run('readerFixture.failDownload=false;[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Retry download").click()');
        await until('document.body.textContent.includes("Chapter saved.")');
        assert.equal(await run('readerFixture.chapterDownload.chapter'),'two');
        await run('[...document.querySelectorAll(".manga-info__chapter")].find(e=>e.getAttribute("aria-label")==="Open Chapter 2").click()');
        await until('document.querySelector("[data-reader-title]")?.nextElementSibling.textContent==="Chapter 2"');
        await until('document.querySelector("[data-reader-title]")?.textContent==="A Quiet Journey"');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Details")).click()');
        await until('document.querySelector("[data-manga-details]")');
        await run('[...document.querySelectorAll("[data-manga-details] button")].find(e=>e.textContent.trim()==="Manga").click()');
        await until('document.querySelector("[data-manga-library]") && !document.querySelector("[data-reader-title]")');
        await until('[...document.querySelectorAll("img")].some(e=>e.alt==="Cover of After the Rain" && e.complete && e.naturalWidth>0)');
        assert.equal(await run('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Retry cover for After the Rain" && e.parentElement.textContent.includes("Manga source"))'),false);
        assert.equal(await run('document.activeElement===readerFixture.cover'),true);
        assert.equal(await run('document.querySelector("main").scrollTop'),await run('readerFixture.libraryTop'));
        console.log('PASS Ctrl+K search, explicit chapter selection and Back restore the same cover and scroll position');
        console.log('PASS search cover retry updates cached cards and survives returning from the reader');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Clear manga search").click()');
        await until('document.querySelector("section[aria-labelledby=manga-continue-heading]")');
        console.log('PASS library search opens the reader and returns to a clean Continue Reading shelf');
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Details for Popular Adventure")');
        const selectFilter=(label,value)=>run('(()=>{const e=[...document.querySelectorAll("select")].find(e=>e.getAttribute("aria-label")==='+JSON.stringify(label)+');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await selectFilter('Manga origin','KR');
        await until('window.readerFixture.discoveries.at(-1).origin==="KR"');
        await selectFilter('Manga genre','Action');
        await until('window.readerFixture.discoveries.at(-1).genre==="Action"');
        await selectFilter('Manga publication status','FINISHED');
        await until('window.readerFixture.discoveries.at(-1).status==="FINISHED"');
        await selectFilter('Catalogue sort','score');
        await until('window.readerFixture.discoveries.at(-1).sort==="score"');
        await until('document.querySelector("[aria-label^=Discover]").textContent.includes("Top rated")');
        await run('[...document.querySelector("[aria-label^=Discover]").querySelectorAll("button")].find(e=>e.textContent.trim()==="Next").click()');
        await until('window.readerFixture.discoveries.at(-1).page===2');
        await selectFilter('Manga genre','Fantasy');
        await until('window.readerFixture.discoveries.at(-1).genre==="Fantasy" && window.readerFixture.discoveries.at(-1).page===1');
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Details for Popular Korean Tale")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Details for Popular Korean Tale").click()');
        await until('document.querySelector("[data-manga-details]")');
        await until('document.querySelector("[data-manga-details]").textContent.includes("Popular Korean Tale")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Bookmark Popular Korean Tale").click()');
        await until('window.readerFixture.saved?.some(entry=>entry.kind==="catalogue"&&entry.book.id==="102")');
        await until('[...document.querySelectorAll("button")].some(e=>e.textContent==="Read with Manga source")');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent==="Read with Manga source").click()');
        await until('window.readerFixture.chapterCalls.some(c=>c.provider==="fixture"&&c.book==="fixture-catalogue-102")');
        await until('document.querySelector("[data-reader-title]")');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Details")).click()');
        await until('document.querySelector(".manga-info__chapter")');
        assert.equal(await run('!!document.querySelector("[data-reader-title]")'),false);
        assert.equal(await run('[...document.querySelectorAll("button")].some(e=>e.textContent.trim().startsWith("Find in "))'),false);
        await selectFilter('Chapter order','newest');
        assert.equal(await run('document.querySelector(".manga-info__chapter").getAttribute("aria-label")'),'Open Chapter 2');
        await run('[...document.querySelectorAll("[data-manga-details] button")].find(e=>e.textContent.trim()==="Manga").click()');
        await until('[...document.querySelectorAll("button")].some(e=>e.textContent.trim().startsWith("Bookmarks"))');
        console.log('PASS catalogue details automatically resolve the selected source and load sortable chapters');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.trim().startsWith("Bookmarks")).click()');
        await until('document.querySelector("section[aria-label$=bookmarks]")');
        assert.ok(await run('document.body.textContent.includes("Popular Korean Tale") && document.body.textContent.includes("A Quiet Journey")'));
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Remove bookmark for A Quiet Journey").click()');
        await until('!window.readerFixture.saved.some(entry=>entry.kind==="source"&&entry.book.id==="result-0")');
        console.log('PASS source/catalogue details precede reading, bookmarks do not mark read, and the saved shelf removes bookmarks');


        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Discover").click()');
        assert.equal(await run('document.querySelector("select[aria-label$=source]")'),null);
        await until('[...document.querySelectorAll("button")].some(e=>e.getAttribute("aria-label")==="Details for Popular Adventure")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Details for Popular Adventure").click()');
        await until('[...document.querySelectorAll("button")].some(e=>e.textContent==="Read with Second source")');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent==="Read with Second source").click()');
        await until('window.readerFixture.chapterCalls.some(c=>c.provider==="second"&&c.book==="second-catalogue-101")');
        await until('document.querySelector("[data-reader-title]")');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Details")).click()');
        await until('document.querySelector(".manga-info__chapter")');
        assert.equal(await run('document.querySelector(".manga-info__provider").textContent'),'Second source');
        assert.equal(await run('document.querySelector("[data-manga-details] select[aria-label$=source]")'),null);
        await run('document.querySelector(".manga-info__chapter").click()');
        await until('document.querySelector("[data-reader-title]")?.textContent==="Popular Adventure"');
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Details")).click()');
        await until('document.querySelector("[data-manga-details]")');
        await run('[...document.querySelectorAll("[data-manga-details] button")].find(e=>e.textContent.trim()==="Manga").click()');
        await until('document.querySelector("form input[placeholder^=Search]")');
        assert.equal(await run('document.querySelector("select[aria-label$=source]")'),null);
        console.log('PASS unified catalogue checks all sources; choosing an edition preserves its chapters and reader');
        await run('window.readerFixture.navigate("/?source=second&catalogue=997")');
        await until('window.readerFixture.chapterCalls.some(c=>c.provider==="second"&&c.book==="second-catalogue-997")');
        await until('document.querySelector(".manga-info__chapter")');
        assert.equal(await run('document.querySelector(".manga-info__provider").textContent'),'Second source');
        await run('window.readerFixture.resolveFailure=true;window.readerFixture.navigate("/?source=second&catalogue=998")');
        await until('document.querySelector("[data-manga-details]").textContent.includes("Manga could not be matched")');
        assert.equal(await run('!!document.querySelector(".manga-info__chapter")'),false);
        await run('window.readerFixture.resolveFailure=false;[...document.querySelectorAll("button")].find(e=>e.textContent.includes("Retry matching")).click()');
        await until('document.querySelector(".manga-info__chapter")');
        await run('window.readerFixture.resolveEmpty=true;window.readerFixture.navigate("/?source=second&catalogue=999")');
        await until('document.querySelector("[data-manga-details]").textContent.includes("No matching manga in Second source")');
        assert.equal(await run('!!document.querySelector(".manga-info__chapter")'),false);
        console.log('PASS direct catalogue links preserve the selected provider; matching failures retry and unavailable titles have an honest empty state');
        await run('window.readerFixture.resolveEmpty=false;window.readerFixture.chapterFailure=true;window.readerFixture.navigate("/?source=second&catalogue=1001")');
        await until('document.querySelector("[data-manga-details]").textContent.includes("Chapters could not load")');
        await run('window.readerFixture.chapterFailure=false;[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Retry chapters").click()');
        await until('document.querySelectorAll(".manga-info__chapter").length===2');
        await run('window.readerFixture.chapterEmpty=true;window.readerFixture.navigate("/?source=second&catalogue=1002")');
        await until('document.querySelector("[data-manga-details]").textContent.includes("No chapters available")');
        await run('window.readerFixture.chapterEmpty=false;[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Refresh chapters").click()');
        await until('document.querySelectorAll(".manga-info__chapter").length===2');
        await run('(()=>{const e=document.querySelector("input[placeholder^=Find]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"2");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
        await until('document.querySelectorAll(".manga-info__chapter").length===1');
        assert.equal(await run('document.querySelector(".manga-info__chapter").getAttribute("aria-label")'),'Open Chapter 2');
        console.log('PASS chapter failures retry, empty lists refresh, and chapter search filters the available list');

        await run('readerFixture.navigate("/");readerFixture.failedSource="fixture";readerFixture.chapterEmpty=false');
        await until('document.querySelector("form input[placeholder^=Search]")');
        const searchAll=async title=>{await run('(()=>{const e=document.querySelector("form input[placeholder^=Search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(title)+');e.dispatchEvent(new Event("input",{bubbles:true}));})()');await run('document.querySelector("form input[placeholder^=Search]").closest("form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');};
        await searchAll('partial failure');
        await until('document.querySelector("section[aria-label$=results]")?.textContent.includes("Some results could not be loaded") && Array.from(document.querySelectorAll("section[aria-label$=results] button")).filter(b=>b.getAttribute("aria-label")?.startsWith("Details for")).length===9');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Details for A Quiet Journey").click()');
        await until('document.querySelector(".manga-info__provider")?.textContent==="Second source"');
        await until('document.querySelector(".manga-info__chapter")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Bookmark A Quiet Journey").click()');
        await until('readerFixture.saved.some(row=>row.source==="second"&&row.book.id==="result-0")');
        await run('document.querySelector(".manga-info__chapter").click()');
        await until('readerFixture.saves.some(row=>row.provider==="second"&&row.book==="result-0")');
        await run('readerFixture.navigate("/");readerFixture.failedSource=null;readerFixture.slowSource="fixture"');
        await until('document.querySelector("form input[placeholder^=Search]")');
        await searchAll('slow source');
        await until('typeof readerFixture.releaseSearch==="function" && Array.from(document.querySelectorAll("section[aria-label$=results] button")).filter(b=>b.getAttribute("aria-label")?.startsWith("Details for")).length===9');
        await run('readerFixture.oldSearch=readerFixture.releaseSearch;readerFixture.slowSource=null');
        await searchAll('new query');
        await until('readerFixture.searches.some(row=>row.query==="new query"&&row.provider==="second")');
        await run('readerFixture.oldSearch()');
        await until('document.querySelector("section[aria-label$=results]").textContent.includes("new query")');
        assert.equal(await run('document.querySelector("select[aria-label$=source]")'),null);
        console.log('PASS all-source manga search preserves duplicate IDs, shows partial failures and slow-source results, and retains selected-source bookmarks and progress');
        await searchAll('infinite');
        await until('readerFixture.pageCalls.some(row=>row.query==="infinite"&&row.page===1)');
        assert.equal(await run('!!document.querySelector("[aria-label$=status]")'),false);
        for(let page=2;page<=3;page++){for(let attempt=0;attempt<30;attempt++){if(await run('readerFixture.pageCalls.some(row=>row.query==="infinite"&&row.page==='+page+')'))break;await run('document.querySelector("[data-manga-search-sentinel]").scrollIntoView({block:"end"})');await pause(100);}await until('readerFixture.pageCalls.some(row=>row.query==="infinite"&&row.page==='+page+')');}
        await until('document.body.textContent.includes("144 loaded")');
        for(let count=0;count<5;count++)await run('document.querySelector("[data-manga-search-sentinel]").scrollIntoView({block:"end"})');
        await until('Array.from(document.querySelectorAll("section[aria-label$=results] button")).filter(b=>b.getAttribute("aria-label")?.startsWith("Details for")).length===144');
        console.log('PASS manga search scrolls beyond 18 results through all available pages without source badges');

        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Clear manga search").click()');
        await run('readerFixture.settingsFail=true;readerFixture.cache.resetQueries({queryKey:["settings"]})');
        await until('document.body.textContent.includes("Discovery settings could not be loaded")');
        await run('readerFixture.settingsFail=false;Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Retry settings").click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.getAttribute("aria-label")==="Details for Popular Adventure")');
        console.log('PASS manga discovery loads while Chromium is offline and settings errors have a visible retry');
        await run('readerFixture.progressFailure=true;readerFixture.navigate("/?source=fixture&book=progress-error&title=Saved%20progress&read=1")');
        await until('document.body.textContent.includes("Could not read saved progress")');
        const beforeProgressRetry=await run('readerFixture.saves.length');
        assert.equal(await run('!!document.querySelector("input[aria-label^=Reading]")'),false);
        await pause(100);assert.equal(await run('readerFixture.saves.length'),beforeProgressRetry);
        await run('readerFixture.progressFailure=false;[...document.querySelectorAll("button")].find(b=>b.textContent==="Retry saved progress").click()');
        await until('document.querySelector("input[aria-label^=Reading]")');
        await run('readerFixture.progressOverride={chapterId:"removed-chapter",page:8};readerFixture.navigate("/?source=fixture&book=removed-progress&title=Saved%20chapter&read=1")');
        await until('document.body.textContent.includes("saved chapter is no longer available")');
        const missingSaved=await run('readerFixture.saves.length');await pause(100);assert.equal(await run('readerFixture.saves.length'),missingSaved);
        await run('[...document.querySelectorAll("button")].find(b=>b.textContent==="Choose chapter").click()');
        await run('[...document.querySelectorAll("nav[aria-label=Chapters] button")].find(b=>b.textContent.includes("Chapter 2")).click()');
        await until('readerFixture.saves.some(row=>row.book==="removed-progress"&&row.chapter==="two")');
        console.log('PASS unreadable saved progress and removed chapters cannot silently reset the reader');
        await run('delete readerFixture.progressOverride;readerFixture.expirePages=true;readerFixture.pageGeneration=0;readerFixture.navigate("/?source=fixture&book=recent-a&bookSource=fixture&title=A%20Quiet%20Journey&read=1&resume=1")');
        await until('document.body.textContent.includes("HTTP 403")');
        await until('[...document.querySelectorAll("[role=alert] button")].some(b=>b.textContent.trim()==="Refresh chapter")');
        await run('[...document.querySelectorAll("[role=alert] button")].find(b=>b.textContent.trim()==="Refresh chapter").click()');
        await until('readerFixture.pageGeneration===2 && document.querySelector("input[aria-label^=Reading]")?.value==="14" && readerFixture.calls.includes("fresh-one-13")');
        await run('[...document.querySelectorAll("button")].find(b=>b.textContent==="Change source").click()');
        await until('[...document.querySelectorAll("button")].some(b=>b.textContent==="Read with Second source")');
        await run('[...document.querySelectorAll("button")].find(b=>b.textContent==="Read with Second source").click()');
        await until('readerFixture.saves.some(row=>row.provider==="second"&&row.book==="second-cross-source")');
        await run('readerFixture.expirePages=false;readerFixture.navigate("/?catalogue=102")');
        await until('document.querySelector(".manga-info__provider")?.textContent==="Manga source" && document.querySelector(".manga-info__chapter")');
        assert.equal(await run('!!document.querySelector("section[aria-label^=Reading]")'),false);
        console.log('PASS expired image links refresh in place, failed sources can be changed inside the reader, and saved source choices skip the picker');
        await run('readerFixture.holdPages=true;readerFixture.choose("notice-loading")');
        await until('document.querySelector("[data-reader-notice] [role=status]")?.textContent.includes("Loading pages")');
        const noticeVisible = '(()=>{const e=document.querySelector("[data-reader-notice] p"),h=document.querySelector("[data-reader-title]").closest("header");if(!e||!h)return false;const r=e.getBoundingClientRect(),b=h.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.top>=b.bottom&&r.bottom<=innerHeight&&!!hit&&e.contains(hit);})()';
        assert(await run(noticeVisible),'loading message must be visible below header');
        await run('readerFixture.holdPages=false;readerFixture.releasePages();readerFixture.pageFailure=true;readerFixture.choose("notice-failure")');
        await until('document.querySelector("[data-reader-notice] [role=alert]")?.textContent.includes("locked this chapter")');
        assert(await run(noticeVisible),'chapter failure and Retry must be visible below header');
        assert.equal(await run('document.querySelector("[data-reader-notice]").textContent.includes("remote method")'),false);
        require('node:fs').mkdirSync(${JSON.stringify(join(nova, "release/screenshots"))},{recursive:true});
        await win.webContents.capturePage().then(i=>require('node:fs').writeFileSync(${JSON.stringify(join(nova, "release/screenshots/reader-locked-visible.png"))},i.toPNG()));
        await run('[...document.querySelectorAll("[data-reader-notice] button")].find(e=>e.textContent.trim()==="Choose chapter").click()');
        await until('document.getElementById("reader-chapters")');
        await run('document.querySelector("#reader-chapters button[aria-label=Done]").click()');

        await run('readerFixture.pageFailure=false;[...document.querySelectorAll("[data-reader-notice] button")].find(e=>e.textContent.trim()==="Retry").click()');
        await until('document.querySelector("img[alt^=Page]")?.naturalHeight>0');
        await run('readerFixture.pageEmpty=true;readerFixture.choose("notice-empty")');
        await until('document.querySelector("[data-reader-notice]")?.textContent.includes("This chapter has no pages")');
        assert(await run(noticeVisible),'empty state must be visible below header');
        require('node:fs').mkdirSync(${JSON.stringify(join(nova, "release/screenshots"))},{recursive:true});
        await win.webContents.capturePage().then(i=>require('node:fs').writeFileSync(${JSON.stringify(join(nova, "release/screenshots/reader-empty-visible.png"))},i.toPNG()));
        console.log('PASS loading, locked-chapter errors, retry and empty pages stay visible below the reader header');

        win.destroy(); app.exit(0);
      } catch(error) {console.error(error);win.destroy();app.exit(1);}
    });
  `,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const exit = await new Promise((resolve, reject) => {
    const child = spawn(require("electron"), [join(scratch, "runner.cjs")], {
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Reader UI fixture exceeded 90 seconds"));
    }, 90000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (exit !== 0) throw new Error("Reader UI fixture failed (" + exit + ")");
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
