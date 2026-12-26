import { build } from "esbuild";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
const nova = resolve("apps/nova"),
  scratch = await mkdtemp(join(nova, "node_modules/.recovery-ui-"));
// Twenty seconds of one colour, for the built-in player to really play.
const CLIP =
  "data:video/webm;base64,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";
try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter,useLocation,useNavigate} from 'react-router';import {DEFAULT_SETTINGS} from '@vestra/types';import {PlayerOverlay} from './renderer/src/components/player/player-overlay';import {usePlayer} from './renderer/src/lib/player-store';fixture.defaults=structuredClone(DEFAULT_SETTINGS);fixture.player=usePlayer;function Location(){const location=useLocation();fixture.path=location.pathname+location.search;fixture.navigate=useNavigate();return null;}usePlayer.getState().open(fixture.item,fixture.queue,0,40);createRoot(document.getElementById('root')).render(<QueryClientProvider client={fixture.cache=new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={['/media/anilist/anime/42?source=ext-first']}><Location/><PlayerOverlay/></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    loader: { ".png": "dataurl" },
    outfile: join(scratch, "fixture.js"),
    tsconfig: join(nova, "renderer/tsconfig.json"),
    plugins: [
      {
        name: "bridge",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "bridge",
            namespace: "fixture",
          }));
          b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const bridge=window.fixture.bridge",
          }));
        },
      },
    ],
  });
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html><body><div id="root"></div><script>
window.fixture={opens:[],saves:[],defaults:null,item:{source:'anilist',kind:'anime',sourceId:'42',title:'A quiet journey',images:{},rating:{}},queue:[{kind:'stream',locator:'vestra-stream://fixture',streamingProvider:'ext-first',progressId:'episode-7',episode:7,season:2}],state:{running:true,idle:true,paused:false,position:0,duration:0,volume:1,muted:false,speed:1,subtitleDelay:0,subtitleScale:1,ended:false,tracks:[],chapters:[],subtitleVisible:true,error:null}};
fixture.push=patch=>{Object.assign(fixture.state,patch);fixture.listener?.(structuredClone(fixture.state))};
fixture.bridge={anime:{sources:async()=>fixture.providers??[],open:async id=>({queue:fixture.replacements[id]})},settings:{get:async()=>structuredClone(fixture.defaults)},screen:{sources:async()=>fixture.tvProviders??[]},media:{resolvePlayback:async(ref,id)=>ref.kind==="tv"?(fixture.tvQueues?.[id]??[]):ref.kind==="movie"?(fixture.movieQueues?.[id]??[]):[],skipTimes:async()=>[],streamQualities:async()=>[]},progress:{all:async()=>({}),save:async value=>{fixture.saves.push(value);return {percent:value.positionSeconds/value.durationSeconds,completed:false}}},history:{add:async()=>{}},watchlist:{list:async()=>[]},window:{isFullscreen:async()=>false,setFullscreen:async()=>{}},mpv:{status:async()=>({available:true}),setRect:async()=>{},onState:listener=>{fixture.listener=listener;return()=>{fixture.listener=null}},subscribe:async()=>structuredClone(fixture.state),open:async request=>{fixture.opens.push(request);if(fixture.blockOpen)return new Promise(()=>{});fixture.push({idle:false,loading:false,position:request.startSeconds,duration:900,error:null})},close:async()=>{}},player:{setNowPlaying:async value=>{fixture.nowPlaying=value},onQuality:()=>()=>{},onAnimeProvider:listener=>{fixture.chooseProvider=listener;return()=>{fixture.chooseProvider=null}},onCommand:listener=>{fixture.command=listener;return()=>{fixture.command=null}}}};
</script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');app.whenReady().then(async()=>{let win;try{win=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false}});win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message)});await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});const run=s=>win.webContents.executeJavaScript(s),wait=async s=>{for(let n=0;n<160;n++){if(await run('Boolean('+s+')'))return;await new Promise(r=>setTimeout(r,30));}throw Error('Timed out '+s)};
await wait('fixture.opens.length===1 && fixture.nowPlaying?.loading===false');assert.equal(await run('fixture.opens[0].startSeconds'),40);
await run('fixture.push({position:125,idle:false,error:null})');await new Promise(r=>setTimeout(r,50));await run('fixture.push({position:0,idle:true,error:"Playback stopped: error"})');await wait('document.querySelector("[role=alert]")');await run('fixture.command("retry")');await wait('fixture.opens.length===2 && fixture.nowPlaying?.loading===false');assert.equal(await run('fixture.opens[1].startSeconds'),125);
await run('fixture.push({position:162,idle:false,error:null})');await new Promise(r=>setTimeout(r,50));await run('fixture.push({position:0,idle:true,error:"Playback stopped: error"})');await wait('document.querySelector("[role=alert]")');await run('[...document.querySelectorAll("button")].find(b=>b.textContent==="Choose another source").click()');await wait('fixture.path.includes("chooseSource=1")');assert.equal(await run('fixture.player.getState().item'),null);assert.equal(await run('new URLSearchParams(fixture.path.split("?")[1]).get("resumeEpisode")'),'7');assert.equal(await run('new URLSearchParams(fixture.path.split("?")[1]).get("resumeSeason")'),'2');assert.equal(await run('new URLSearchParams(fixture.path.split("?")[1]).get("resumeAt")'),'162');
console.log('PASS actual player retry preserves the last position and source recovery carries the same episode and season');
await run('fixture.providers=[{id:"ext-first",name:"First"},{id:"ext-second",name:"Second"},{id:"ext-missing",name:"Missing"}];fixture.replacements={"ext-missing":[{...fixture.queue[0],season:1}],"ext-second":[{...fixture.queue[0],season:1},{...fixture.queue[0],locator:"vestra-stream://other",streamingProvider:"ext-second"},{...fixture.queue[0],episode:8,locator:"vestra-stream://other-next",streamingProvider:"ext-second"}]};fixture.cache.invalidateQueries({queryKey:["anime-sources"]});fixture.player.getState().open(fixture.item,fixture.queue,0,162)');
await wait('fixture.opens.length===3 && fixture.nowPlaying?.animeProviders?.options.length===3');
await run('fixture.chooseProvider({id:"ext-second",sessionId:fixture.nowPlaying.sessionId-1})');
assert.equal(await run('fixture.player.getState().queue.length'),1);
await run('fixture.chooseProvider({id:"ext-missing",sessionId:fixture.nowPlaying.sessionId})');
await wait('fixture.nowPlaying?.animeProviders?.error?.includes("no matching episode")');
assert.equal(await run('fixture.opens.length'),3);
await run('fixture.push({position:188,idle:false,error:null})');await new Promise(r=>setTimeout(r,50));
await run('fixture.chooseProvider({id:"ext-second",sessionId:fixture.nowPlaying.sessionId})');
await wait('fixture.opens.length===4 && fixture.nowPlaying?.animeProviders?.active==="ext-second"');
assert.equal(await run('fixture.opens[3].startSeconds'),188);
assert.equal(await run('fixture.player.getState().index'),1);
assert.equal(await run('localStorage.getItem("vestra:show-provider:anilist:anime:42")'),'ext-second');
assert.equal(await run('new URLSearchParams(fixture.path.split("?")[1]).get("source")'),'ext-second');
await run('fixture.command("next")');await wait('fixture.opens.length===5');
assert.equal(await run('fixture.opens[4].streamLocator'),'vestra-stream://other-next');
console.log('PASS in-player provider changes keep the exact episode and position, remember the provider, and use its queue for Next');
await run('fixture.player.getState().open(fixture.item,[])');
await wait('Array.from(document.querySelectorAll("section")).some(el=>el.getAttribute("aria-label")==="Playback providers")');
await run('Array.from(document.querySelectorAll("section")).find(el=>el.getAttribute("aria-label")==="Playback providers").querySelectorAll("li button")[1].click()');
await wait('fixture.opens.length===6');
assert.equal(await run('fixture.opens[5].streamLocator'),'vestra-stream://fixture');
console.log('PASS the player can choose a provider before any episode has loaded');
await run('fixture.tvItem={...fixture.item,kind:"tv"};fixture.tvProviders=[{id:"ext-first",name:"TV First"},{id:"ext-second",name:"TV Second"}];fixture.tvQueues={"ext-second":[{...fixture.queue[0],season:1,streamingProvider:"ext-second"},{...fixture.queue[0],locator:"vestra-stream://tv-second",progressId:"tv-new",streamingProvider:"ext-second"},{...fixture.queue[0],episode:8,locator:"vestra-stream://tv-next",streamingProvider:"ext-second"},{...fixture.queue[0],kind:"file",streamingProvider:null}]};fixture.navigate("/media/anilist/tv/42");fixture.player.getState().open(fixture.tvItem,fixture.queue,0,162)');
await wait('fixture.opens.length===7 && fixture.nowPlaying?.animeProviders?.options[1]?.name==="TV Second" && fixture.nowPlaying.loading===false');
await run('fixture.push({position:207,idle:false,error:null})');await new Promise(r=>setTimeout(r,50));
await run('fixture.chooseProvider({id:"ext-second",sessionId:fixture.nowPlaying.sessionId});fixture.blockOpen=true');
await wait('fixture.opens.length===8 && fixture.nowPlaying?.animeProviders?.active==="ext-second"');
assert.equal(await run('fixture.opens[7].startSeconds'),207);
assert.equal(await run('fixture.player.getState().index'),1);
assert.equal(await run('fixture.player.getState().queue.length'),3);
assert.equal(await run('localStorage.getItem("vestra:show-provider:anilist:tv:42")'),'ext-second');
await run('fixture.command("close")');
await wait('fixture.saves.some(entry=>entry.episodeId==="tv-new" && entry.positionSeconds===207)');
await run('fixture.blockOpen=false;fixture.player.getState().open(fixture.tvItem,fixture.tvQueues["ext-second"].slice(0,3),1,207)');
await wait('fixture.opens.length===9');
await run('fixture.command("next")'); await wait('fixture.opens.length===10');
assert.equal(await run('fixture.opens[9].streamLocator'),'vestra-stream://tv-next');
console.log('PASS TV switches keep season, episode, and timestamp, save the new provider checkpoint before load, and use its queue for Next');
await run('fixture.movie={...fixture.item,kind:"movie"};fixture.filmSource={kind:"stream",streamingProvider:"ext-first",locator:"vestra-stream://film",progressId:"film-old"};fixture.movieQueues={"ext-second":[{...fixture.filmSource,streamingProvider:"ext-second",locator:"vestra-stream://film-new",progressId:"film-new"},{...fixture.filmSource,streamingProvider:"ext-second",locator:"vestra-stream://film-alt"}]};fixture.navigate("/media/anilist/movie/42");fixture.player.getState().open(fixture.movie,[fixture.filmSource],0,97.5)');
await wait('fixture.opens.length===11 && fixture.nowPlaying?.animeProviders?.options.length===2 && fixture.nowPlaying.loading===false');
await run('fixture.chooseProvider({id:"ext-second",sessionId:fixture.nowPlaying.sessionId})');
await wait('fixture.opens.length===12 && fixture.nowPlaying?.animeProviders?.active==="ext-second"');
assert.equal(await run('fixture.opens[11].startSeconds'),97.5);
assert.equal(await run('fixture.opens[11].streamLocator'),'vestra-stream://film-new');
assert.equal(await run('fixture.player.getState().queue.length'),1);
assert.equal(await run('localStorage.getItem("vestra:show-provider:anilist:movie:42")'),'ext-second');
await run('fixture.command("close")');
await wait('fixture.saves.some(entry=>entry.episodeId==="film-new" && entry.positionSeconds===97.5)');
console.log('PASS films switch without episode numbers, keep the timestamp, and remember progress on the replacement provider');
await run('fixture.player.getState().open(fixture.item,[{...fixture.queue[0],kind:"file",locator:'+JSON.stringify(${JSON.stringify(CLIP)})+'},{...fixture.queue[0],kind:"file",episode:8,locator:'+JSON.stringify(${JSON.stringify(CLIP)})+'}],0,4)');
const press=name=>run('document.querySelector("[aria-label="+JSON.stringify("'+name+'")+"]").click()');
const key=name=>run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"'+name+'"}))');
await wait('document.querySelector("video")?.currentTime>=4 && document.querySelector("[role=slider]")');
await press('Pause');await wait('document.querySelector("video").paused && document.querySelector("[aria-label=Play]")');
await run('document.querySelector("video").currentTime=2');await press('Forward 10 seconds');await wait('document.querySelector("video").currentTime===12');
await key('ArrowLeft');await wait('document.querySelector("video").currentTime===7');
await key('m');await wait('document.querySelector("video").muted && document.querySelector("[aria-label=Unmute]")');
await key(' ');await wait('!document.querySelector("video").paused');
await press('Next episode');await wait('fixture.player.getState().index===1');
await wait('document.querySelector("[aria-label=Back]")');await press('Back');await wait('fixture.player.getState().item===null');
console.log('PASS the built-in player has its own controls and answers the same keys');
win.destroy();app.exit(0);
}catch(error){console.error(error);win?.destroy();app.exit(1)}});
`,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((accept, reject) => {
    const child = spawn(
      createRequire(import.meta.url)("electron"),
      [join(scratch, "runner.cjs")],
      { env, windowsHide: true, stdio: "inherit" },
    );
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Playback recovery UI timed out"));
    }, 30000);
    child.once("error", reject);
    child.once("exit", (code) => {
      clearTimeout(timer);
      code === 0
        ? accept()
        : reject(Error("Playback recovery UI failed " + code));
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
