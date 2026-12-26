import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const scratch = await mkdtemp(join(nova, "node_modules/.library-ui-"));
try {
  await build({
    stdin: {
      contents: `import {DEFAULT_SETTINGS} from "@vestra/types";window.fixtureDefaults=structuredClone(DEFAULT_SETTINGS);fixtureDefaults.app.setup="hidden";import {createQueryClient} from "./renderer/src/lib/query-client";import {createRoot} from 'react-dom/client';import {QueryClientProvider,useQueryClient} from '@tanstack/react-query';import {MemoryRouter,Routes,Route,useNavigate,useLocation} from 'react-router';import {AppShell} from "./renderer/src/components/chrome/app-shell";import {LibraryRoute} from './renderer/src/routes/library';import {usePlayer} from './renderer/src/lib/player-store';
 function Probe(){fixture.navigate=useNavigate();fixture.location=useLocation();fixture.cache=useQueryClient();fixture.player=usePlayer();return null;}
 createRoot(document.getElementById('root')).render(<QueryClientProvider client={createQueryClient()}><MemoryRouter initialEntries={['/library']}><Probe/><Routes><Route element={<AppShell/>}><Route path='/library' element={<LibraryRoute/>}/><Route path='*' element={<p>Another page</p>}/></Route></Routes></MemoryRouter></QueryClientProvider>);`,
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
          build.onLoad({ filter: /^player$/, namespace: "bridge-fixture" }, () => ({
            contents: "export const PlayerOverlay=()=>null;",
            loader: "js",
          }));
          build.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "fixture",
            namespace: "bridge-fixture",
          }));
          build.onLoad({ filter: /^fixture$/, namespace: "bridge-fixture" }, () => ({
            contents: "export const bridge=window.fixtureBridge;",
            loader: "js",
          }));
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
 const item=(id,title,kind='anime',extra={})=>({source:kind==='anime'?'anilist':'tmdb',sourceId:id,kind,title,images:{poster,backdrop:null},rating:{score:null},genres:[],year:2020,overview:'',status:'airing',isSeries:kind!=='movie',...extra});
 const row=(value,status,addedAt=1)=>({ref:value,snapshot:value,status,addedAt,updatedAt:1});
 const saved=(value,episodeId,episodeNumber,updatedAt)=>({ref:value,episodeId,episodeNumber,positionSeconds:300,durationSeconds:1500,percent:.2,completed:false,updatedAt});
 const started=item('started','Started Anime'),film=item('film','Half Film','movie'),paused=item('paused','Paused Film','movie');
 window.fixture={opens:[],
   watchlist:[row(started,'watching'),row(item('next','Next Anime'),'watching'),{...row(paused,'paused'),updatedAt:99},row(item('done','Finished Show','tv'),'completed'),row(item('adult','Hidden Adult','anime',{isAdult:true}),'planned'),
     ...Array.from({length:40},(_,i)=>row(item('p'+i,'Planned '+String(i).padStart(2,'0'),'anime',{year:1980+i}),'planned',100-i))],
   progress:{a:saved(started,'e2',2,50),b:saved(film,'main',null,40),c:saved(paused,'main',null,20)},
   history:[{id:'1',ref:started,snapshot:started,episodeId:'e1',episodeNumber:1,watchedAt:Date.now()-86400000*3,positionSeconds:1,completed:true},{id:'2',ref:started,snapshot:started,episodeId:'e2',episodeNumber:2,watchedAt:Date.now(),positionSeconds:300,completed:false}],
   marks:[{kind:'catalogue',source:'anilist',book:{id:'30',title:'Saved Manga'},savedAt:'2026-01-01T00:00:00Z'},{kind:'source',source:'ms',book:{id:'reading',title:'Current Manga'},savedAt:'2026-01-01T00:00:00Z'}],
   files:[{item:item('local','Local Series','tv'),matched:true,totalBytes:3221225472,files:[{id:'f1',addedAt:1},{id:'f2',addedAt:2}]},{item:item('clip','holiday.mkv','movie'),matched:false,totalBytes:1048576,files:[{id:'f3',addedAt:1}]}]};
 const key=target=>JSON.stringify(target.kind==='manga'?['manga',target.source,target.book]:[target.kind,target.ref.source+':'+target.ref.kind+':'+target.ref.sourceId]);
 const off=()=>()=>{};const copy=value=>structuredClone(value);
 window.fixtureBridge={
 app:{diagnostics:async()=>({providers:[],counts:{},extensions:[]})},anilistAccount:{status:async()=>({connected:false}),onChanged:off},updates:{state:async()=>({phase:'idle'}),onChanged:off},
 settings:{get:async()=>copy(fixtureDefaults),onChanged:off},window:{isMaximized:async()=>false,onMaximizeChange:off,onMaximizedChange:off},
 continueShelf:{list:async()=>copy(fixture.dismissed??{}),dismiss:async target=>{fixture.dismissed={...fixture.dismissed,[key(target)]:Date.now()};return copy(fixture.dismissed);},restore:async target=>{delete fixture.dismissed[key(target)];return copy(fixture.dismissed);}},
 anime:{inventories:async()=>({}),snapshots:async()=>[],sources:async()=>fixture.noSources?[]:[{id:'ext-one',name:'First extension'}],open:async(source,value)=>{fixture.opens.push({source,id:value.sourceId});return {item:value,queue:[{kind:'stream',locator:'vestra-stream://x',priority:80,progressId:'e2',episode:2,label:'Episode 2'}]};}},
 library:{files:async()=>[],entries:async()=>{if(fixture.deviceFails)throw Error('Disk is unavailable');return copy(fixture.files);}},
 media:{details:async()=>{throw Error('Title lookup failed')},resolvePlayback:async ref=>[{kind:'file',locator:'C:/clip.mkv',priority:1,fileId:'main',label:ref.sourceId}]},
 manga:{sources:async()=>[{id:'ms',name:'Manga source'}],recent:async()=>({entries:[{book:{id:'reading',title:'Current Manga'},progress:{chapterId:'c',page:4,updatedAt:new Date(45).toISOString()}}],unreadable:0,truncated:false}),bookmarks:async()=>copy(fixture.marks),bookmark:async(kind,source,id)=>{fixture.marks=fixture.marks.filter(mark=>mark.book.id!==id);return copy(fixture.marks);},cover:async()=>null,image:async()=>poster},
 watchlist:{list:async()=>copy(fixture.watchlist),add:async(value,status)=>{const old=fixture.watchlist.find(entry=>entry.ref.sourceId===value.sourceId);old.status=status;old.updatedAt=Date.now();},remove:async ref=>{fixture.watchlist=fixture.watchlist.filter(entry=>entry.ref.sourceId!==ref.sourceId);}},
 history:{list:async()=>copy(fixture.history),clear:async()=>{fixture.history=[];}},progress:{all:async()=>copy(fixture.progress)},playlists:{list:async()=>[]},
 };
 // The film was only ever played, never saved, so its title comes from history.
 fixture.history.push({id:'3',ref:film,snapshot:film,episodeId:'main',watchedAt:40,positionSeconds:300,completed:false});
 </script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
 const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');
 app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');
 app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1200,height:800,webPreferences:{offscreen:true,contextIsolation:false,nodeIntegration:false}});
 win.webContents.on("console-message",event=>{if(event.level==="error")console.error(event.message);});
 const run=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(error){throw Error(code+" | "+error.message);}};
 const until=async(code)=>{for(let i=0;i<200;i++){if(await run("Boolean("+code+")"))return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+code+' | '+await run('document.querySelector("main").innerText.slice(0,400)'));};
 const control=(name)=>'[...document.querySelectorAll("main a,main button,main select")].find(e=>(e.getAttribute("aria-label")??e.textContent.trim())==='+JSON.stringify(name)+')';
 const press=async(name)=>{await until(control(name));await run(control(name)+'.click()');};
 const choose=async(name,value)=>{await until(control(name));await run('(()=>{const el='+control(name)+';el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');};
 const titles=()=>run('[...document.querySelectorAll(".library-poster .cine-card-name")].map(e=>e.textContent)');
 const shows=async(expected)=>{await until('JSON.stringify([...document.querySelectorAll(".library-poster .cine-card-name")].map(e=>e.textContent))==='+JSON.stringify(JSON.stringify(expected)));};
 const menu=async(title,action)=>{await press('More for '+title);await until('document.querySelector(".cine-menu:popover-open")?.children.length>0');await press(action);};
 try{await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});
 await shows(['Started Anime','Current Manga','Half Film','Next Anime']);
 assert.match(await run(control('Details for Started Anime')+'.closest("article").innerText'),/Episode 2, 20 min left/);
 console.log('PASS In progress mixes anime, films and manga, newest first, and respects a later On hold');
 await press('Resume Started Anime');await until('fixture.opens.length===1 && fixture.player.item?.sourceId==="started"');
 await press('Resume Half Film');await until('fixture.player.item?.sourceId==="film"');
 await run('fixture.player.close()');
 await menu('Half Film','Remove Half Film from Continue');await until('!'+control('Details for Half Film'));
 await press('Undo');await until(control('Details for Half Film'));
 console.log('PASS posters resume playback, and removing one can be undone');

 await press('Planned');await until('document.querySelectorAll(".library-poster").length===41');
 let names=await titles();
 assert.ok(names.includes('Saved Manga'));assert.ok(!names.includes('Current Manga'),'A manga being read is not also planned');assert.ok(!names.includes('Hidden Adult'));
 assert.match(await run('fixture.location.search'),/list=planned/);
 await choose('Media type','manga');await shows(['Saved Manga']);
 await menu('Saved Manga','Remove Saved Manga from your list');await until('document.querySelector(".library-empty")');
 await run('fixture.navigate("/library?list=planned&kind=movie")');await until('document.querySelector(".library-empty")?.textContent.includes("No films here")');
 await press('Show all media');await until('document.querySelectorAll(".library-poster").length===40');
 await choose('Sort by','release');await until('document.querySelector(".cine-card-name").textContent==="Planned 39"');
 await choose('Sort by','alphabetical');await until('document.querySelector(".cine-card-name").textContent==="Planned 00"');
 console.log('PASS Planned includes manga bookmarks, filters, sorts and hides adult titles');

 await run('document.querySelector("main").scrollTop=900');
 await press('Details for Planned 20');await until('fixture.location.pathname.includes("/media/")');
 await run('fixture.navigate(-1)');
 await until('document.activeElement?.getAttribute("aria-label")==="Details for Planned 20" && document.querySelector("main").scrollTop===900');
 console.log('PASS Back returns to the same poster and scroll position');

 await run('document.querySelector("main").scrollTop=0');
 await press('More for Planned 03');await choose('List status for Planned 03','completed');
 await until('!'+control('Details for Planned 03'));
 await press('Finished');await shows(['Planned 03','Finished Show']);
 await press('On hold');await shows(['Paused Film']);
 console.log('PASS changing a status moves the title to the matching list');

 await press('On this device');await shows(['Local Series','holiday.mkv']);
 const text=await run('document.querySelector("main").innerText');
 assert.match(text,/2 files, 3.0 GB/);assert.match(text,/Needs identifying/);
 await press('Play holiday.mkv');await until('fixture.player.item?.sourceId==="clip"');await run('fixture.player.close()');
 await press('Choose an episode of Local Series');await until('fixture.location.pathname==="/media/tmdb/tv/local"');
 await run('fixture.deviceFails=true;fixture.cache.removeQueries({queryKey:["library-entries"]});fixture.cache.removeQueries({queryKey:["library","entries"]});fixture.navigate("/library?list=device")');
 await until('document.querySelector("main").innerText.includes("Disk is unavailable")');
 await run('fixture.deviceFails=false');await press('Try again');await shows(['Local Series','holiday.mkv']);
 console.log('PASS local files play or open, unidentified files stay visible and a failed read can be retried');

 await press('History');await shows(['Started Anime','Half Film']);
 assert.match(await run('document.querySelector(".library-poster").innerText'),/Episode 2, today/);
 await press('Clear history…');assert.equal(await run('fixture.history.length'),3,'Clearing asks first');
 await press('Keep it');await press('Clear history…');await press('Clear history');
 await until('document.querySelector("main").innerText.includes("Nothing watched yet")');
 console.log('PASS History shows each title once and asks before clearing');

 await run('fixture.noSources=true;fixture.cache.invalidateQueries({queryKey:["anime-sources"]});fixture.navigate("/library?source=gone")');
 await press('Open Started Anime to resume');await until('fixture.location.search.includes("chooseSource=1")');
 for(const width of [1200,700,420]){await run('fixture.navigate("/library?list=planned")');win.setContentSize(width,800);await new Promise(r=>setTimeout(r,150));assert.equal(await run('document.documentElement.scrollWidth<=innerWidth && document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth'),true,'Library overflows at '+width);}
 console.log('PASS a missing source is explained and the page fits narrow windows');
 app.exit(0);}catch(error){console.error(error);app.exit(1);}});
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
      reject(Error("Library UI fixture timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (code !== 0) throw Error(`Library UI fixture failed (${code})`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
