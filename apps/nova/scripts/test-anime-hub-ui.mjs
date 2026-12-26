import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const scratch = await mkdtemp(join(nova, "node_modules/.hub-ui-"));
try {
  await build({
    stdin: {
      contents: `import {DEFAULT_SETTINGS} from "@vestra/types";window.fixtureDefaults=structuredClone(DEFAULT_SETTINGS);fixtureDefaults.app.setup="hidden";import {createQueryClient} from "./renderer/src/lib/query-client";import {onlineManager} from "@tanstack/react-query";onlineManager.setOnline(false);import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider,useQueryClient} from '@tanstack/react-query';import {MemoryRouter,Routes,Route,useNavigate,useLocation} from 'react-router';import {AppShell} from "./renderer/src/components/chrome/app-shell";import {HomeRoute} from './renderer/src/routes/home';import {DiscoverRoute} from './renderer/src/routes/discover';import {ScheduleRoute} from './renderer/src/routes/schedule';import {usePlayer} from './renderer/src/lib/player-store';import {usePlaybackPersistence} from './renderer/src/components/player/use-playback-persistence';
 import {MangaRoute} from './renderer/src/routes/manga';
 function Probe(){fixture.navigate=useNavigate();fixture.location=useLocation();fixture.cache=useQueryClient();fixture.player=usePlayer();return null;}
 function Persistence(){const [input,setInput]=useState({item:fixture.item('persist'),episodeId:'ep-four',episodeNumber:4,sessionId:1,position:10,duration:100,ready:true});fixture.setPlayback=setInput;usePlaybackPersistence(input);return <p>Persistence fixture</p>;}
 createRoot(document.getElementById('root')).render(<QueryClientProvider client={createQueryClient()}><MemoryRouter><Probe/><Routes><Route element={<AppShell/>}><Route path='/' element={<HomeRoute/>}/><Route path='/discover' element={<DiscoverRoute/>}/><Route path='/schedule' element={<ScheduleRoute/>}/><Route path='/anime' element={<p>Anime search destination</p>}/><Route path='/search' element={<p>Catalogue search destination</p>}/><Route path='/library' element={<p>Library destination</p>}/><Route path='/manga' element={<MangaRoute/>}/><Route path='/persistence' element={<Persistence/>}/></Route></Routes></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    tsconfig: join(nova, "renderer/tsconfig.json"),
    bundle: true,
    format: "iife",
    loader: { ".png": "dataurl", ".webp": "dataurl", ".svg": "dataurl" },
    outfile: join(scratch, "fixture.js"),
    plugins: [
      {
        name: "bridge-fixture",
        setup(build) {
          // These tests inspect playback handoff through the store. The native
          // player overlay and its process are covered by separate suites.
          build.onResolve({ filter: /\/player-overlay$/ }, () => ({
            path: "player",
            namespace: "bridge-fixture",
          }));
          build.onLoad(
            { filter: /^player$/, namespace: "bridge-fixture" },
            () => ({
              contents: "export const PlayerOverlay=()=>null;",
              loader: "js",
            }),
          );
          build.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "fixture",
            namespace: "bridge-fixture",
          }));
          build.onLoad(
            { filter: /^fixture$/, namespace: "bridge-fixture" },
            () => ({
              contents: "export const bridge=window.fixtureBridge;",
              loader: "js",
            }),
          );
        },
      },
    ],
  });
  const css = (await readdir(join(nova, "dist-renderer/assets"))).find(
    (file) => file.startsWith("theme-") && file.endsWith(".css"),
  );
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html lang="en" data-theme="vestra"><head><link rel="stylesheet" href="${pathToFileURL(join(nova, "dist-renderer/assets", css)).href}"><link rel="stylesheet" href="${pathToFileURL(join(scratch, "fixture.css")).href}"></head><body><div id="root"></div><script>
 const poster=${JSON.stringify("data:image/png;base64," + (await readFile(join(nova, "build/icon.png"))).toString("base64"))};
 const item=id=>({source:'anilist',sourceId:id,kind:'anime',title:id==='watching'?'Watching Anime':id==='planned'?'Planned Anime':id==='completed'?'Completed Anime':id==='paused'?'Paused Anime':id==='persist'?'Persisted Anime':'Anime '+id,images:{poster,backdrop:null},rating:{score:85},genres:[{id:'action',name:'Action'}],year:2026,overview:'A real source supplies the synopsis and artwork for this catalogue title.',status:'airing',isSeries:true});
 const watch=(id,status)=>({ref:item(id),snapshot:item(id),status,addedAt:1,updatedAt:1});
 window.fixture={item,watchlist:[watch('watching','watching'),watch('planned','planned'),watch('completed','completed'),watch('paused','paused')],history:[],progress:{'anilist:anime:watching#stable-1':{ref:item('watching'),episodeId:'stable-1',episodeNumber:1,positionSeconds:30,durationSeconds:100,percent:.3,completed:false,updatedAt:10}},lists:[{id:'11111111-1111-4111-8111-111111111111',name:'Weekend anime',updatedAt:1,items:[{item:item('playlist'),provider:'ext-one'}]}],opens:[],saves:[],historyWrites:[],exploreCalls:[],scheduleCalls:[]};
 const titles=Array.from({length:16},(_,i)=>({item:item(String(i+1)),totalEpisodes:12,airedEpisodes:3,season:'FALL',format:'TV',releasing:true}));
 const screen=kind=>({...item(kind),source:'tmdb',kind,title:kind==='movie'?'Fixture Movie':'Fixture Show'});
 const stream=(progressId,season)=>({kind:'stream',locator:'vestra-stream://'+progressId,priority:80,progressId,episode:1,season,label:'Episode 1'});
 const mangaBook={id:'continue-book',title:'Fixture Manga',cover:'cover'};
 const mangaProgress={chapterId:'two',page:6,updatedAt:'2026-11-04T00:00:00Z'};
 const dismissalKey=target=>JSON.stringify(target.kind==='manga'
   ? ['manga',target.source,target.book]
   : [target.kind,target.ref.source+':'+target.ref.kind+':'+target.ref.sourceId]);
 fixture.addScreenProgress=()=>{
   for(const [kind,episodeId,positionSeconds] of [['movie','main-film',123.75],['tv','s2e1',456.5]]){
     const ref=screen(kind);
     fixture.progress[kind]={ref,episodeId,episodeNumber:kind==='tv'?1:null,positionSeconds,durationSeconds:1500,percent:.3,completed:false,updatedAt:22};
   }
 };
 window.fixtureBridge={
 app:{diagnostics:async()=>({providers:[],counts:{},extensions:[]})},
 anilistAccount:{status:async()=>({connected:false}),onChanged:()=>()=>{}},
 updates:{state:async()=>({phase:'idle'}),onChanged:()=>()=>{}},
 continueShelf:{list:async()=>structuredClone(fixture.dismissed??{}),dismiss:async target=>{if(fixture.dismissFailure)throw Error('Fixture dismissal failed');fixture.dismissed??={};fixture.dismissed[dismissalKey(target)]=Date.now();return structuredClone(fixture.dismissed);},restore:async target=>{delete fixture.dismissed[dismissalKey(target)];return structuredClone(fixture.dismissed);}},settings:{get:async()=>{if(fixture.settingsFail)throw Error("Fixture settings unavailable");return structuredClone(fixtureDefaults);},onChanged:(listener)=>{(fixture.settingsListeners??=new Set()).add(listener);return ()=>fixture.settingsListeners.delete(listener);},patch:async(data)=>{Object.assign(fixtureDefaults.appearance,data.appearance);const updated=structuredClone(fixtureDefaults);for(const listener of fixture.settingsListeners??[])listener(updated);return updated;}},
 anime:{inventories:async()=>({}),snapshots:async(ids)=>ids.map(id=>item(String(id))),sources:async()=>[{id:'ext-one',name:'First extension'},{id:'ext-two',name:'Second extension'}],open:async(source,item)=>{fixture.opens.push({source,item});return {item,queue:[{kind:'stream',locator:'vestra-stream://fixture',priority:80,progressId:'stable-1',episode:1,label:'Episode 1'}]};},explore:async(query)=>{fixture.exploreCalls.push(query);if(fixture.exploreFail)throw Error('Discovery offline');return {genres:['Action','Comedy'],sections:[{id:'trending',title:'Trending right now',items:fixture.exploreEmpty?[]:titles},{id:'season',title:'Top anime of Fall 2026',items:fixture.exploreEmpty?[]:titles.slice(0,6)},{id:'upcoming',title:'Coming soon',items:fixture.exploreEmpty?[]:titles.slice(4,10).map(t=>({...t,releasing:false,airedEpisodes:0,item:{...t.item,status:'upcoming'}}))},{id:'movies',title:'Top anime films',items:fixture.exploreEmpty?[]:titles.slice(8,14).map(t=>({...t,format:'MOVIE',totalEpisodes:1,airedEpisodes:1,releasing:false,item:{...t.item,status:'released'}}))}]};},schedule:async(query)=>{fixture.scheduleCalls.push(query);if(fixture.scheduleFail)throw Error('Schedule offline');const events=[{id:'one',airingAt:query.from+3600,episode:2,item:item('watching'),status:'watching',watched:false},{id:'two',airingAt:query.from+90000,episode:1,item:item('planned'),status:'planned',watched:true}];if(fixture.scheduleSoon&&query.until>fixture.scheduleSoon&&query.from<=fixture.scheduleSoon)return {events:[{id:'soon',airingAt:fixture.scheduleSoon,episode:7,item:item('watching'),status:'watching',watched:false}],tracked:2,unmatched:[],truncated:false};return {events:fixture.scheduleEmpty?[]:events.filter(event=>query.status==='all'||event.status===query.status),tracked:2,unmatched:[],truncated:false};}},
 library:{files:async()=>[]},
 media:{details:async ref=>screen(ref.kind),resolvePlayback:async ref=>ref.kind==='movie'?[stream('main-film')]:[stream('s1e1',1),...(fixture.missingEpisode?[]:[stream('s2e1',2)])]},
 manga:{
   sources:async()=>[{id:'fixture',name:'Manga source'}],
   recent:async()=>({entries:[{book:mangaBook,progress:mangaProgress}],unreadable:0,truncated:false}),
   bookmarks:async()=>[],
   resolve:async()=>mangaBook,
   book:async()=>mangaBook,
   cover:async()=>mangaBook,
   progress:async()=>mangaProgress,
   chapters:async()=>[{id:'one',title:'Chapter 1',chapter:'1',index:0},{id:'two',title:'Chapter 2',chapter:'2',index:1}],
   pages:async(_provider,_book,chapter)=>{fixture.readerChapter=chapter;return Array.from({length:10},(_,index)=>({handle:chapter+'-'+index,index}));},
   image:async()=>poster,
   save:async()=>{},
 },
 watchlist:{list:async()=>structuredClone(fixture.watchlist),add:async(item,status='planned')=>{const old=fixture.watchlist.find(row=>row.ref.sourceId===item.sourceId);if(old){old.status=status;old.updatedAt=Date.now();}else fixture.watchlist.push({ref:item,snapshot:item,status,addedAt:Date.now(),updatedAt:Date.now()});return structuredClone(fixture.watchlist);},remove:async()=>{}},
 history:{list:async()=>structuredClone(fixture.history),add:async(input)=>{fixture.historyWrites.push(input);return []; }},
 progress:{all:async()=>structuredClone(fixture.progress),save:async(input)=>{fixture.saves.push(input);const result={...input,percent:input.positionSeconds/input.durationSeconds,completed:input.positionSeconds/input.durationSeconds>=.9,updatedAt:Date.now()};fixture.progress[input.ref.source+':anime:'+input.ref.sourceId+'#'+input.episodeId]=result;return result;}},
 playlists:{list:async()=>fixture.lists,mutate:async()=>fixture.lists},
 };
 </script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
 const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');
 app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');
 app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{offscreen:true,contextIsolation:false,nodeIntegration:false}});
 win.webContents.on("console-message",event=>{if(event.level==="error")console.error(event.message);});
 const run=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(error){throw Error(code+" | "+error.message);}};
 const until=async(code)=>{for(let i=0;i<200;i++){if(await run("Boolean("+code+")"))return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+code);};
 const click=label=>run('Array.from(document.querySelectorAll("button")).find(button=>button.textContent.trim()==='+JSON.stringify(label)+').click()');
 const select=async(label,value)=>run('(()=>{const el=Array.from(document.querySelectorAll("select")).find(el=>el.getAttribute("aria-label")==='+JSON.stringify(label)+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');
 try{await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});
 const button=(label)=>'[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==='+JSON.stringify(label)+')';
 // Actions other than the main one live in a menu that mounts when opened.
 const menu=async(title)=>{await until(button('More for '+title));await run(button('More for '+title)+'.click()');await until('document.querySelector(".cine-menu:popover-open")?.children.length>0');};
 const removeEntry=async(title)=>{await menu(title);await run(button('Remove '+title+' from Continue')+'.click()');};
 await until('document.querySelector("#continue-heading") && document.querySelector(".cine-hero .cine-title")');
 await until('document.querySelector("#trending-heading") && document.querySelectorAll(".cine-poster").length>=5');
 assert.equal(await run('document.querySelector(".cine-hero .cine-title").textContent'),'Fixture Manga','The most recent title leads, whatever its kind');
 assert.equal(await run('document.querySelector("#continue-heading").textContent'),'Also in progress');
 assert.equal(await run('!!document.querySelector(".nova-home .cine-card progress")'),true);
 assert.equal(await run('document.querySelector("#airing-heading").closest("section").textContent.includes("Watching Anime")'),true);
 await menu('Fixture Manga');
 await select('Streaming extension','ext-two');
 await until('fixture.location.search==="?source=ext-two" && [...document.querySelectorAll("select")].find(el=>el.getAttribute("aria-label")==="Streaming extension")?.value==="ext-two"');
 await run('document.querySelector(".cine-menu:popover-open").hidePopover()');
 await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true}))');
 await until('document.querySelector("dialog[open] input")===document.activeElement');
 await run('(()=>{const input=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"anime & manga");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
 await until('[...document.querySelectorAll("[role=option]")].some(option=>option.textContent.includes("anime & manga"))');
 await run('[...document.querySelectorAll(".quick-search-tabs button")].find(button=>button.textContent==="Anime").click()');
 await run('[...document.querySelectorAll("dialog[open] [role=option]")].at(-1).click()');
 await until('fixture.location.pathname==="/anime"');
 assert.equal(await run('new URLSearchParams(fixture.location.search).get("source")'),'ext-two');
 assert.equal(await run('new URLSearchParams(fixture.location.search).get("q")'),'anime & manga');
 await run('[...document.querySelectorAll(".cine-nav a")].find(link=>link.getAttribute("href")==="/library").click()');
 await until('fixture.location.pathname==="/library" && document.querySelector(".cine-top [aria-haspopup=dialog]")');
 await run('document.querySelector(".cine-top [aria-haspopup=dialog]").click()');
 await until('document.querySelector("dialog[open] [role=option]")');
 const previousMode=await run('document.documentElement.dataset.colorMode');
 await run('(()=>{const input=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"mode");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
 await until('document.querySelector("dialog[open] [role=option]")?.textContent.includes("Switch to")');
 await run('document.querySelector("dialog[open] [role=option]").click()');
 await until('document.documentElement.dataset.colorMode!=='+JSON.stringify(previousMode));
 await run('(()=>{const input=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"anything");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
 await until('document.querySelector("dialog[open] [role=option]")?.textContent.includes("anything")');
 await run('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
 await until('fixture.location.pathname==="/search" && fixture.location.search==="?q=anything"');
 await run('[...document.querySelectorAll(".cine-nav a")].find(link=>link.getAttribute("href")==="/").click()');
 await until('fixture.location.pathname==="/" && document.querySelector(".nova-home")');
 await run('fixture.navigate("/?source=ext-one")');await menu('Fixture Manga');
 await until('[...document.querySelectorAll("select")].find(el=>el.getAttribute("aria-label")==="Streaming extension")?.value==="ext-one"');
 await run('document.querySelector(".cine-menu:popover-open").hidePopover()');
 console.log('PASS Home leads with the latest title, mixed progress row, airing week, shared Ctrl+K search, source retention, theme switch, and top navigation');
 const resumable=button('Resume Watching Anime');
 await until(resumable);await removeEntry('Watching Anime');await until('!'+resumable);
 assert.equal(await run('fixture.watchlist[0].status'),'watching');assert.equal(await run('fixture.progress["anilist:anime:watching#stable-1"].percent'),.3);
 await click('Undo');await until(resumable);
 await removeEntry('Watching Anime');await until('Object.keys(fixture.dismissed).length===1');
 await run('fixture.navigate("/discover")');await until('document.querySelector("#explore-trending-heading")');await run('fixture.navigate("/")');await until('document.querySelector(".nova-home #airing-heading") && document.querySelector("#list-watching-heading")');
 assert.equal(await run('!!'+resumable),false);
 await run('fixture.progress["anilist:anime:watching#stable-1"].updatedAt=Date.parse("2026-11-03");fixture.dismissed={};fixture.cache.invalidateQueries({queryKey:["continue-shelf"]})');await until(resumable);
 await removeEntry('Watching Anime');await until('!'+resumable);
 await run('fixture.progress["anilist:anime:watching#stable-1"].updatedAt=Date.now()+1;fixture.cache.invalidateQueries({queryKey:["progress"]})');await until(resumable);
 await run('fixture.dismissFailure=true');await removeEntry('Watching Anime');await until('document.body.textContent.includes("Fixture dismissal failed")');assert.equal(await run('!!'+resumable),true);await run('fixture.dismissFailure=false');
 console.log('PASS anime Continue dismissal, Undo, remount, resumed activity and persistence error without list/progress loss');
 assert.equal(await run('document.querySelector("#list-watching-heading").textContent'),'Currently watching');
 assert.equal(await run('document.querySelector("#list-planned-heading").parentElement.parentElement.textContent.includes("Planned Anime")'),true);
 await run('Array.from(document.querySelectorAll("button")).find(button=>button.getAttribute("aria-label")==="Resume Watching Anime").click()');await until('fixture.opens.length===1');assert.equal(await run('fixture.opens[0].source'),'ext-one');await until('fixture.player.queue.length===1');assert.equal(await run('fixture.player.startAt'),30);
 await run('fixture.player.close()');await menu('Watching Anime');await select('Streaming extension','ext-two');await until('fixture.location.search==="?source=ext-two"');
 await run('document.querySelector(".cine-menu:popover-open").hidePopover();'+resumable+'.click()');await until('fixture.player.queue.length===1');
 assert.equal(await run('fixture.opens.some(row=>row.source==="ext-two")'),false,'A title keeps the source it was last played from');
 await run('document.querySelector("#list-watching-heading").closest("section").querySelectorAll("button.cine-card-more")[0].click()');await until('[...document.querySelectorAll("select")].some(el=>el.getAttribute("aria-label")==="List status for Watching Anime")');
 await select('List status for Watching Anime','completed');await until('fixture.watchlist[0].status==="completed" && !document.querySelector("#list-watching-heading")?.closest("section").textContent.includes("Watching Anime")');
 await run('fixture.progress["anilist:anime:55#legacy"]={ref:fixture.item("55"),episodeId:"legacy",percent:.4,positionSeconds:40,durationSeconds:100,completed:false,updatedAt:40};fixture.cache.invalidateQueries({queryKey:["progress"]})');await until('document.getElementById("root").textContent.includes("Anime 55")');
 console.log('PASS Home saved-list shelves, status changes, real progress, legacy title recovery and resume handoff');
 await run('fixture.player.close();fixture.addScreenProgress();fixture.cache.invalidateQueries({queryKey:["progress"]})');
 await until(button('Resume Fixture Movie'));await run(button('Resume Fixture Movie')+'.click()');
 await until('fixture.player.item?.title==="Fixture Movie"');assert.equal(await run('fixture.player.startAt'),123.75);
 await run('fixture.player.close();'+button('Resume Fixture Show')+'.click()');
 await until('fixture.player.item?.title==="Fixture Show"');assert.equal(await run('fixture.player.startAt'),456.5);
 assert.equal(await run('fixture.player.queue[fixture.player.index].season'),2);
 await run('fixture.player.close();fixture.missingEpisode=true;'+button('Resume Fixture Show')+'.click()');
 await until('[...document.querySelectorAll(".nova-home [role=alert]")].some(e=>e.textContent.includes("saved playback source is unavailable"))');
 assert.equal(await run('fixture.player.item'),null);
 console.log('PASS Home movie and TV exact timestamp, season identity and unavailable episode handling');
 for (const title of ['Fixture Movie','Fixture Show']) {
   await removeEntry(title);
   await until('!('+button('Resume '+title)+')');
   await run('[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Undo").click()');
   await until(button('Resume '+title));
 }
 assert.equal(await run('fixture.progress.movie.positionSeconds'),123.75);
 assert.equal(await run('fixture.progress.tv.positionSeconds'),456.5);
 console.log('PASS Movies and TV can be removed or restored independently without changing playback progress');
 await until(button('Continue reading Fixture Manga'));await run(button('Continue reading Fixture Manga')+'.click()');
 await until('fixture.readerChapter==="two" && document.querySelector("input[aria-label^=Reading]")?.value==="7"');
 await run('[...document.querySelectorAll(".reader button")].find(e=>e.textContent.trim()==="Home").click()');await until(button('Continue reading Fixture Manga'));
 await until('document.activeElement?.getAttribute("aria-label")==="Continue reading Fixture Manga"');
 console.log('PASS Home manga opens the saved chapter and page and Back restores the cover');
 await run('fixture.navigate("/discover?source=ext-two")');await until('document.querySelectorAll("#explore-trending-heading").length===1');
 assert.equal(await run('document.querySelector("[data-screen-shelf=explore-trending] .cine-card-detail").textContent.includes("3 of 12 aired")'),true);assert.equal(await run('document.querySelector(".cine-hero").textContent.includes("3 of 12 aired")'),true);
 assert.equal(await run('document.querySelector(".anime-hub-tabs [aria-current=page]").textContent'),'Discover');
 await run(button('Next Trending right now')+'.click()');await until('document.querySelector("[data-screen-shelf=explore-trending]").scrollLeft>0');
 const old=await run('document.querySelector(".cine-title").textContent');await run('document.querySelectorAll(".anime-switcher button")[1].click()');await until('document.querySelector(".cine-title").textContent!=='+JSON.stringify(old));
 await run(button('More for Anime 1')+'.click()');await until(button('Save Anime 1 to Watch later'));await run(button('Save Anime 1 to Watch later')+'.click()');await until('fixture.watchlist.some(row=>row.ref.sourceId==="1" && row.status==="planned")');
 await run('document.querySelector("main").scrollTop=400');
 await select('Genre','Action');await until('fixture.exploreCalls.at(-1).genre===\"Action\"');await select('Release year','2026');await until('fixture.exploreCalls.at(-1).year===2026');await select('Release status','FINISHED');await until('fixture.exploreCalls.at(-1).status===\"FINISHED\"');await select('Season','SUMMER');await until('fixture.exploreCalls.at(-1).season===\"SUMMER\"');await select('Format','MOVIE');
 await until('fixture.exploreCalls.at(-1).format==="MOVIE"');assert.equal(await run('fixture.exploreCalls.at(-1).genre'),'Action');assert.equal(await run('fixture.exploreCalls.at(-1).year'),2026);assert.equal(await run('fixture.location.search.includes("status=FINISHED")'),true);
 await until('document.querySelector("h1").textContent==="Summer 2026 Action films" && document.querySelector(".anime-grid .anime-title-tile")');assert.equal(await run('!!document.querySelector(".cine-hero")'),false);assert.equal(await run('document.querySelector("main").scrollTop'),0);
 assert.equal(await run('(()=>{const keys=[...document.querySelectorAll(".anime-title-tile .cine-card-name")].map(a=>a.textContent);const grid=[...document.querySelectorAll(".anime-grid .cine-card-name")].map(a=>a.textContent);return grid.length>0&&keys.slice(grid.length).every(name=>!grid.includes(name))})()'),true,'Shelves repeat titles from the grid');
 await click('Clear filters');await until('document.querySelector("#explore-trending-heading")');assert.equal(await run('fixture.exploreCalls.at(-1).genre'),'Action');
 await run('fixture.exploreFail=true;fixture.navigate("/discover?source=ext-two&q=failure")');await until('document.getElementById("root").textContent.includes("Discovery offline")');await run('fixture.exploreFail=false');await click('Retry');await until('document.querySelector(".anime-grid .anime-title-tile")');
 await run('fixture.exploreEmpty=true;fixture.navigate("/discover?source=ext-two&q=unmatched")');await until('document.getElementById("root").textContent.includes("No anime match these filters")');await run('fixture.exploreEmpty=false');await click('Clear filters');await until('!!document.querySelector("#explore-trending-heading")');
 console.log('PASS Discover dropdown filters, URL state, airing/count metadata, carousel, hero and saved-list actions');
 await run('fixture.navigate("/schedule?source=ext-two&date=2026-11-04&first=1")');await until('document.querySelectorAll(".schedule-day").length===7');
 assert.equal(await run('document.querySelectorAll(".schedule-episode").length'),1);
 assert.equal(await run('document.querySelector(".schedule-day h3 span")?.textContent'),'Mon');
 const day=await run('document.querySelector(".schedule-week").textContent');await run('fixture.navigate("/schedule?source=ext-two&first=1")');await until('document.querySelector(".schedule-day[aria-current=date]")');await run('fixture.navigate("/schedule?source=ext-two&date=2026-11-04&first=1")');await until('document.querySelector(".schedule-week")?.textContent==='+JSON.stringify(day));
 assert.equal(await run('document.querySelector(".anime-hub-tabs [aria-current=page]").textContent'),'Schedule');
 assert.equal(await run('[...document.querySelectorAll(".cine-pill-toggle")].map(b=>b.textContent+b.getAttribute("aria-pressed")).join()'),'Show watched1false');await run('document.querySelector(".cine-pill-toggle").click()');await until('document.querySelectorAll(".schedule-episode").length===2');assert.equal(await run('fixture.location.search.includes("watched=true")'),true);
 await select('Schedule list status','planned');await until('document.querySelectorAll(".schedule-episode").length===1 && document.querySelector(".schedule-episode").textContent.includes("Planned Anime")');
 await select('Week begins','0');await until('document.querySelector(".schedule-day h3 span")?.textContent==="Sun"');assert.equal(await run('localStorage.getItem("vestra-calendar-first-day")'),'0');
 const from=await run('fixture.scheduleCalls.at(-1).from');await run('Array.from(document.querySelectorAll("button")).find(button=>button.getAttribute("aria-label")==="Next week").click()');await until('fixture.scheduleCalls.at(-1).from>'+from);
 await run('fixture.scheduleEmpty=true');await run('Array.from(document.querySelectorAll("button")).find(button=>button.getAttribute("aria-label")==="Next week").click()');await until('document.getElementById("root").textContent.includes("Nothing airs this week")');await run('fixture.scheduleEmpty=false');
 await run('fixture.scheduleFail=true');await run('Array.from(document.querySelectorAll("button")).find(button=>button.getAttribute("aria-label")==="Next week").click()');await until('document.getElementById("root").textContent.includes("Schedule offline")');await run('fixture.scheduleFail=false');await click('Retry schedule');await until('document.querySelectorAll(".schedule-day").length===7');
 await run('fixture.scheduleSoon=Math.floor(Date.now()/1000)+7230;fixture.cache.invalidateQueries({queryKey:["anime-calendar","next-seven-days"]})');await until('document.querySelector(".schedule-next")?.textContent.includes("in 2 hours")');assert.equal(await run('/^Episode 7 airs (today|tonight|tomorrow) /.test(document.querySelector(".schedule-next").textContent)'),true);assert.equal(await run('document.querySelector("h1.cine-title").textContent'),await run('fixture.item("watching").title'));await run('fixture.scheduleSoon=0');
 console.log('PASS weekly calendar, week-begin preference, list status, watched switch, navigation and retries');
 if(process.env.VESTRA_HUB_SCREENSHOTS){const fs=require('node:fs'),path=require('node:path');fs.mkdirSync(process.env.VESTRA_HUB_SCREENSHOTS,{recursive:true});for(const [name,url] of [['home','/?source=ext-one'],['discover','/discover?source=ext-one'],['schedule','/schedule?source=ext-one&date=2026-11-04&first=1&watched=true']]){await run('fixture.navigate('+JSON.stringify(url)+')');await until('document.querySelector(".cine-page")');for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,300));assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,name+' overflows '+width);fs.writeFileSync(path.join(process.env.VESTRA_HUB_SCREENSHOTS,name+'-'+width+'.png'),(await win.webContents.capturePage()).toPNG());}}}
 await run('fixture.watchlist.push({ref:fixture.item("persist"),snapshot:fixture.item("persist"),status:"planned",addedAt:1,updatedAt:1});fixture.navigate("/persistence")');await until('typeof fixture.setPlayback==="function"');
 await run('fixture.setPlayback(previous=>({...previous,position:45}))');await new Promise(r=>setTimeout(r,50));
 await run('fixture.setPlayback({item:fixture.item("persist"),episodeId:"ep-five",episodeNumber:5,sessionId:2,position:99,duration:100,ready:false})');await until('fixture.saves.some(save=>save.episodeId==="ep-four")');assert.equal(await run('fixture.saves.find(save=>save.episodeId==="ep-four").positionSeconds'),45);await until('fixture.watchlist.find(row=>row.ref.sourceId==="persist").status==="watching"');await run('fixture.watchlist.find(row=>row.ref.sourceId==="persist").status="completed"');
 await run('fixture.setPlayback(previous=>({...previous,position:30,ready:true}))');await new Promise(r=>setTimeout(r,50));await run('fixture.setPlayback({item:null,episodeId:null,episodeNumber:null,sessionId:3,position:0,duration:0,ready:false})');await until('fixture.historyWrites.some(save=>save.episodeId==="ep-five")');
 assert.equal(await run('fixture.saves.find(save=>save.episodeId==="ep-five").positionSeconds'),30);assert.equal(await run('fixture.historyWrites.find(save=>save.episodeId==="ep-five").episodeNumber'),5);
 assert.equal(await run('fixture.watchlist.find(row=>row.ref.sourceId==="persist").status'),'completed');
 console.log('PASS playback-session cleanup saves the previous episode and snapshot; unready sessions do not borrow old positions');
 await run('fixture.navigate("/discover");fixture.settingsFail=true;fixture.cache.resetQueries({queryKey:["settings"]})');
 await until('document.getElementById("root").textContent.includes("Discovery settings could not be loaded")');
 await run('fixture.settingsFail=false');await click('Retry settings');await until('!!document.querySelector("#explore-trending-heading")');
 console.log('PASS Discover remains usable with offline Chromium state and settings failures show a retry');
 win.destroy();app.exit(0);
 }catch(error){console.error(error);win.destroy();app.exit(1);}});
 `,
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
      reject(Error("Anime hub UI fixture timed out"));
    }, 90000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (code !== 0) throw Error(`Anime hub UI fixture failed (${code})`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
