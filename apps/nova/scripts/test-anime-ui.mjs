import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm, readdir, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const scratch = await mkdtemp(join(nova, "node_modules/.anime-ui-"));
try {
  await build({
    stdin: {
      contents: `import {DEFAULT_SETTINGS} from '@vestra/types';window.fixtureDefaults=structuredClone(DEFAULT_SETTINGS);import React from 'react'; import {createRoot} from 'react-dom/client';
        import {QueryClient,QueryClientProvider,useQueryClient} from '@tanstack/react-query';
        import {MemoryRouter,Routes,Route,useLocation,useNavigate} from 'react-router';
        import {BrowseRoute} from './renderer/src/routes/browse';
        import {DetailRoute} from './renderer/src/routes/detail'; import {PluginsRoute} from './renderer/src/routes/plugins'; import {ExtensionsRoute} from './renderer/src/routes/extensions';
        import {usePlayer} from './renderer/src/lib/player-store';
        import "./renderer/src/styles/nova-glass.css";
    function Probe(){window.fixture.cache=useQueryClient();window.fixture.navigate=useNavigate();window.fixture.location=useLocation();window.fixture.player=usePlayer();return null;}
        createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={['/anime']}><Probe/><main><Routes><Route path='/anime' element={<BrowseRoute kind='anime' title='Anime' lead='Fixture'/>}/><Route path='/extensions' element={<ExtensionsRoute/>}/><Route path='/plugins' element={<PluginsRoute/>}/><Route path='/media/:source/:kind/:id' element={<DetailRoute/>}/></Routes></main></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    tsconfig: join(nova, "renderer/tsconfig.json"),
    bundle: true,
    format: "iife",
    outfile: join(scratch, "fixture.js"),
    plugins: [
      {
        name: "fixture-bridge",
        setup(build) {
          build.onResolve({ filter: /^@\/lib\/bridge$/ }, () => ({
            path: "bridge",
            namespace: "fixture",
          }));
          build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const bridge = window.fixtureBridge;",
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
    `<!doctype html><html lang="en" data-theme="vestra" data-color-mode="dark" data-glass="on"><head><link rel="stylesheet" href="${pathToFileURL(join(nova, "dist-renderer/assets", css)).href}"><link rel="stylesheet" href="${pathToFileURL(join(scratch, "fixture.css")).href}"></head><body><div id="root"></div><script>
    window.fixture={calls:[],fail:false, noMatch:false, saved:{}, marks:{},later:[],lists:[],nextList:1};
    const item={source:'anilist',kind:'anime',sourceId:'123',title:'Catalogue Anime',originalTitle:'Original Anime',images:{poster:"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg"},rating:{score:null},isSeries:true,genres:[],seasons:[],studios:[],cast:[{id:'1',name:'Frieren',role:'Main',image:null,japaneseVoiceActors:['Atsumi Tanezaki']}],countries:[],languages:[],related:[],recommendations:[{source:'anilist',kind:'anime',sourceId:'321',title:'Recommended Anime',images:{},rating:{}}],status:'released'};
    fixture.item=item;
    const queue=[1,2].map(n=>({kind:'stream',locator:'vestra-stream://fixture-'+n,mimeType:null,label:'Episode '+n,priority:80,episode:n}));
    window.fixture.managed=[{id:'existing-provider',name:'Existing Anime Extension',type:'onlinestream-provider',hosts:['source.example'],preferences:{},enabled:true,status:'ready',servers:[],versions:[],sourceHash:'a'.repeat(64)}];
    window.fixtureBridge={torrents:{downloadEpisode:async input=>{fixture.download=input;if(fixture.failDownload)throw Error("Fixture episode download failed");}},plugins:{list:async()=>fixture.reviewsEnabled?[{id:'vestra-anime-reviews',name:'Anime Reviews',panels:[{id:'recent',title:'Recent reviews'},{id:'title',title:'Reviews for this anime',context:'anilist-anime'}]}]:fixture.voiceCastEnabled?[{id:'vestra-voice-cast',name:'Voice Cast',panels:[{id:'cast',title:'Voice cast',context:'anilist-anime'}]}]:fixture.trailerEnabled?[{id:'vestra-anime-trailers',name:'Anime Trailers',panels:[{id:'trailer',title:'Trailer',context:'anilist-anime'}]}]:fixture.recsEnabled?[{id:'vestra-anime-recommendations',name:'Anime Recommendations',panels:[{id:'similar',title:'Similar anime',context:'anilist-anime'}]}]:fixture.themesEnabled?[{id:'vestra-anime-themes',name:'AnimeThemes Player',panels:[{id:'themes',title:'Openings & endings',context:'anilist-anime'}]}]:fixture.watchOrderEnabled?[{id:'vestra-watch-order',name:'Watch Order',panels:[{id:'order',title:'Watch order',context:'anilist-anime'}]}]:[],panel:async(id,panel,animeId)=>{fixture.orderRequest={id,panel,animeId};if(id==='vestra-anime-themes')return {title:'Themes',items:[{id:'op',title:'Opening',url:'https://v.animethemes.moe/Example-OP1.webm'}],actions:[]};return {title:'Order for '+animeId,items:[],actions:[],emptyMessage:'Fixture'};}},continueShelf:{list:async()=>structuredClone(fixture.dismissed??{}),dismiss:async target=>{if(fixture.dismissFailure)throw Error('Fixture dismissal failed');fixture.dismissed??={};fixture.dismissed[JSON.stringify(target.kind==='anime'?['anime',target.ref.source+':anime:'+target.ref.sourceId]:['manga',target.source,target.book])]=Date.now();return structuredClone(fixture.dismissed);},restore:async target=>{delete fixture.dismissed[JSON.stringify(target.kind==='anime'?['anime',target.ref.source+':anime:'+target.ref.sourceId]:['manga',target.source,target.book])];return structuredClone(fixture.dismissed);}},app:{sourceHealth:async()=>[],playbackDiagnostics:async()=>[]},settings:{get:async()=>structuredClone(fixtureDefaults)},
      playlists:{list:async()=>fixture.lists,mutate:async command=>{if(command.action==='create')fixture.lists.push({id:'list-'+fixture.nextList++,name:command.name,items:[]});else {const list=fixture.lists.find(row=>row.id===command.id);if(command.action==='add'){if(!list.items.some(row=>row.item.sourceId===command.entry.item.sourceId))list.items.push(command.entry);}if(command.action==='remove')list.items=list.items.filter(row=>row.item.source+':anime:'+row.item.sourceId!==command.key);if(command.action==='rename')list.name=command.name;if(command.action==='move'){const i=list.items.findIndex(row=>row.item.source+':anime:'+row.item.sourceId===command.key);const [entry]=list.items.splice(i,1);list.items.splice(command.to,0,entry);}if(command.action==='delete')fixture.lists=fixture.lists.filter(row=>row.id!==command.id);}return JSON.parse(JSON.stringify(fixture.lists));}},history:{list:async()=>fixture.history??[]},
      sources:{applyRemote:async(token,hosts)=>{fixture.applied={token,hosts};fixture.managed.push({...fixture.managed[0],id:"other-provider",name:"Manifest Only Provider",hosts});},list:async()=>fixture.managed,update:async(id,options)=>{fixture.managed=fixture.managed.map(row=>row.id===id?{...row,...options,status:options.enabled?'ready':'disabled'}:row);},pick:async()=>null},
      extensions:{checkUpdates:async()=>[{id:'native',name:'Native Fixture',kind:'sdk',currentVersion:'1.0.0',version:'2.0.0',status:'available',message:'An update is available for review.'},{id:'other-provider',name:'Compatibility Fixture',kind:'provider',currentVersion:'1.0.0',version:'2.0.0',status:'available',message:'An update is available in Compatibility.'}],prepareUpdate:async(id)=>({token:'update-review',id,currentVersion:'1.0.0',version:'2.0.0',changed:true,enabled:true,retainedPermissions:['network'],addedPermissions:['library:read'],addedHosts:['new.example'],plan:{candidate:{id},manifest:{id,name:'Native Fixture',version:'2.0.0'},requested:['network','library:read'],hosts:['old.example','new.example'],pinned:true,warnings:['New host access: new.example.']}}),applyUpdate:async(token,granted)=>{fixture.updated={token,granted};if(fixture.updateFail)throw Error('The update failed; the previous version was restored.');return {};},installed:async()=>[],list:async()=>[],registries:async()=>['https://registry.example/index.json'],browse:async()=>({entries:[{id:'other-provider',name:'Manifest Only Provider',tags:[],description:'Anime provider for Seanime',author:'Original Author',icon:'https://registry.example/missing-logo.png',version:'1.0.0',type:'onlinestream-provider',manifestURI:'https://registry.example/other/manifest.json',payloadURI:'',registryUrl:'https://registry.example/index.json'}],errors:[],rejected:0}),prepare:async candidate=>{fixture.prepared=candidate;return {kind:'provider',plan:{token:'test-review',id:'other-provider',name:'Manifest Only Provider',type:'onlinestream-provider',version:'1.0.0',manifestUrl:typeof candidate==='string'?candidate:candidate.manifestURI,payloadUrl:'https://cdn.example/provider.ts',sha256:'a'.repeat(64),checksumVerified:false,hosts:['other.example'],addedHosts:['other.example'],inferredHosts:true,updating:false,changed:true}};}},
      anime:{browse:async(source,query)=>{fixture.feedCalls??=[];fixture.feedCalls.push({source,...query});if(fixture.feedFail)throw Error("Feed unavailable");return {mode:source==='ext-first'?'source':'catalogue',categories:source==='ext-first'?['latest','suggested']:['suggested','ongoing','latest','upcoming','popular'],category:query.category,page:query.page,hasMore:query.page<2,items:fixture.feedEmpty?[]:[{...item,source:source==='ext-first'?source:'anilist',sourceId:'feed-'+query.category+'-'+query.page,title:source+' '+query.category+' page '+query.page}]};},open:async(source,ref)=>{fixture.calls.push({ref,source});if(fixture.slow)await new Promise(resolve=>fixture.release=resolve);if(fixture.fail)throw Error("Fixture source failure");return {item,queue:queue.map(entry=>({...entry,progressId:source+"-"+entry.episode}))};},resolve:async(source,ref)=>{fixture.calls.push({ref,source});if(fixture.fail)throw Error('Fixture source failure');return fixture.noMatch?null:{item,providerTitle:'Provider Anime',queue:fixture.empty?[]:queue.map(entry=>({...entry,progressId:source+'-'+entry.episode,locator:entry.locator+'-'+source}))};},sources:async()=>fixture.available??[{id:'ext-first',name:'First source'},{id:'ext-second',name:'Second source'}],title:async()=>({...item,source:"ext-second",sourceId:"stable-provider-title",title:"Source-only Anime"}),search:async()=>[{handle:"temporary-handle",title:"Source-only Anime"}],episodes:async()=>({item:{...item,source:"ext-second",sourceId:"stable-provider-title",title:"Source-only Anime"},queue})},
      media:{search:async(query,kinds)=>{fixture.searchKinds=kinds;return {groups:[{source:"anilist",label:"AniList",items:query==="no match"?[]:[item]}]};},trending:async()=>[{providerId:'anilist',providerName:'AniList',error:fixture.trendingFail?'Catalogue fixture failed':undefined,items:fixture.trendingFail?[]:fixture.visual?Array.from({length:6},(_,index)=>({...item,sourceId:String(123+index),title:["Frieren: Beyond Journey’s End","Saga of Tanya the Evil Season 2","That Time I Got Reincarnated as a Slime Season 4"][index%3],images:{poster:[item.images.poster,"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx135865-T7XIPMAbqcxN.png","https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182205-q2AeO1owuQbO.jpg"][index%3]}})):[item]}],details:async()=>fixture.visualDetails?{...item,title:"Frieren: Beyond Journey's End",originalTitle:"葬送のフリーレン",year:2023,rating:{score:91},overview:"The adventure is over, but life goes on. An elven mage retraces the journey she once shared with her companions, discovering the meaning of the moments they left behind.",genres:[{id:"adventure",name:"Adventure"},{id:"fantasy",name:"Fantasy"},{id:"drama",name:"Drama"}],studios:["Madhouse"],countries:["Japan"],languages:["Japanese"],durationSeconds:1440,seasons:[{seasonNumber:1,episodes:[{seasonNumber:1,episodeNumber:1,title:"Episode 1 · The Journey’s End",overview:"After the hero’s journey, Frieren sets out to understand the people and memories that shaped her life.",still:item.images.poster,durationSeconds:1440},{seasonNumber:1,episodeNumber:2,title:"Episode 2 · A New Beginning",overview:"A new journey begins, with an unexpected companion and a different way of looking at the world.",durationSeconds:1440}]}]}:item,resolvePlayback:async(ref,source)=>{if(source!=="builtin")fixture.calls.push({ref,source});if(fixture.fail)throw Error('Fixture source failure');return queue;}},
      library:{files:async()=>[],onChanged:()=>()=>{}},progress:{all:async()=>JSON.parse(JSON.stringify(fixture.saved)),save:async request=>{fixture.saved['anilist:anime:123#'+request.episodeId]={...request,completed:request.positionSeconds>0,percent:request.positionSeconds>0?1:0};}},bookmarks:{all:async()=>fixture.marks,toggle:async request=>{const key='anilist:anime:123#'+request.episodeId;if(fixture.marks[key])delete fixture.marks[key];else fixture.marks[key]=Date.now();}},watchlist:{list:async()=>fixture.later,add:async item=>{fixture.later=[{ref:item,snapshot:item,status:"planned"}];},remove:async()=>{fixture.later=[];}},
    };
    </script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
    const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');
    app.setPath("userData",${JSON.stringify(join(scratch, "profile"))});
    app.commandLine.appendSwitch('disable-gpu');
    app.whenReady().then(async()=>{
      const win=new BrowserWindow({show:false,webPreferences:{offscreen:true,contextIsolation:false,nodeIntegration:false}});
      win.webContents.on("console-message",event=>{if(event.level==="error") console.error(event.message);});
      const run=code=>win.webContents.executeJavaScript(code);
      const until=async(code)=>{for(let i=0;i<150;i++){if(await run("Boolean("+code+")"))return;await new Promise(r=>setTimeout(r,20));}throw Error('Timed out: '+code);};
      try{
        await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});
        await until('document.querySelector("select")?.value === "ext-first"');
        await until('window.fixture.location.search.includes("ext-first")');
        await run('(()=>{const s=document.querySelector("select");s.value="ext-second";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await until('window.fixture.location.search.includes("ext-second")');
        await run('fixture.history=[{ref:fixture.item,snapshot:fixture.item}];fixture.saved={"anilist:anime:123#resume":{ref:fixture.item,percent:.4,completed:false,updatedAt:1}};fixture.cache.invalidateQueries({queryKey:["history"]});fixture.cache.invalidateQueries({queryKey:["progress"]})');
        await until('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Remove Catalogue Anime from Continue")');
        await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")==="Remove Catalogue Anime from Continue").click()');
        await until('!document.body.textContent.includes("Pick up where you left off")');
        assert.equal(await run('fixture.saved["anilist:anime:123#resume"].percent'),.4);
        await run('[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==="Undo").click()');
        await until('document.body.textContent.includes("Pick up where you left off")');
        await run('fixture.history=[];fixture.saved={};fixture.cache.invalidateQueries({queryKey:["history"]});fixture.cache.invalidateQueries({queryKey:["progress"]})');await until('!document.body.textContent.includes("Pick up where you left off")');
        console.log('PASS anime Pick up shelf dismissal and Undo preserve playback progress');
        if(process.env.VESTRA_ANIME_SCREENSHOT){
          await run('fixture.visual=true;fixture.cache.invalidateQueries({queryKey:["trending","anime"]})');
          await until('document.querySelectorAll(".anime-title-tile").length===6');
          for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,750));const prefix=process.env.VESTRA_ANIME_SCREENSHOT;require('node:fs').mkdirSync(require('node:path').dirname(prefix),{recursive:true});require('node:fs').writeFileSync(prefix+'-discover-'+width+'.png',(await win.webContents.capturePage()).toPNG());assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Discover overflows at '+width);}
          await run('fixture.visual=false;fixture.cache.invalidateQueries({queryKey:["trending","anime"]})');
          await until('document.querySelectorAll(".anime-title-tile").length===1');
        }
        await run('fixture.visual=true;fixture.cache.invalidateQueries({queryKey:["trending","anime"]})');
        await until('document.querySelector(".anime-feature-controls") && document.querySelectorAll(".anime-title-tile").length===6');
        const firstFeature=await run('document.querySelector(".anime-feature h2").textContent');
        await run('document.querySelector(".anime-feature-controls button:last-child").click()');
        const selectedFeature=await run('document.querySelector(".anime-feature h2").textContent');
        assert.notEqual(selectedFeature,firstFeature);
        await run('document.querySelector("main").style.cssText="height:80vh;overflow:auto";document.querySelector("main").scrollTop=220;document.querySelector(".anime-quick-search").focus({preventScroll:true});window.dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,cancelable:true}))');
        await until('document.querySelector("dialog.anime-command[open]")');
        await run('document.querySelector(".anime-command [role=option]").click()');
        await until('document.querySelector(".anime-episodes")');
        await run('fixture.navigate(-1)');
        await until('document.querySelector(".anime-feature h2")?.textContent==='+JSON.stringify(selectedFeature));
        assert.equal(await run('fixture.location.search'),'?source=ext-second');
        await until('document.activeElement?.dataset.animeReturn==="quick-search" && document.querySelector("main").scrollTop===220');
        await run('document.querySelector("main").removeAttribute("style");fixture.calls=[];fixture.visual=false;fixture.cache.invalidateQueries({queryKey:["trending","anime"]})');
        await until('document.querySelectorAll(".anime-title-tile").length===1');
        console.log('PASS Anime carousel, Ctrl+K title navigation, episodes and Back restore the featured title');
        await until('document.querySelector("[data-anime-details]")');
        if(process.env.VESTRA_ANIME_SCREENSHOT) await run('fixture.visualDetails=true');
        await run('document.querySelector("[data-anime-details]").click()');
        await until('window.fixture.calls.length===1 && document.getElementById("root").textContent.includes("Episode 1")');
        if(process.env.VESTRA_ANIME_SCREENSHOT){
          for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,750));require('node:fs').mkdirSync(require('node:path').dirname(process.env.VESTRA_ANIME_SCREENSHOT),{recursive:true});require('node:fs').writeFileSync(process.env.VESTRA_ANIME_SCREENSHOT+'-'+width+'.png',(await win.webContents.capturePage()).toPNG());await run('document.querySelector(".anime-episodes").scrollIntoView({block:"start"})');await new Promise(r=>setTimeout(r,200));require('node:fs').writeFileSync(process.env.VESTRA_ANIME_SCREENSHOT+'-episodes-'+width+'.png',(await win.webContents.capturePage()).toPNG());await run('window.scrollTo(0,0)');}
        }
        for (const width of [1440,375]) {
          win.setContentSize(width,900);
          await new Promise(r=>setTimeout(r,100));
          assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Details overflows at '+width);
          assert.equal(await run('Array.from(document.querySelectorAll(".anime-backdrop")).every(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=window.innerWidth})'),true,'Backdrop leaves viewport at '+width);
          assert.equal(await run('Array.from(document.querySelectorAll(".anime-backdrop")).every(e=>e.getBoundingClientRect().bottom<=e.parentElement.getBoundingClientRect().bottom+1)'),true,'Backdrop covers episode controls at '+width);
        }
        assert.equal(await run('getComputedStyle(document.querySelector(".anime-introduction h1")).fontFamily.includes("Instrument Serif")'),true);
        assert.equal(await run('!!document.querySelector(".anime-show-details .anime-hero") && !document.querySelector(".anime-show-details .anime-poster-column")'), true);
        assert.equal(await run('!!document.querySelector("#anime-overview .anime-about-controls") && !!document.querySelector(".anime-episode-shelf")'), true);
        assert.equal(await run('document.querySelector(".anime-related-link").textContent.includes("Recommended Anime")'), true);
        assert.equal(await run('Array.from(document.querySelectorAll(".anime-about-controls [role=tab]"), tab=>tab.textContent.trim()).join(",")'), 'About,Characters,Details');
        await run('[...document.querySelectorAll(".anime-about-controls button")].find(button=>button.textContent.trim()==="Characters").click()');
        await until('document.querySelector(".anime-characters").textContent.includes("Atsumi Tanezaki")');
        assert.equal(await run('(()=>{const rows=[...document.querySelectorAll(".anime-episode-shelf > li")];return rows[0].getBoundingClientRect().bottom <= rows[1].getBoundingClientRect().top;})()'), true);
        await run('[...document.querySelectorAll(".anime-about-controls button")].find(button=>button.textContent.trim()==="Details").click()');
        await until('document.querySelector("#anime-overview").textContent.includes("Format") && !!document.querySelector(".anime-episode-shelf")');
        assert.equal(await run('window.fixture.calls[0].source'),'ext-second');
        assert.equal(await run('window.fixture.location.search'),'?source=ext-second');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Play episode 1").click()');
        await until('window.fixture.player.queue.length===2');
        assert.equal(await run('window.fixture.player.item.sourceId'),'123');
        console.log('PASS selected anime provider follows catalogue navigation and hands all episodes to the player');
        await run('fixture.failDownload=true;[...document.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")==="Download episode 1").click()');
        await until('document.body.textContent.includes("Fixture episode download failed")');
        await run('fixture.failDownload=false;[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Retry download").click()');
        await until('document.body.textContent.includes("Episode saved.")');
        assert.equal(await run('fixture.download.locator.endsWith("-ext-second")'),true);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Mark episode 1 watched").click()');
        await until('document.getElementById("root").textContent.includes("1 watched")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Bookmark episode 2").click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.getAttribute("aria-label")==="Remove bookmark for episode 2")');
        console.log('PASS per-episode watched state and bookmarks use stable streaming identities');
        assert.equal(await run('!!document.querySelector("#anime-playback-source")'), false);
        assert.equal(await run('document.querySelector(".anime-season-select").value'), '1');
        assert.equal(await run('document.querySelector(".anime-playback-provider strong")?.textContent'), 'Second source');
        await run('window.fixture.navigate("/media/anilist/anime/123?source=ext-first",{replace:true})');
        await until('window.fixture.calls.at(-1).source==="ext-first" && Array.from(document.querySelectorAll("button")).find(e=>e.getAttribute("aria-label")==="Mark episode 1 watched")');
        await run('window.fixture.navigate("/media/anilist/anime/123?source=ext-second",{replace:true})');
        await until('Array.from(document.querySelectorAll("button")).find(e=>e.getAttribute("aria-label")==="Mark episode 1 unwatched")');
        console.log('PASS the season selector and provider label stay visible without a source picker on details');
        await run('window.fixture.navigate(-1)');
        await until('document.querySelector("select")?.value === "ext-second"');
        await run('window.fixture.navigate("/anime?source=ext-first")');
        await until('document.querySelector("select")?.value === "ext-first"');
        console.log('PASS Back and URL navigation update the same provider selection');
        await until('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Play Catalogue Anime")');
        const quickStart=await run("window.fixture.calls.length");
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Play Catalogue Anime").click()');
        await until('window.fixture.calls.length>'+quickStart+' && window.fixture.player.queue.length===2');
        assert.equal(await run('window.fixture.calls['+quickStart+'].source'),'ext-first');
        assert.equal(await run('window.fixture.location.search'),'?source=ext-first');
        console.log('PASS catalogue Play actions retain the selected streaming provider');
        await run('window.fixture.navigate("/anime?source=ext-second&q=Fixture")');
        await until('document.querySelector(".anime-title-tile") && window.fixture.searchKinds?.[0]==="anime"');
        assert.equal(await run('document.querySelector(".anime-hub-search input").value'),'Fixture');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Save Catalogue Anime to Watch later").click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.getAttribute("aria-label")==="Remove Catalogue Anime from Watch later")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Add Catalogue Anime to playlist").click()');
        await until('document.querySelector("dialog[open]") && document.querySelector(".anime-save-body input")');
        await run('(()=>{const input=document.querySelector(".anime-save-body input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Weekend anime");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
        await run('document.querySelector(".anime-save-body form").requestSubmit()');
        await until('fixture.lists[0]?.items.length===1 && Array.from(document.querySelectorAll("[role=checkbox]")).some(b=>b.textContent.includes("Weekend anime")&&b.getAttribute("aria-checked")==="true")');
        assert.equal(await run('fixture.lists[0].items[0].provider'),'ext-second');
        if(process.env.VESTRA_ANIME_SCREENSHOT){for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,120));require('node:fs').writeFileSync(process.env.VESTRA_ANIME_SCREENSHOT+'-save-'+width+'.png',(await win.webContents.capturePage()).toPNG());}}

        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Done").click()');
        await until('!document.querySelector("dialog[open]")');
        await run('Array.from(document.querySelectorAll(".anime-hub-tabs button")).find(b=>b.textContent.startsWith("Playlists")).click()');
        await until('document.querySelector(".anime-playlist-tile")');
        await run('document.querySelector(".anime-playlist-tile").click()');
        await until('document.querySelector(".anime-saved-rows")');
        assert.equal(await run('document.querySelector(".anime-saved-title").textContent'),'Catalogue Anime');
        const playlistStart=await run('fixture.player.sessionId');
        await run('document.querySelector(".anime-saved-controls .anime-tile-play").click()');
        await until('fixture.player.sessionId>'+playlistStart);
        assert.equal(await run('fixture.player.item.sourceId'),'123');
        console.log('PASS anime-only search, one-click Watch later, create-and-save playlist and direct playlist playback');
        await run('window.fixture.navigate("/anime?source=ext-second&q=no+match")');
        await until('document.querySelector(".anime-source-matches[open]") && document.querySelector(".anime-source-matches li")');
        await run('document.querySelector(".anime-source-matches li button[aria-label]").click()');
        await until('document.querySelector("dialog[open]")');
        assert.equal(await run('document.querySelector(".anime-save-body header p").textContent'),'Source-only Anime');
        await run('Array.from(document.querySelectorAll("[role=checkbox]")).find(b=>b.textContent.includes("Weekend anime")).click()');
        await until('fixture.lists[0].items.length===2');
        assert.equal(await run('fixture.lists[0].items[1].item.sourceId'),'stable-provider-title');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Done").click()');
        await run('window.fixture.navigate("/anime?source=ext-second&view=playlists&list=list-1")');
        await until('document.querySelectorAll(".anime-saved-rows li").length===2');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Move Source-only Anime up").click()');
        await until('document.querySelector(".anime-saved-title").textContent.includes("Source-only Anime")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Rename").click()');
        await run('(()=>{const input=document.querySelector(".anime-list-form input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"My weekend");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
        await run('document.querySelector(".anime-list-form").requestSubmit()');
        await until('document.querySelector(".anime-hub-section-title h2").textContent==="My weekend"');
        console.log('PASS provider-only saves persist stable IDs and named playlists support reorder and rename');
        await run('fixture.player.close();fixture.cache.removeQueries({queryKey:["anime-source-details"]});fixture.slow=true;fixture.navigate("/anime?source=ext-first")');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.getAttribute("aria-label")==="Play Catalogue Anime")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Play Catalogue Anime").click()');
        await until('typeof fixture.release==="function"');
        await run('(()=>{const select=document.querySelector("select");select.value="ext-second";select.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await until('!document.querySelector(".anime-hub-feedback[role=status]") && fixture.location.search.includes("ext-second")');
        await run('fixture.slow=false;fixture.release()');
        await new Promise(r=>setTimeout(r,80));
        assert.equal(await run('fixture.player.item'),null,'Old Play request must not interrupt a changed source');
        await run('fixture.saved["anilist:anime:123#ext-second-2"]={completed:false,percent:.5,positionSeconds:700,updatedAt:100};fixture.cache.invalidateQueries({queryKey:["progress"]})');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.getAttribute("aria-label")==="Resume Catalogue Anime")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Resume Catalogue Anime").click()');
        await until('fixture.player.index===1 && fixture.player.startAt===700');
        await run('fixture.navigate("/anime")');
        await until('document.querySelector("select")?.value==="ext-second"');
        console.log('PASS stale Play cancellation, direct resume and remembered source with URL authority');

        await run('window.fixture.fail=true;window.fixture.navigate("/media/anilist/anime/456?source=ext-first")');
        await until('document.getElementById("root").textContent.includes("Fixture source failure")');
        assert.equal(await run('!!document.querySelector("#anime-playback-source")'), false);
        await run('[...document.querySelectorAll(".anime-actions button")].find(button=>button.textContent.trim()==="Open player").click()');
        await until('fixture.player.item && fixture.player.queue.length===0');
        await run('fixture.player.close()');
        await run('window.fixture.fail=false;Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Retry episodes").click()');
        await until('document.getElementById("root").textContent.includes("Episode 1")');
        assert.equal(await run('window.fixture.calls.at(-1).source'),'ext-first');
        console.log('PASS direct anime links use their source and failed episode loading can be retried');
        await run('window.fixture.noMatch=true;window.fixture.navigate("/media/anilist/anime/789?source=ext-first")');
        await until('document.getElementById("root").textContent.includes("No matching title")');
        await run('window.fixture.noMatch=false;window.fixture.empty=true;window.fixture.navigate("/media/anilist/anime/790?source=ext-first")');
        await until('document.getElementById("root").textContent.includes("No episodes published")');
        await run('window.fixture.available=[{id:"ext-second",name:"Second source"}];window.fixture.cache.invalidateQueries({queryKey:["anime-sources"]})');
        await until('document.getElementById("root").textContent.includes("disabled or removed")');
        assert.equal(await run('window.fixture.location.search'),'?source=ext-first');
        await run('window.fixture.empty=false;window.fixture.available=[{id:"ext-first",name:"First source",categories:["latest","suggested"]},{id:"ext-second",name:"Second source"}];window.fixture.cache.invalidateQueries({queryKey:["anime-sources"]});window.fixture.navigate("/anime?view=browse&source=ext-first")');
        await until('document.getElementById("root").textContent.includes("ext-first latest page 1")');
        assert.equal(await run('document.querySelectorAll(".anime-discovery-categories button").length'),2);
        assert.equal(await run('window.fixture.feedCalls.at(-1).source'),'ext-first');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Suggested").click()');
        await until('document.getElementById("root").textContent.includes("ext-first suggested page 1")');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Next page").click()');
        await until('document.getElementById("root").textContent.includes("ext-first suggested page 2")');
        assert.equal(await run('new URLSearchParams(window.fixture.location.search).get("page")'),'2');
        assert.equal(await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Next page").disabled'),true);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Play ext-first suggested page 2").click()');
        await until('window.fixture.calls.at(-1).ref.sourceId==="feed-suggested-2"');
        assert.equal(await run('window.fixture.calls.at(-1).source'),'ext-first');
        if(process.env.VESTRA_SOURCE_BROWSE_SCREENSHOT){require('node:fs').mkdirSync(require('node:path').dirname(process.env.VESTRA_SOURCE_BROWSE_SCREENSHOT),{recursive:true});for(const width of [1440,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,200));require('node:fs').writeFileSync(process.env.VESTRA_SOURCE_BROWSE_SCREENSHOT+'-source-browse-'+width+'.png',(await win.webContents.capturePage()).toPNG());assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Source discovery overflow at '+width);}}
        await run('(()=>{const select=document.querySelector(".anime-hub-source select");select.value="ext-second";select.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await until('document.getElementById("root").textContent.includes("ext-second suggested page 1")');
        assert.equal(await run('document.getElementById("root").textContent.includes("AniList catalogue discovery")'),true);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Upcoming").click()');
        await until('document.getElementById("root").textContent.includes("ext-second upcoming page 1")');
        await run('window.fixture.feedEmpty=true;Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Popular").click()');
        await until('document.getElementById("root").textContent.includes("No titles in this category")');
        await run('window.fixture.feedEmpty=false;window.fixture.feedFail=true;Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Ongoing").click()');
        await until('document.getElementById("root").textContent.includes("Feed unavailable")');
        await run('window.fixture.feedFail=false;Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Retry discovery").click()');
        await until('document.getElementById("root").textContent.includes("ext-second ongoing page 1")');
        await run('window.fixture.navigate("/media/anilist/anime/790?source=ext-first")');
        console.log('PASS installed-source discovery categories, pagination, playback identity, catalogue labels, source switches, empty and retry states');
        await run('window.fixture.available=[];window.fixture.cache.invalidateQueries({queryKey:["anime-sources"]})');
        await until('document.getElementById("root").textContent.includes("No anime extensions enabled")');
        console.log('PASS unmatched titles, empty episode lists and disabled or missing extensions have distinct recovery states');
        await run('window.fixture.navigate("/extensions")');
        await until('document.getElementById("root").textContent.includes("Existing Anime Extension")');
        if(process.env.VESTRA_EXTENSIONS_SCREENSHOT){
          for(const width of [1200,375]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,300));const prefix=process.env.VESTRA_EXTENSIONS_SCREENSHOT;require('node:fs').mkdirSync(require('node:path').dirname(prefix),{recursive:true});require('node:fs').writeFileSync(prefix+'-'+width+'.png',(await win.webContents.capturePage()).toPNG());assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Extensions overflow at '+width);}
        }
        await run('(()=>{const input=document.getElementById("extension-manifest-url");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"https://source.example/manifest.json");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
        await until('!Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Review installation").disabled');
        await run('document.getElementById("extension-manifest-url").form.requestSubmit()');
        await until('document.querySelector("[role=region]")');
        assert.equal(await run('window.fixture.prepared'),'https://source.example/manifest.json');
        await run('Array.from(document.querySelector("[role=region]").querySelectorAll("button")).find(b=>b.textContent.trim()==="Cancel").click()');
        assert.equal(await run('document.getElementById("ext-panel-installed").hidden'),false);
        assert.equal(await run('document.querySelector("[role=tab]").id'),'ext-tab-installed');
        assert.equal(await run('document.getElementById("ext-panel-providers").hidden'),true);
        await run('document.getElementById("ext-tab-providers").click()');
        await until('!document.getElementById("ext-panel-providers").hidden');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Disable").click()');
        await until('document.getElementById("root").textContent.includes("Disabled")');
        assert.equal(await run('window.fixture.managed[0].enabled'),false);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Enable").click()');
        await until('document.getElementById("root").textContent.includes("Loaded")');
        assert.equal(await run('window.fixture.managed[0].id'),'existing-provider');
        assert.equal(await run('document.querySelectorAll("h1").length'),1);
        console.log('PASS Extensions owns existing provider enablement, configuration and import controls');
        assert.equal(await run('document.getElementById("ext-panel-available").hidden'),true);
        await run('document.getElementById("ext-tab-available").click()');
        await until('!document.getElementById("ext-panel-available").hidden');
        await run('(()=>{const input=document.querySelector("#extension-search");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"missing extension");input.dispatchEvent(new Event("input",{bubbles:true}));})()');
        await until('document.getElementById("ext-panel-available").textContent.includes("No matching extensions")');
        await run('(()=>{const input=document.querySelector("#extension-search");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"");input.dispatchEvent(new Event("input",{bubbles:true}));})()');

        assert.equal(await run('document.getElementById("ext-panel-providers").hidden'),true);
        await run('document.getElementById("ext-tab-available").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}))');
        await until('!document.getElementById("ext-panel-registries").hidden');
        assert.equal(await run('document.activeElement.id'),'ext-tab-registries');
        await run('document.getElementById("ext-tab-available").click()');
        await until('Array.from(document.querySelectorAll("#ext-panel-available button")).some(b=>b.textContent.trim()==="Install")');
        assert.equal(await run('document.getElementById("ext-panel-available").textContent.includes("Seanime")'),false);
        assert.equal(await run('document.getElementById("ext-panel-available").textContent.includes("Original Author")'),true);
        await run('document.querySelector("#ext-panel-available img")?.dispatchEvent(new Event("error"))');
        await until('!document.querySelector("#ext-panel-available img")');
        assert.equal(await run('document.getElementById("ext-panel-available").textContent.includes("MO")'),true);
        await run('document.querySelector("#ext-panel-available summary").click()');
        assert.equal(await run('document.querySelector("#ext-panel-available details").open'),true);
        assert.equal(await run('(()=>{const card=document.querySelector("#ext-panel-available article");return card.scrollHeight<=card.clientHeight+1;})()'),true,'Expanded review overflows card');
        assert.equal(await run('window.fixture.applied===undefined'),true);
        if(process.env.VESTRA_EXTENSIONS_SCREENSHOT){
          await run('document.querySelector("#ext-panel-available summary").click()');
          for(const width of [1200,375]){win.setContentSize(width,900);await run('document.querySelector("#ext-panel-available article").scrollIntoView({block:"center"})');await new Promise(r=>setTimeout(r,300));const prefix=process.env.VESTRA_EXTENSIONS_SCREENSHOT;require('node:fs').writeFileSync(prefix+'-gallery-'+width+'.png',(await win.webContents.capturePage()).toPNG());assert.equal(await run('document.documentElement.scrollWidth<=window.innerWidth'),true,'Extension gallery overflow at '+width);assert.equal(await run('(()=>{const card=document.querySelector("#ext-panel-available article");return card.getBoundingClientRect().right<=card.parentElement.getBoundingClientRect().right+1;})()'),true,'Card exceeds grid at '+width);}
        }
        console.log('PASS extension gallery preserves authors, removes foreign app descriptions, falls back from broken artwork and reviews without installing');
        assert.equal(await run('document.getElementById("root").textContent.includes("No code listed")'),false);
        await run('Array.from(document.querySelectorAll("#ext-panel-available button")).find(b=>b.textContent.trim()==="Install").click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Install extension")');
        assert.equal(await run('document.activeElement.getAttribute("aria-label")'),'Review extension installation');
        assert.equal(await run('window.fixture.prepared.payloadURI'),'');
        assert.equal(await run('window.fixture.applied===undefined'),true);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Install extension").click()');
        await until('window.fixture.applied && Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Installed")');
        assert.equal(await run('window.fixture.applied.hosts[0]'),'other.example');
        console.log('PASS manifest-only Available listings can be reviewed and installed without a listing-level code URL');
        await run('Array.from(document.querySelectorAll("section")).find(s=>s.getAttribute("aria-label")==="Extension updates").querySelector("button").click()');
        await until('Array.from(document.querySelectorAll("section")).find(s=>s.getAttribute("aria-label")==="Extension updates").textContent.includes("Native Fixture")');
        assert.equal(await run('fixture.updated===undefined'),true);
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Review update").click()');
        await until('document.querySelector("[role=dialog]")');
        assert.deepEqual(await run('Array.from(document.querySelectorAll("[role=dialog] input[type=checkbox]")).map(input=>input.checked)'),[true,false]);
        assert.equal(await run('document.querySelector("[role=dialog]").textContent.includes("new.example")'),true);
        await run('fixture.updateFail=true;Array.from(document.querySelectorAll("[role=dialog] button")).find(b=>b.textContent.trim()==="Update").click()');
        await until('document.querySelector("[role=dialog]").textContent.includes("previous version was restored")');
        assert.deepEqual(await run('fixture.updated.granted'),['network']);
        await run('fixture.updateFail=false;document.querySelectorAll("[role=dialog] input[type=checkbox]")[1].click()');
        await run('Array.from(document.querySelectorAll("[role=dialog] button")).find(b=>b.textContent.trim()==="Update").click()');
        await until('!document.querySelector("[role=dialog]")');
        assert.deepEqual(await run('fixture.updated'),{token:'update-review',granted:['network','library:read']});
        console.log('PASS extension update checks, review, explicit new permission consent, error retention and apply');
        await run('fixture.trendingFail=true;fixture.navigate("/anime?source=ext-first");fixture.cache.invalidateQueries({queryKey:["trending"]})');
        await until('document.getElementById("root").textContent.includes("Catalogue fixture failed")');
        await run('fixture.trendingFail=false;Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Retry discovery").click()');
        await until('document.querySelector("[data-anime-details]")');
        console.log('PASS anime catalogue provider failures are visible and retry without an empty silent feed');
        const toolsButton='Array.from(document.querySelectorAll(".anime-actions button")).find(b=>b.textContent.trim()==="Anime tools")';
        const orderButton='Array.from(document.querySelectorAll(".anime-tools-popover button")).find(b=>b.textContent.trim()==="Watch order")';
        await run('fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        await until('document.querySelector(".anime-actions")');
        assert.equal(await run('Boolean('+toolsButton+')'),false);
        await run('fixture.watchOrderEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]})');
        await until(toolsButton);
        assert.deepEqual(await run('Array.from(document.querySelectorAll(".anime-tools-popover button"), a=>a.textContent.trim())'),["Watch order"]);
        await run(toolsButton+'.click()');
        await until('document.querySelector(".anime-tools-popover:popover-open")');
        for (const width of [375, 1200]) {
          win.setContentSize(width, 900);
          await until('window.innerWidth===' + width);
          assert.equal(await run('(()=>{const r=document.querySelector(".anime-tools-popover").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()'),true,'Anime tools fits at '+width);
        }
        await win.webContents.sendInputEvent({type:"keyDown",keyCode:"Escape"});
        await until('!document.querySelector(".anime-tools-popover:popover-open")');
        await run(toolsButton+'.click()');
        const detailUrl=await run('location.href');
        await run(orderButton+'.click()');
        await until('fixture.orderRequest?.animeId===123 && document.body.textContent.includes("Order for 123")');
        assert.equal(await run('location.href'),detailUrl);
        assert.equal(await run('Boolean(document.querySelector("dialog:modal header button"))'),true);
        for (const width of [375,1200]) {
          win.setContentSize(width,900);
          await until('innerWidth==='+width);
          assert.equal(await run('(()=>{const r=document.querySelector("dialog:modal").getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight})()'),true);
        }
        win.webContents.sendInputEvent({type:"keyDown",keyCode:"Escape"});
        await until('!document.querySelector("dialog:modal")');
        await until('document.activeElement?.textContent.trim()==="Anime tools"');
        assert.deepEqual(await run('fixture.orderRequest'),{id:'vestra-watch-order',panel:'order',animeId:123});
        console.log('PASS Watch order opens the selected AniList anime from details');
        await run('fixture.themesEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        const themeButton='Array.from(document.querySelectorAll(".anime-tools-popover button")).find(b=>b.textContent.trim()==="Openings & endings")';
        await until(themeButton);
        await run(toolsButton+'.click()');
        await until('document.querySelector(".anime-tools-popover:popover-open")');
        await run(themeButton+'.click()');
        await until('fixture.orderRequest?.id==="vestra-anime-themes" && fixture.orderRequest.animeId===123');
        assert.equal(await run('Boolean(document.querySelector("video"))'),false);
        const playTheme='Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Play theme")';
        await until(playTheme);
        await run(playTheme+'.click()');
        await until('document.querySelector("video")?.src==="https://v.animethemes.moe/Example-OP1.webm"');
        await run('document.querySelector("dialog:modal header button").click()');
        await until('!document.querySelector("video")');
        console.log('PASS AnimeThemes starts inline playback only on click');
        await run('fixture.recsEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        const similarButton='Array.from(document.querySelectorAll(".anime-tools-popover button")).find(b=>b.textContent.trim()==="Similar anime")';
        await until(similarButton);
        await run(toolsButton+'.click()');
        await until('document.querySelector(".anime-tools-popover:popover-open")');
        await run(similarButton+'.click()');
        await until('fixture.orderRequest?.id==="vestra-anime-recommendations" && fixture.orderRequest.animeId===123');
        await run('document.querySelector("dialog:modal header button").click()');
        await until('!document.querySelector("dialog:modal")');
        console.log('PASS Similar anime opens recommendations for the selected AniList title');
        await run('fixture.trailerEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        await until(toolsButton);
        await run(toolsButton+'.click()');
        const trailerLink='Array.from(document.querySelectorAll(".anime-tools-popover:popover-open button")).find(a=>a.textContent.trim()==="Trailer")';
        await until(trailerLink);
        await run(trailerLink+'.click()');
        await until('fixture.orderRequest?.id==="vestra-anime-trailers" && fixture.orderRequest.panel==="trailer" && fixture.orderRequest.animeId===123');
        await run('document.querySelector("dialog:modal header button").click()');
        await until('!document.querySelector("dialog:modal")');
        console.log('PASS Anime tools opens the trailer panel for the selected title');
        await run('fixture.voiceCastEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        await until('document.querySelector(".anime-tools-popover button")?.textContent.trim()==="Voice cast"');
        await run(toolsButton+'.click()');
        await until('document.querySelector(".anime-tools-popover:popover-open button")');
        await run('document.querySelector(".anime-tools-popover:popover-open button").click()');
        await until('fixture.orderRequest?.id==="vestra-voice-cast" && fixture.orderRequest.panel==="cast" && fixture.orderRequest.animeId===123');
        await run('document.querySelector("dialog:modal header button").click()');
        await until('!document.querySelector("dialog:modal")');
        console.log('PASS Anime tools opens voice credits for the selected title');
        await run('fixture.reviewsEnabled=true;fixture.cache.invalidateQueries({queryKey:["plugins"]});fixture.navigate("/media/anilist/anime/123?source=ext-first")');
        await until('document.querySelector(".anime-tools-popover button")?.textContent.trim()==="Reviews"');
        await run(toolsButton+'.click()');
        await until('document.querySelector(".anime-tools-popover:popover-open button")');
        await run('document.querySelector(".anime-tools-popover:popover-open button").click()');
        await until('fixture.orderRequest?.id==="vestra-anime-reviews" && fixture.orderRequest.panel==="title" && fixture.orderRequest.animeId===123');
        console.log('PASS Anime tools opens reviews for the selected title');





        win.destroy();app.exit(0);
      }catch(error){console.error(error);win.destroy();app.exit(1);}
    });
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
      reject(new Error("Anime UI fixture timed out"));
    }, 30000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  if (code !== 0) throw new Error(`Anime UI fixture failed (${code})`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
