import { build } from "esbuild";
import { deflateSync } from "node:zlib";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const scratch = await mkdtemp(join(nova, "node_modules/.screen-ui-"));
try {
  await build({
    stdin: {
      contents: `import {DEFAULT_SETTINGS} from "@vestra/types";window.fixtureDefaults=structuredClone(DEFAULT_SETTINGS);import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider,useQueryClient} from '@tanstack/react-query';import {MemoryRouter,Routes,Route,useNavigate,useLocation} from 'react-router';import {BrowseRoute} from './renderer/src/routes/browse';import {DetailRoute} from './renderer/src/routes/detail';import {usePlayer} from './renderer/src/lib/player-store';
    import "./renderer/src/styles/nova-glass.css";
        import {QuickSearch} from './renderer/src/components/search/quick-search';
        {const none=async()=>[],defaults={
          anime:{sources:none,snapshots:none},manga:{sources:none,recent:async()=>({entries:[]}),bookmarks:none,discover:async()=>({items:[]}),image:async()=>""},
          screen:{sources:none,browse:async()=>({items:[]})},media:{search:async()=>({groups:[]})},playlists:{list:none},watchlist:{list:none},history:{list:none},progress:{all:async()=>({})},library:{files:none},continueShelf:{list:async()=>({})}};
          for(const [name,calls] of Object.entries(defaults))window.fixtureBridge[name]={...calls,...window.fixtureBridge[name]};}
        
    function Probe(){fixture.navigate=useNavigate();fixture.location=useLocation();fixture.cache=useQueryClient();fixture.player=usePlayer();return null;}
    createRoot(document.getElementById('root')).render(<React.Profiler id='screen' onRender={(_id,_phase,duration)=>{fixture.commits=(fixture.commits??0)+1;fixture.renderMs=(fixture.renderMs??0)+duration;}}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,staleTime:0}}})}><MemoryRouter initialEntries={['/films']}><Probe/><QuickSearch/><Routes><Route path='/films' element={<BrowseRoute kind='movie' title='Films' lead='Catalogue'/>}/><Route path='/series' element={<BrowseRoute kind='tv' title='Series' lead='Catalogue'/>}/><Route path='/media/:source/:kind/:id' element={<DetailRoute/>}/></Routes></MemoryRouter></QueryClientProvider></React.Profiler>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    tsconfig: join(nova, "renderer/tsconfig.json"),
    outfile: join(scratch, "fixture.js"),
    plugins: [
      {
        name: "fixture-bridge",
        setup(build) {
          build.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "fixture",
            namespace: "fixture-bridge",
          }));
          build.onLoad({ filter: /.*/, namespace: "fixture-bridge" }, () => ({
            contents: "export const bridge=window.fixtureBridge;",
            loader: "js",
          }));
        },
      },
    ],
  });
  const theme = (await readdir(join(nova, "dist-renderer/assets"))).find(
    (file) => file.startsWith("theme-") && file.endsWith(".css"),
  );
  const poster =
    "data:image/png;base64," +
    (await readFile(join(nova, "build/icon.png"))).toString("base64");
  const crc32 = (bytes) => {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ -1) >>> 0;
  };
  const pngChunk = (kind, data) => {
    const type = Buffer.from(kind);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([length, type, data, crc]);
  };
  const width = 1200,
    height = 1800;
  const pixels = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = y * (1 + width * 4) + 1 + x * 4;
      pixels[offset] = x % 256;
      pixels[offset + 1] = y % 256;
      pixels[offset + 2] = (x + y) % 256;
      pixels[offset + 3] = 255;
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const livePosters = process.env.VESTRA_SCREEN_LIVE_POSTERS
    ? JSON.parse(
        await readFile(process.env.VESTRA_SCREEN_LIVE_POSTERS, "utf8"),
      ).map((row) => row.cover)
    : [];
  const hdPoster =
    "data:image/png;base64," +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", header),
      pngChunk("IDAT", deflateSync(pixels)),
      pngChunk("IEND", Buffer.alloc(0)),
    ]).toString("base64");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html lang="en" data-theme="vestra" data-color-mode="dark" data-glass="on"><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(join(nova, "dist-renderer/assets", theme)).href}"><link rel="stylesheet" href="${pathToFileURL(join(scratch, "fixture.css")).href}"></head><body style="margin:0"><main id="root" style="height:100vh;overflow-y:auto"></main><script>
    const item=(kind='tv')=>({source:'ext-screen',sourceId:kind==='movie'?'film':'show',kind,title:kind==='movie'?'Example Film':'Example Series',images:{poster:${JSON.stringify(poster)},backdrop:null},rating:{score:null},year:2025,genres:[],isSeries:kind==='tv',overview:kind==='tv'?'A short synopsis from the source.':null,seasons:[],studios:[],cast:[],related:[],streaming:[],countries:[],languages:[]});
    const queue=[{kind:'stream',locator:'vestra-stream://first',progressId:'stable-s1e1',episode:1,season:1,label:'Pilot',priority:80},{kind:'stream',locator:'vestra-stream://second',progressId:'stable-s2e1',episode:1,season:2,label:'Return',priority:80},{kind:'stream',locator:'vestra-stream://third',progressId:'stable-s2e2',episode:2,season:2,label:'After',priority:80}];
    window.fixture={item,livePosters:${JSON.stringify(livePosters)},hdPoster:${JSON.stringify(hdPoster)},requests:[],failMore:true,sources:[{id:'ext-screen',name:'Screen fixture',categories:['popular','latest']},{id:'ext-other',name:'Other fixture',categories:[]}],progress:{'ext-screen:tv:show#stable-s2e1':{percent:.3,positionSeconds:30,durationSeconds:100,completed:false,updatedAt:2}},bookmarks:{},saves:[],bookmarkWrites:[],watchlist:[]};
    window.fixtureBridge={continueShelf:{list:async()=>fixture.dismissed??{},dismiss:async target=>{fixture.dismissed={[JSON.stringify([target.kind,target.ref.source+":"+target.kind+":"+target.ref.sourceId])]:Date.now()};return fixture.dismissed;},restore:async()=>{fixture.dismissed={};return fixture.dismissed;}},settings:{get:async()=>structuredClone(fixtureDefaults),patch:async patch=>{fixtureDefaults.appearance={...fixtureDefaults.appearance,...patch.appearance};return structuredClone(fixtureDefaults)}},screen:{season:async()=>null,sources:async()=>fixture.sources,browse:async(request)=>{fixture.requests.push(request);if(fixture.slow&&request.source==='ext-other'){await new Promise(resolve=>fixture.releaseSlow=resolve);}if(fixture.bulk)return {items:Array.from({length:request.limit??24},(_,index)=>({...item(request.kind),source:request.source,sourceId:'bulk-'+request.page+'-'+index,images:{poster:(fixture.livePosters[(request.page-1)*14+index]??(request.page<=2?fixture.hdPoster+'#'+request.page+'-'+index:item(request.kind).images.poster))},title:'Stress title '+request.page+' '+index})),hasMore:request.page<100};if(fixture.fail||fixture.failSource===request.source)throw Error(fixture.requiresTmdb?'tmdb is not configured. Add your TMDb token or API key in Settings.':'Source offline');if(request.page===2&&fixture.failMore)throw Error('Next page offline');return {items:fixture.empty?[]:request.page===2?(request.category==='latest'?[item(request.kind)]:[item(request.kind),{...item(request.kind),sourceId:'extra',title:'Another title'}]):[request.source==='ext-other'?{...item(request.kind),source:'ext-other',sourceId:'other-title',title:'Other catalogue title'}:item(request.kind),...(request.kind==='tv'&&!request.query?[{...item(request.kind),sourceId:'another-show',title:'Second Series',images:{...item(request.kind).images,backdrop:"data:image/svg+xml,"+encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='800' height='450'><rect width='800' height='450' fill='navy'/></svg>")}}]:[])],hasMore:!request.query&&request.page<(fixture.long?3:2)};}},media:{details:async ref=>item(ref.kind),resolvePlayback:async(ref,provider)=>{if(provider!=="builtin")fixture.lastPlaybackProvider=provider;if(fixture.playbackFails)throw Error("This source couldn't match the title");return queue.map(row=>({...row,streamingProvider:provider??"ext-screen"}));},trending:async()=>[]},library:{files:async()=>[],onChanged:()=>()=>{}},watchlist:{list:async()=>structuredClone(fixture.watchlist),add:async(item,status)=>{fixture.watchlist.push({ref:item,snapshot:item,status});return fixture.watchlist;}},progress:{all:async()=>Object.fromEntries(Object.entries(fixture.progress).map(([key,row])=>[key,{episodeId:key.split("#")[1]??null,ref:{source:key.split(":")[0],kind:key.split(":")[1],sourceId:key.split(":")[2]?.split("#")[0]},...row}])),save:async(input)=>{fixture.saves.push(input);fixture.progress[input.ref.source+':'+input.ref.kind+':'+input.ref.sourceId+'#'+input.episodeId]={...input,percent:input.positionSeconds/input.durationSeconds,completed:input.positionSeconds>=input.durationSeconds};return fixture.progress[input.ref.source+':'+input.ref.kind+':'+input.ref.sourceId+'#'+input.episodeId];}},bookmarks:{all:async()=>structuredClone(fixture.bookmarks),toggle:async(input)=>{fixture.bookmarkWrites.push(input);const key=input.ref.source+':'+input.ref.kind+':'+input.ref.sourceId+'#'+input.episodeId;fixture.bookmarks[key]={ref:input.ref,episodeId:input.episodeId};return fixture.bookmarks;}},history:{list:async()=>fixture.history??[]}};
    const NativeImage=window.Image;fixture.imageCreates=0;window.Image=function(...args){fixture.imageCreates++;return new NativeImage(...args);};window.Image.prototype=NativeImage.prototype;
    </script><script src="./fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');
    app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{offscreen:true,contextIsolation:false,nodeIntegration:false}});
    win.webContents.on("console-message",event=>{if(event.level==="error")console.error(event.message);});
    const run=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(error){throw Error(code+' | '+error.message);}};const until=async code=>{for(let i=0;i<200;i++){if(await run('Boolean('+code+')'))return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+code);};
    const click=text=>run('Array.from(document.querySelectorAll("button")).find(el=>el.textContent.trim()==='+JSON.stringify(text)+').click()');
    try{await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===1');
    assert.equal(await run('fixture.requests.at(-1).kind'),'movie');assert.equal(await run('document.querySelector(".screen-virtual-grid .screen-card .cine-card-name").textContent'),'Example Film');
    await until('document.body.textContent.includes("Next page offline")');assert.equal(await run('document.querySelectorAll(".screen-virtual-grid .screen-card").length'),1);await run('fixture.failMore=false');await click('Retry loading more');await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===2');await until('document.body.textContent.includes("You have reached the end")');assert.equal(await run('fixture.requests.filter(r=>r.page===2).length'),2);
    await run('fixture.long=true;fixture.navigate("/films?category=latest")');await until('fixture.requests.at(-1).category==="latest"&&fixture.requests.at(-1).page===3');await new Promise(r=>setTimeout(r,150));assert.equal(await run('fixture.requests.filter(r=>r.category==="latest").length'),3);await run('fixture.long=false');
    await run('(()=>{const input=document.querySelector(".screen-search input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Example");input.dispatchEvent(new Event("input",{bubbles:true}));})()');await run('document.querySelector(".screen-search").requestSubmit()');await until('fixture.requests.at(-1).query==="Example"');assert.equal(await run('fixture.location.search.includes("q=Example")'),true);
    assert.equal(await run('document.querySelectorAll(".screen-provider").length'),0);
    await click('Load more');    assert.equal(await run('new Set(fixture.requests.filter(r=>r.query==="Example").map(r=>r.source)).size'),2);await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===2');
    await run('fixture.navigate("/series")');await until('fixture.requests.at(-1).kind==="tv" && document.querySelector(".screen-virtual-grid .screen-card .cine-card-name")?.textContent==="Example Series"');
    for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,100));assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Browse overflow '+width);if(process.env.VESTRA_SCREEN_SCREENSHOTS){const fs=require('node:fs');fs.mkdirSync(process.env.VESTRA_SCREEN_SCREENSHOTS,{recursive:true});fs.writeFileSync(require('node:path').join(process.env.VESTRA_SCREEN_SCREENSHOTS,'series-'+width+'.png'),(await win.webContents.capturePage()).toPNG());}}
    await until('document.querySelector(".anime-switcher")');
    await until('document.querySelector(".cine-hero .cine-hero-fill")?.naturalWidth');
    assert.equal(await run('getComputedStyle(document.querySelector(".cine-hero .cine-hero-fill")).objectFit'),'cover');
    assert.equal(await run('document.querySelector(".cine-hero").dataset.art==="wide" && document.querySelector(".cine-hero .cine-hero-fill").naturalWidth===800'),true);
    await run('document.querySelector(".screen-search .anime-quick-search").click()');
    await until('document.querySelector(".quick-search[open]")');
    await run('document.querySelector(".quick-search-close").click()');
    assert.equal(await run('document.querySelector(".cine-hero .cine-lead").textContent'),'A short synopsis from the source.');
    const featuredShow=await run('document.querySelector(".cine-hero .cine-title").textContent');
    await run('document.querySelector(".anime-switcher [aria-current]").focus();document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true,cancelable:true}))');
    const selectedShow=await run('document.querySelector(".cine-hero .cine-title").textContent');
    assert.notEqual(selectedShow,featuredShow);
    await until('document.querySelector(".cine-hero").dataset.art==="poster" && document.querySelector(".cine-hero-poster img")?.naturalWidth');
    await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,cancelable:true}))');
    await until('document.querySelector(".quick-search[open]")');
    assert.equal(await run('document.querySelector(".quick-search-tabs [aria-pressed=true]").textContent'),'Films and TV');
    await until('document.querySelector(".quick-search [role=option] b")');
    assert.equal(await run('document.querySelector(".quick-search [role=listbox] [role=group]").getAttribute("aria-label")'),'Continue');
    await run('(()=>{const e=document.querySelector(".quick-search input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(selectedShow)+');e.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await until('document.querySelector(".quick-search [aria-label^=Films] [role=option]")');
    await new Promise(r=>setTimeout(r,300));
    const optionPoint=await run('(()=>{const r=document.querySelector(".quick-search [aria-label^=Films] [role=option]").getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()');
    win.webContents.sendInputEvent({type:"mouseDown",button:"left",clickCount:1,...optionPoint});
    win.webContents.sendInputEvent({type:"mouseUp",button:"left",clickCount:1,...optionPoint});
    await until('fixture.location.pathname.startsWith("/media/") && !document.querySelector(".quick-search[open]")');
    await run('fixture.navigate(-1)');
    await until('document.querySelector(".cine-hero .cine-title")?.textContent==='+JSON.stringify(selectedShow));
    console.log('PASS TV featured carousel, Ctrl+K and a real pointer click on a palette result');
    console.log('PASS movie/TV source browsing, search, infinite loading, deduplication, next-page retry and responsive poster grids');
    await until('document.querySelector(".screen-virtual-grid .screen-card a")');await run('document.querySelector(".screen-virtual-grid .screen-card a").click()');await until('document.querySelector("select[aria-label=Season]")?.value==="2" && document.querySelectorAll(".episode-row").length===2');await until('document.querySelector(".episode-actions .cine-pill")?.getAttribute("aria-label")==="Resume Episode 1, 1 min left"');
    assert.equal(await run('!!document.querySelector(".screen-details .cine-hero .cine-back")'),true);
    assert.equal(await run('document.querySelector(".screen-details .cine-about").textContent.includes("Format")'),true);
    await run('document.querySelector(".episode-actions .cine-pill").click()');await until('fixture.player.item');assert.equal(await run('fixture.player.index'),1);assert.equal(await run('fixture.player.startAt'),30);
    await run('(()=>{const el=Array.from(document.querySelectorAll("select")).find(el=>el.getAttribute("aria-label")==="Season");el.value="2";el.dispatchEvent(new Event("change",{bubbles:true}));})()');await until('document.querySelectorAll(".episode-row").length===2');
    await run('fixture.progress["ext-screen:tv:show#stable-s1e1"]={percent:.4,positionSeconds:40,durationSeconds:100,completed:false,updatedAt:3};fixture.cache.invalidateQueries({queryKey:["progress"]})');
    await until('fixture.cache.getQueryData(["progress"])?.["ext-screen:tv:show#stable-s1e1"]');
    await run('document.querySelector(".screen-details .cine-hero .cine-pill").click()');
    assert.equal(await run('fixture.player.index'),1);
    assert.equal(await run('fixture.player.startAt'),30);
    await run('document.querySelector(".cine-back").click()');
    await until('document.activeElement?.closest(".screen-card")');
    assert.equal(await run('document.activeElement.closest(".screen-card").querySelector(".cine-card-name").textContent'),'Example Series');
    assert.equal(await run('document.querySelector(".cine-hero .cine-title").textContent'),selectedShow);
    await run('document.activeElement.click()');
    await until('document.querySelector("select[aria-label=Season]")?.value==="2" && document.querySelectorAll(".episode-row").length===2');
    await click('Resume season 2, episode 1');
    assert.equal(await run('fixture.player.index'),1);
    assert.equal(await run('fixture.player.startAt'),30);
    console.log('PASS selected Season 2 resumes its saved episode, Back restores the TV poster, and reopening remembers Season 2');
    assert.equal(await run('Boolean(document.querySelector(".screen-details .cine-hero .cine-pill"))'),true);
    assert.equal(await run('!!document.querySelector("#screen-provider-picker")'), false);
    await run('localStorage.setItem("vestra:show-provider:ext-screen:tv:show","ext-other");fixture.navigate("/media/ext-screen/tv/another-show")');
    await until('fixture.lastPlaybackProvider==="ext-screen" && document.querySelector(".episode-row")');
    await run('fixture.navigate("/media/ext-screen/tv/show")');
    await until('fixture.lastPlaybackProvider==="ext-other" && document.querySelector(".screen-details .cine-pill:not(:disabled)")');
    await run('fixture.navigate("/media/ext-screen/tv/show?chooseSource=1&resumeEpisode=1&resumeSeason=2&resumeAt=75")');
    await until('fixture.location.search.includes("resumeAt=75")');await new Promise(r=>setTimeout(r,60));await until('document.querySelector(".cine-hero .cine-pill:not(:disabled)")?.textContent.includes("Resume season 2, episode 1")');
    await run('document.querySelector(".cine-hero .cine-pill").click()');
    assert.equal(await run('fixture.player.startAt'),75);
    assert.equal(await run('fixture.player.queue[fixture.player.index].streamingProvider'),'ext-other');
    assert.deepEqual(await run('fixture.player.fallbacks'),['ext-screen']);
    await run('fixture.player.close();localStorage.removeItem("vestra:show-provider:ext-screen:tv:show");fixture.navigate("/media/ext-screen/tv/show?source=ext-screen")');
    await until('document.querySelector(".episode-row")');

    await until('document.querySelector("[aria-label^=Find]")');await run('document.querySelector("[aria-label^=Find]").click()');
    await until('document.querySelector(".episodes input[type=search]")');
    await run('(()=>{const el=document.querySelector("select[aria-label=Season]");el.value="2";el.dispatchEvent(new Event("change",{bubbles:true}));})()');await until('document.querySelectorAll(".episode-row").length===2');
    await run('(()=>{const input=document.querySelector(".episodes input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"no match");input.dispatchEvent(new Event("input",{bubbles:true}));})()');await until('document.body.textContent.includes("No episodes match your search")');
    await run('(()=>{const input=document.querySelector(".episodes input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"");input.dispatchEvent(new Event("input",{bubbles:true}));})()');await until('document.querySelectorAll(".episode-row").length===2');
    await run('Array.from(document.querySelectorAll("button")).find(el=>el.getAttribute("aria-label")==="Bookmark Episode 1").click()');await until('fixture.bookmarkWrites.length===1');assert.equal(await run('fixture.bookmarkWrites[0].episodeId'),'episode-s2-e1');
    await run('Array.from(document.querySelectorAll("button")).find(el=>el.getAttribute("aria-label")==="Mark Episode 1 watched").click()');await until('fixture.saves.length===1');assert.equal(await run('fixture.saves[0].episodeId'),'stable-s2e1');
    await run('document.querySelector("[aria-label^=Add]").click()');await click('Plan to watch');await until('fixture.watchlist.length===1');await until('document.querySelector("[aria-label^=In]")');assert.equal(await run('fixture.watchlist[0].ref.kind'),'tv');
    assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Details overflow mobile: '+JSON.stringify(await run('({width:innerWidth,scroll:document.documentElement.scrollWidth,x:scrollX,body:document.body.scrollWidth})'))+JSON.stringify(await run('Array.from(document.querySelectorAll("#root *")).filter(el=>el.getBoundingClientRect().right>window.innerWidth+1).map(el=>({tag:el.tagName,cls:el.className,text:el.textContent.slice(0,60)})).slice(0,8)')));
    if(process.env.VESTRA_SCREEN_SCREENSHOTS)require('node:fs').writeFileSync(require('node:path').join(process.env.VESTRA_SCREEN_SCREENSHOTS,'details-375.png'),(await win.webContents.capturePage()).toPNG());
    console.log('PASS season selection, independent episode resume, bookmarks, watched state and list saving');
    await run('fixtureBridge.app={version:async()=>"0.2.5"};fixtureBridge.platform=()=>"win32";fixtureBridge.shell={openExternal:async url=>{fixture.issueUrl=url;}};fixture.playbackFails=true;fixture.navigate("/media/ext-screen/tv/broken-show")');
    await until('Array.from(document.querySelectorAll("button")).some(el=>el.textContent==="Report problem")');
    await click('Report problem');await until('fixture.issueUrl');
    const draft=new URL(await run('fixture.issueUrl'));assert.equal(draft.origin+draft.pathname,'https://github.com/amabee/Vestra/issues/new');assert.match(draft.searchParams.get('body'),/Nova: 0.2.5/);assert.match(draft.searchParams.get('body'),/Source: ext-screen/);
    const browseSource=await run('Array.from(document.querySelectorAll("a")).find(el=>el.textContent==="Browse this source").getAttribute("href")');assert.equal(browseSource,'/series?source=ext-screen');
    await run('fixture.playbackFails=false');await click('Try again');await until('document.querySelectorAll(".episode-row").length>0');
    console.log('PASS failed source shows a GitHub issue draft action and a source browse escape route');


    await run('fixture.navigate("/films")');await until('document.querySelector(".screen-search")');
    await run('fixture.sources=[];fixture.cache.invalidateQueries({queryKey:["screen-sources"]})');await until('document.body.textContent.includes("Add a film source to start watching")');
    await run('fixture.sources=[{id:"ext-screen",name:"Screen fixture",categories:["popular"]}];fixture.fail=true;fixture.navigate("/films?source=ext-screen&q=offline");fixture.cache.invalidateQueries({queryKey:["screen-sources"]})');await until('document.body.textContent.includes("Source offline")');await run('fixture.fail=false');await click('Retry');await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===1');
    await run('fixture.failSource="ext-screen";fixture.cache.removeQueries({queryKey:["screen-batches"]});fixture.sources.push({id:"ext-other",name:"Other fixture",categories:["popular"]});fixture.cache.invalidateQueries({queryKey:["screen-sources"]});fixture.navigate("/films?category=popular")');await until('document.querySelector(".screen-search")');await run('document.querySelector("[aria-label^=Refresh]").click()');await until('document.body.textContent.includes("Some sources could not load")');await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length>0');assert.equal(await run('document.querySelectorAll(".screen-provider").length'),0);
    await run('fixture.requiresTmdb=true');await run('document.querySelector("[aria-label^=Refresh]").click()');
    await until('document.querySelector(".screen-source-notice a[href*=connections]")');
    assert.equal(await run('document.querySelector(".screen-source-notice details").open'),false);
    assert.equal(await run('document.querySelector(".screen-source-notice [role=status]").textContent.includes("tmdb is not configured")'),false);
    await run('fixture.requiresTmdb=false');
    console.log('PASS empty installation state, failure retry and combined results when one provider is offline');
    await run('fixture.failSource="";fixture.slow=true;fixture.navigate("/films?q=slow-check")');await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===1');await click('Load more');await until('fixture.releaseSlow');assert.equal(await run('document.querySelector(".screen-virtual-grid .screen-card .cine-card-name").textContent'),"Example Film");await run('fixture.slow=false;fixture.releaseSlow()');await until('document.querySelectorAll(".screen-virtual-grid .screen-card").length===2');
    console.log('PASS fast provider renders before delayed provider completes');
    win.setContentSize(1440,900);
    await run('fixture.bulk=true;fixture.sources=[{id:"ext-screen",name:"Screen fixture",categories:["popular"]}];fixture.cache.invalidateQueries({queryKey:["screen-sources"]});fixture.navigate("/films?category=popular&stress=1");fixture.cache.removeQueries({queryKey:["screen-batches"]})');
    await until('fixture.cache.getQueryData(["screen-sources","movie"])?.length===1');
    // The address changes before the page does; Refresh must reach the new feed.
    await until('document.querySelector("#screen-titles-heading")?.textContent==="Popular films"');
    await run('document.querySelector("[aria-label^=Refresh]").click()');
    await until('Number(document.querySelector(".screen-virtual-grid")?.dataset.totalTitles)===14');
    await new Promise(r=>setTimeout(r,150));assert.equal(await run('Number(document.querySelector(".screen-virtual-grid").dataset.totalTitles)'),14,"No extra batch before scrolling");assert.equal(await run('fixture.requests.at(-1).limit'),14);
    for(let batch=2;batch<=102;batch++){
      await run('document.querySelector("main").scrollTop=document.querySelector("main").scrollHeight');
      await until('Number(document.querySelector(".screen-virtual-grid")?.dataset.totalTitles)>='+(14+(batch-1)*7));if(batch===2){await new Promise(r=>setTimeout(r,150));assert.equal(await run('Number(document.querySelector(".screen-virtual-grid").dataset.totalTitles)'),21,"One bottom scroll adds exactly seven");
      if(process.env.VESTRA_SCREEN_LIVE_POSTERS)await until('Array.from(document.querySelectorAll(".screen-virtual-grid .screen-card img")).filter(image=>image.complete&&image.naturalWidth>0).length>=21');
      const profile=await run('new Promise(resolve=>{const el=document.querySelector("main");const count=fixture.commits;const render=fixture.renderMs;const max=Math.max(0,el.scrollHeight-el.clientHeight-200);let frame=0;let previous=performance.now();const times=[];function step(now){times.push(now-previous);previous=now;el.scrollTop=max*(1-Math.cos(frame/40*Math.PI*2))/2;if(++frame<40)requestAnimationFrame(step);else{times.sort((a,b)=>a-b);resolve({commits:fixture.commits-count,renderMs:Math.round(fixture.renderMs-render),p95Ms:Math.round(times[Math.floor(times.length*.95)]),titles:Number(document.querySelector(".screen-virtual-grid").dataset.totalTitles)});}}requestAnimationFrame(step);})');console.log('PROFILE 21-title scrolling '+JSON.stringify(profile));const posterStats=await run('(()=>{const images=Array.from(document.querySelectorAll(".screen-virtual-grid .screen-card img"));return {loaded:images.filter(image=>image.complete&&image.naturalWidth).length,maxWidth:Math.max(...images.map(image=>image.naturalWidth)),decodedMB:Math.round(images.reduce((sum,image)=>sum+image.naturalWidth*image.naturalHeight*4,0)/1048576)};})()');console.log('POSTERS '+JSON.stringify(posterStats));if(process.env.VESTRA_SCREEN_LIVE_POSTERS)assert.equal(posterStats.maxWidth<=480,true,"MovieBox posters must be resized before decoding");
      }
    }
    assert.equal(await run('document.querySelectorAll(".screen-virtual-grid .screen-card").length<100'),true,'Poster DOM must stay bounded');
    const before=await run('document.querySelector("main").scrollTop');
    await run('document.querySelector("main").scrollTop=0');await until('document.querySelector(".screen-virtual-grid .screen-card .cine-card-name")?.textContent==="Stress title 1 0"');
    assert.equal(await run('document.querySelectorAll(".screen-virtual-grid .screen-card").length<100'),true);
    console.log('PASS 720+ titles, bounded poster DOM, nested scrolling and return to first row; deep scroll offset '+before);
    await run('document.querySelector(".screen-virtual-grid").scrollIntoView({block:"start"})');
    await until('[...document.querySelectorAll(".screen-virtual-grid .screen-card img")].some(image=>image.complete&&image.naturalWidth)');
    await run('fixture.moviePosters=new Set([...document.querySelectorAll(".screen-virtual-grid .screen-card img")].filter(image=>image.complete&&image.naturalWidth))');
    const fetched=await run('fixture.requests.length');const titles=await run('Number(document.querySelector(".screen-virtual-grid").dataset.totalTitles)');
    await run('fixture.navigate("/series")');await until('document.querySelector("nav[aria-label^=TV]")');await run('fixture.navigate("/films?category=popular")');await until('Number(document.querySelector(".screen-virtual-grid")?.dataset.totalTitles)==='+titles);assert.equal(await run('fixture.requests.filter(r=>r.kind==="movie").length'),await run('fixture.requests.slice(0,'+fetched+').filter(r=>r.kind==="movie").length'),"Returning to cached feed makes no movie requests");
    await run('document.querySelector(".screen-virtual-grid").scrollIntoView({block:"start"})');
    await until('[...document.querySelectorAll(".screen-virtual-grid .screen-card img")].some(image=>fixture.moviePosters.has(image))');
    console.log('PASS poster node reuse across navigation');
    await run('document.querySelectorAll(".anime-switcher button")[1].click()');
    const slideTitle=await run('document.querySelector(".cine-hero .cine-title").textContent');
    assert.equal(slideTitle,"Stress title 1 1");
    await run('document.querySelector(".anime-quick-search").focus();window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,cancelable:true}))');
    await until('document.querySelector(".quick-search[open]")');
    await until('document.querySelector(".quick-search [role=option] b")');
    await run('document.querySelector(".quick-search-tabs button").click()');
    await run('(()=>{const e=document.querySelector(".quick-search input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"light");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
    const themeRow='[...document.querySelectorAll(".quick-search [role=option]")].find(row=>row.querySelector("b").textContent==="Switch to light mode")';
    await until(themeRow);
    await run(themeRow+'.click()');
    await until('fixture.cache.getQueryData(["settings"])?.appearance.theme==="light"');
    await run('document.querySelector(".quick-search-close").click()');
    await run('document.querySelector("main").scrollTop=3500');
    await until('document.querySelector(".screen-virtual-grid .screen-card .cine-card-name")?.textContent!=="Stress title 1 0"');
    const opened=await run('(()=>{const main=document.querySelector("main");const poster=[...document.querySelectorAll(".screen-virtual-grid .screen-card")].find(el=>el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().top<700);const link=poster.querySelector("a");const saved={key:link.dataset.screenReturn,top:main.scrollTop};link.click();return saved})()');
    await until('document.querySelector(".screen-details")');
    await run('document.querySelector(".cine-back").click()');
    await until('document.activeElement.dataset.screenReturn==='+JSON.stringify(opened.key));
    assert.equal(await run('document.querySelector("main").scrollTop'),opened.top);
    assert.equal(await run('document.querySelector(".cine-hero .cine-title").textContent'),slideTitle);
    console.log('PASS Movies carousel, Ctrl+K and Back restore the deep virtual poster, scroll position and feature');
    await run('document.querySelector("main").scrollTop=0');
    await until('document.querySelector(".screen-virtual-grid .screen-card .cine-card-name")?.textContent==="Stress title 1 0"');
    const beforeRefresh=await run('fixture.requests.length');await run('document.querySelector("[aria-label^=Refresh]").click()');await until('Number(document.querySelector(".screen-virtual-grid")?.dataset.totalTitles)===14');assert.equal(await run('fixture.requests.length'),beforeRefresh+1);assert.equal(await run('fixture.requests.at(-1).refresh'),true);
    console.log('PASS cached navigation makes zero movie requests; explicit refresh requests fresh metadata');
    await run('fixture.watchlist=Array.from({length:10},(_,i)=>{const item={...fixture.item("movie"),sourceId:"saved-"+i,title:"Saved movie "+i};return {ref:item,snapshot:item,status:"planned"}});fixture.cache.invalidateQueries({queryKey:["watchlist"]})');
    await until('document.querySelectorAll("[data-screen-shelf=saved] .screen-card").length===10');
    const shelfPosition=await run('(()=>{const shelf=document.querySelector("[data-screen-shelf=saved]");const main=document.querySelector("main");main.scrollTop=main.scrollHeight;shelf.scrollLeft=shelf.scrollWidth;const poster=shelf.lastElementChild.querySelector("a");const saved={left:shelf.scrollLeft,top:main.scrollTop,key:poster.dataset.screenReturn};poster.click();return saved})()');
    assert.ok(shelfPosition.left>0);
    await until('document.querySelector(".screen-details")');
    await run('fixture.navigate(-1)');
    await until('document.activeElement.dataset.screenReturn==='+JSON.stringify(shelfPosition.key));
    assert.equal(await run('document.querySelector("[data-screen-shelf=saved]").scrollLeft'),shelfPosition.left);
    assert.equal(await run('document.querySelector("main").scrollTop'),shelfPosition.top);
    console.log('PASS browser Back restores the horizontal shelf and exact saved movie');
    for (const [kind, path] of [["movie", "/films"], ["tv", "/series"]]) {
      await run(\`(()=>{const item={...fixture.item(\${JSON.stringify(kind)}),sourceId:"continue-fixture"};
        fixture.history=[{snapshot:item}];fixture.progress={test:{ref:item,updatedAt:1,percent:.5,completed:false}};
        fixture.cache.invalidateQueries({queryKey:["history"]});fixture.cache.invalidateQueries({queryKey:["progress"]});
        fixture.navigate(\${JSON.stringify(path)});})()\`);
      const remove = 'document.querySelector("[data-screen-shelf=continue] button")';
      await until(remove);
      await run(remove+'.click()');await until('document.querySelector("[aria-label^=Remove][aria-label$=Continue]")');await run('document.querySelector("[aria-label^=Remove][aria-label$=Continue]").click()');
      await until('!document.querySelector("[data-screen-shelf=continue]") && document.body.textContent.includes("Removed from Continue")');
      await click('Undo');
      await until(remove);
      assert.equal(await run('fixture.progress.test.percent'), .5);
      await run('fixture.sources=[{id:"ext-screen",name:"Screen fixture",categories:["popular"]},{id:"ext-other",name:"Other fixture",categories:[]}];fixture.cache.setQueryData(["screen-sources",'+JSON.stringify(kind)+'],fixture.sources);localStorage.setItem("vestra:show-provider:ext-screen:"+fixture.progress.test.ref.kind+":continue-fixture","ext-other");document.querySelector("[data-screen-shelf=continue] a").click()');
      await until('fixture.lastPlaybackProvider==="ext-other"');
      if (kind === "tv") {
        assert.equal(await run('fixture.location.search'), '?continue=1');
        await run('fixture.progress["ext-screen:tv:continue-fixture#stable-s2e1"]={percent:.75,positionSeconds:75,durationSeconds:100,completed:false,updatedAt:4};fixture.cache.invalidateQueries({queryKey:["progress"]})');
        await until('document.querySelector(".screen-details .cine-pill")?.textContent.includes("Resume season 2, episode 1")');
        await run('document.querySelector(".screen-details .cine-pill").click()');
        assert.equal(await run('fixture.player.startAt'),75);
        assert.equal(await run('fixture.player.queue[fixture.player.index].streamingProvider'),'ext-other');
      }
    }
    console.log('PASS film and TV Continue controls remove and restore cards without changing progress');

    win.setContentSize(375,900);await new Promise(r=>setTimeout(r,150));assert.equal(await run('document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth'),true);
    await run('fixture.bulk=false;fixture.sources=[{id:"ext-vestra-moviebox",name:"MovieBox",categories:["popular"]}];fixture.cache.invalidateQueries({queryKey:["screen-sources"]});fixture.navigate("/series");const originalBrowse=fixtureBridge.screen.browse;fixtureBridge.screen.browse=async request=>request.source!=="ext-vestra-moviebox"?originalBrowse(request):{items:request.query?[{...fixture.item("tv"),source:request.source,sourceId:"different-show",overview:"Incorrect synopsis"},{...fixture.item("tv"),source:request.source,sourceId:"same-show",overview:"Synopsis from exact MovieBox match"}]:[{...fixture.item("tv"),source:request.source,sourceId:"same-show",overview:null}],hasMore:false};void 0');
    await until('document.querySelector(".cine-hero .cine-lead")?.textContent==="Synopsis from exact MovieBox match"');
    assert.equal(await run('document.querySelectorAll(".screen-search a").length'),0);
    console.log('PASS MovieBox feature fills in a missing synopsis from an exact source match');
    await run('fixture.progress["ext-screen:movie:film#stable-s1e1"]={percent:.5,positionSeconds:50.5,durationSeconds:100,completed:false,updatedAt:4};fixture.cache.invalidateQueries({queryKey:["progress"]});localStorage.setItem("vestra:show-provider:ext-screen:movie:film","ext-screen");fixture.navigate("/media/ext-screen/movie/film")');
    await until('document.querySelector(".screen-details .cine-pill")?.textContent.trim()==="Resume film" && document.querySelector(".screen-details .cine-about")');
    assert.equal(await run('!!document.querySelector("#screen-provider-picker") || !!document.querySelector("select[aria-label=Season]")'),false);
    await click('Resume film');
    assert.equal(await run('fixture.player.startAt'),50.5);
    assert.equal(await run('fixture.player.queue.length'),1);
    assert.equal(await run('fixture.player.queue[0].streamingProvider'),'ext-vestra-moviebox','A removed source is passed over');
    console.log('PASS Film Details uses the cinematic layout and resumes a single film at the saved timestamp');
    win.destroy();app.exit(0);
    }catch(error){console.error(error);win.destroy();app.exit(1);}});`,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const code = await new Promise((resolve, reject) => {
    const child = spawn(require("electron"), [join(scratch, "runner.cjs")], {
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Screen UI fixture timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (code !== 0) throw Error(`Screen UI fixture failed (${code})`);
} finally {
  await rm(scratch, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
