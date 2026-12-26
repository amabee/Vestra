import { build } from "esbuild";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.settings-ui-"));
try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {MemoryRouter,Routes,Route} from 'react-router';import {DEFAULT_SETTINGS} from '@vestra/types';import {SettingsRoute} from './renderer/src/routes/system';import {DownloadsRoute} from './renderer/src/routes/downloads';import {AppearanceController} from './renderer/src/components/chrome/appearance';import {TopBar} from './renderer/src/components/chrome/top-bar';fixture.openTopBar=()=>fixtureRoot.render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter><TopBar/></MemoryRouter></QueryClientProvider>);fixture.settings=structuredClone(DEFAULT_SETTINGS);window.fixtureRoot=createRoot(document.getElementById('root'));fixtureRoot.render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={['/settings']}><AppearanceController/><Routes><Route path="/settings" element={<SettingsRoute/>}/><Route path="/downloads" element={<DownloadsRoute/>}/></Routes></MemoryRouter></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    tsconfig: join(nova, "renderer/tsconfig.json"),
    loader: { ".woff": "file", ".woff2": "file", ".png": "dataurl" },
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
  // Build the app stylesheet through Vite rather than treating Tailwind directives as ordinary CSS.
  const { readFile } = await import("node:fs/promises");
  const renderer = join(nova, "dist-renderer");
  const entry = await readFile(join(renderer, "index.html"), "utf8");
  const styleLinks = [
    ...entry.matchAll(/<link rel="stylesheet"[^>]* href="([^"]+)"/g),
  ]
    .map(
      ([, href]) =>
        '<link rel="stylesheet" href="' +
        pathToFileURL(join(renderer, href)).href +
        '">',
    )
    .join("");
  if (!styleLinks) throw Error("No built renderer stylesheets found.");
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head>${styleLinks}<link rel="stylesheet" href="${pathToFileURL(join(nova, "renderer/src/routes/settings.css")).href}"></head><body style="height:auto;overflow:auto"><div id="root"></div><script>
 window.fixture={accountListeners:new Set(),signIns:0,settings:null,listeners:new Set(),patches:[],reject:false,account:{login:{configured:true,phase:"idle",message:null},connected:false,user:null,encryptionAvailable:true,needsReconnect:false,loadError:false,backingUp:false,lastBackupAt:null,lastBackupError:null,nextBackupAttemptAt:null,backupCount:0}};
 fixture.counts={titles:38,playlists:3,places:118,extensions:12};fixture.copies=[0,1,2,3,4,5].map(day=>({id:'copy-'+day,createdAt:Date.now()-day*864e5,kind:'auto',counts:{...fixture.counts,titles:day?42:38}}));fixture.overview=()=>({backups:structuredClone(fixture.copies),now:fixture.counts,current:true,failed:false,restored:fixture.restored??null});
 window.fixtureBridge={backups:{list:async()=>fixture.overview(),create:async()=>{fixture.copies.unshift({...fixture.copies[0],id:'made',kind:'manual'});return fixture.overview()},exportFile:async()=>true,chooseFile:async()=>{throw Error('bad file')},restore:async request=>{fixture.restoring=request},onChanged:()=>()=>{}},anilistAccount:{status:async()=>structuredClone(fixture.account),onChanged:listener=>{fixture.accountListeners.add(listener);return()=>fixture.accountListeners.delete(listener)},signIn:async()=>{fixture.signIns++;fixture.account={...fixture.account,login:{configured:true,phase:'waiting',message:null}};return fixture.account},cancelSignIn:async()=>{fixture.account={...fixture.account,login:{configured:true,phase:'idle',message:null}};return fixture.account},disconnect:async()=>{fixture.account={...fixture.account,connected:false,user:null,backupCount:0,login:{configured:true,phase:'idle',message:null}};return fixture.account},backup:async()=>{fixture.account={...fixture.account,lastBackupAt:Date.now(),backupCount:1};return fixture.account},exportLatest:async()=>true},extensions:{installed:async()=>[{id:'fixture',version:'1.0.0',registryUrl:'registry-fixture'}],browse:async()=>({entries:[{id:'fixture',version:'9.0.0',registryUrl:'other-registry'},{id:'fixture',version:'1.1.0',registryUrl:'registry-fixture'}],errors:[]})},anime:{sources:async()=>[{id:"fixture-source",name:"Fixture source"}]},settings:{folderStatus:async()=>[],get:async()=>structuredClone(fixture.settings),onChanged:fn=>{fixture.listeners.add(fn);return()=>fixture.listeners.delete(fn);},patch:async patch=>{if(fixture.reject)throw Error('disk failure');fixture.patches.push(patch);for(const [key,value] of Object.entries(patch))fixture.settings[key]={...fixture.settings[key],...value};for(const fn of fixture.listeners)fn(structuredClone(fixture.settings));return structuredClone(fixture.settings);}},app:{diagnostics:async()=>({providers:[],counts:{localFiles:2},dataDir:'fixture',extensions:[]}),sourceHealth:async()=>[{id:'ext-fixture',name:'Fixture source',enabled:true,loaded:true,kind:'native',observation:{state:'failed',at:new Date().toISOString(),durationMs:10,code:'timeout'}}],playbackDiagnostics:async()=>[],copyPlaybackDiagnostics:async()=>{}},torrents:{configuration:async()=>({configured:false,saved:false,encryptionAvailable:true,url:'http://localhost:8080',username:'',source:'none'}),test:async()=>({connected:true,version:'v5',error:null}),save:async()=>{},list:async()=>[{hash:'a'.repeat(40),name:'Fixture download',state:'downloading',progress:.5,sizeBytes:100,downloadedBytes:50,downloadSpeed:10,uploadSpeed:0}],pause:async hash=>{fixture.paused=hash},resume:async()=>{},add:async urls=>{fixture.added=urls}},updates:{state:async()=>({phase:'disabled',currentVersion:'0.1.2',message:'Installed builds only'}),onChanged:()=>()=>{}},library:{folders:async()=>[]}};
 </script><script src="ui.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    String.raw`const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');app.whenReady().then(async()=>{let win;try{
 win=new BrowserWindow({show:false,width:1280,height:900,webPreferences:{contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,offscreen:true}});win.webContents.on("console-message", (_e,details)=>{if(details.level==="error")console.error(details.message)});await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});
 const run=async s=>{try{return await win.webContents.executeJavaScript(s);}catch(e){console.error("Failed script:",s);throw e;}};const wait=async s=>{const end=Date.now()+5000;while(Date.now()<end){if(await run("Boolean("+s+")"))return;await new Promise(r=>setTimeout(r,20));}throw Error('UI did not reach '+s);};
 const section=async id=>{await run("[...document.querySelectorAll('[aria-label=\"Settings sections\"] a')].find(b=>b.textContent.startsWith("+JSON.stringify(id)+")).click()");};
 await wait("document.querySelector('[role=group][aria-label=Theme]')");assert.equal(await run("document.documentElement.dataset.colorMode"),'dark');
 await run("[...document.querySelectorAll('[aria-label=Theme] button')].find(b=>b.textContent==='Light').click()");await wait("document.documentElement.dataset.colorMode==='light'");
 await run("document.querySelector('[aria-label=\"Glass effects\"]').click()");await wait("fixture.settings.appearance.glassEffects===false");assert.equal(await run('fixture.settings.appearance.theme'),'light');
 await run("[...document.querySelectorAll('[aria-label=\"Text size\"] button')].find(b=>b.textContent==='Large').click()");await wait("document.documentElement.style.fontSize==='18px'");
 await section('General');await wait("document.querySelector('[aria-label=\"Start page\"]')");await run("var select=document.querySelector('[aria-label=\"Start page\"]');select.value='/manga';select.dispatchEvent(new Event('change',{bubbles:true}))");await wait("fixture.settings.app.startupPage==='/manga'");
 await run("fixture.reject=true;document.querySelector('[aria-label=\"Show status bar\"]').click()");await wait("document.querySelector('[role=alert]')?.textContent.includes('could not be saved')");assert.equal(await run('fixture.settings.app.showStatusBar'),true);await wait("document.querySelector('[aria-label=\"Show status bar\"]').checked");await run('fixture.reject=false');
 await run("[...document.querySelectorAll('[aria-label=\"Pages in the top menu\"] button')].find(b=>b.textContent==='Films').click()");await wait("fixture.settings.appearance.unpinnedMenuItems.join()==='/films'");
 await run("[...document.querySelectorAll('[aria-label=\"Pages in the top menu\"] button')].find(b=>b.textContent==='Films').click()");await wait("fixture.settings.appearance.unpinnedMenuItems.length===0");
 await section('Playback');await wait("document.querySelector('[aria-label=\"Default episode source\"] option[value=fixture-source]')");
 await run("var select=document.querySelector('[aria-label=\"Default episode source\"]');select.value='fixture-source';select.dispatchEvent(new Event('change',{bubbles:true}))");await wait("fixture.settings.playback.defaultEpisodeSource==='fixture-source'");
 await run("document.querySelector('[aria-label=\"Show opening and ending skips\"]').click()");await wait("document.querySelector('[aria-label=\"Skip openings and endings automatically\"]').disabled");
 await run("document.querySelector('[aria-label=\"Enable watch history\"]').click()");await wait("fixture.settings.privacy.trackHistory===false");assert.equal(await run('fixture.settings.playback.autoUpdateProgress'),true);
 await section('Browsing');await wait("document.querySelector('[aria-label=\"Blur adult content\"]')");
 await run("fixture.before=fixture.patches.length;var range=document.querySelector('[aria-label=\"Banner opacity\"]');for(const v of ['.5','.4','.3']){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(range,v);range.dispatchEvent(new Event('input',{bubbles:true}));}");await wait("fixture.settings.appearance.bannerOpacity===0.3");assert.equal(await run('fixture.patches.length-fixture.before'),1,'A slider drag is saved once');
 await run("document.querySelector('[aria-label=\"Anime card unwatched count\"]').click()");await wait('fixture.settings.privacy.animeUnwatchedCount===true');
 await run("document.querySelector('[aria-label=\"Manga card unread count\"]').click()");await wait('fixture.settings.privacy.mangaUnreadCount===true');
 assert.equal(await run("document.querySelector('[aria-label=\"Blur adult content\"]').disabled"),true);
 await run("document.querySelector('[aria-label=\"Enable adult content\"]').click()");await wait("!document.querySelector('[aria-label=\"Blur adult content\"]').disabled");
 await run("document.querySelector('[aria-label=\"Blur adult content\"]').click()");await wait("fixture.settings.privacy.blurAdultContent===false");
 await run("document.querySelector('[aria-label=\"Enable adult content\"]').click()");await wait("document.querySelector('[aria-label=\"Blur adult content\"]').disabled");assert.equal(await run('fixture.settings.privacy.blurAdultContent'),false);
 const search=async text=>{await run("var input=document.querySelector('[aria-label=\"Search settings\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"+JSON.stringify(text)+");input.dispatchEvent(new Event('input',{bubbles:true}))");};
 await search('Hardware decoding');await wait("document.querySelector('[aria-label=\"Hardware decoding\"]')");assert.equal(await run("document.querySelector('[aria-label=\"Start page\"]')===null"),true);
 await search('tmdb');await wait("[...document.querySelectorAll('h3')].some(h=>h.textContent==='TMDb connection' && h.offsetParent)");
 await search('nothing here');await wait("document.querySelector('.settings-none').offsetParent");
 await search('scanner');await wait("!document.querySelector('.settings-none').offsetParent");await wait("document.querySelector('[aria-label=\"Scanner configuration JSON\"]')");
 await run("var input=document.querySelector('[aria-label=\"Scanner configuration JSON\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'{');input.dispatchEvent(new Event('input',{bubbles:true}))");await wait("document.querySelector('[aria-label=\"Scanner configuration JSON\"]').getAttribute('aria-invalid')==='true'");assert.equal(await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Apply scanner configuration').disabled"),true);
 await run("var input=document.querySelector('[aria-label=\"Scanner configuration JSON\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,JSON.stringify({maxDepth:3,maxFiles:100,excludedDirectories:[]}));input.dispatchEvent(new Event('input',{bubbles:true}))");await wait("document.querySelector('[aria-label=\"Scanner configuration JSON\"]').getAttribute('aria-invalid')==='false'");await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Apply scanner configuration').click()");await wait('fixture.settings.library.scanner.maxDepth===3');
 await search('Background color');await wait("document.querySelector('[aria-label=\"Background color hex\"]')");
 await run("var input=document.querySelector('[aria-label=\"Background color hex\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'#ddeeff');input.dispatchEvent(new Event('input',{bubbles:true}))");await wait("document.documentElement.style.getPropertyValue('--color-base-100')==='#ddeeff'");assert.equal(await run("document.documentElement.style.getPropertyValue('--color-base-content')"),'#000000');
 await search('');
 await section('Accounts');await wait("[...document.querySelectorAll('button')].some(b=>b.textContent==='Sign in with AniList')");
 assert.equal(await run("document.querySelector('[aria-label=\"AniList access token\"]')===null && document.querySelector('[aria-label=\"AniList client ID\"]')===null"),true);
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Sign in with AniList').click()");await wait("document.body.textContent.includes('Waiting for AniList')");assert.equal(await run('fixture.signIns'),1);
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Cancel sign-in').click()");await wait("[...document.querySelectorAll('button')].some(b=>b.textContent==='Sign in with AniList' && !b.disabled)");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Sign in with AniList').click()");await wait('fixture.signIns===2');
 await run("fixture.account={...fixture.account,connected:true,user:{id:7,name:'Account fixture',avatar:null,url:'https://anilist.co/user/7'},login:{configured:true,phase:'idle',message:null}};for(const listener of fixture.accountListeners)listener(structuredClone(fixture.account))");await wait("document.body.textContent.includes('Connected as Account fixture')");
 await wait("document.body.textContent.includes('List backups')");
 await run("document.querySelector('[aria-label=\"Automatically back up AniList lists\"]').click()");await wait('fixture.settings.sources.anilistAutoBackup===true');
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Back up now').click()");await wait('fixture.account.backupCount===1');
 await wait("![...document.querySelectorAll('button')].find(b=>b.textContent==='Export latest').disabled");await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Export latest').click()");await wait("document.body.textContent.includes('Backup exported')");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Disconnect AniList').click()");await wait("[...document.querySelectorAll('button')].some(b=>b.textContent==='Sign in with AniList')");assert.equal(await run('fixture.account.connected'),false);
 const press=async name=>run("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent).startsWith("+JSON.stringify(name)+")).click()");
 await section('Backups');await wait("document.body.textContent.includes('Everything is backed up')");assert.equal(await run("[...document.querySelectorAll('button')].filter(b=>b.textContent==='Restore').length"),4);
 await press('Show 2 older');await wait("[...document.querySelectorAll('button')].filter(b=>b.textContent==='Restore').length===6");await press('Back up now');await wait("fixture.copies.length===7");
 await run("document.querySelector('[aria-label=\"Back up automatically\"]').click()");await wait('fixture.settings.app.autoBackup===false');
 await press('Choose file');await wait("document.body.textContent.includes('not a Vestra backup')");
 await press('Restore Yesterday');await wait("document.querySelector('dialog[open]')");assert.equal(await run("[...document.querySelectorAll('dialog input')].map(i=>i.checked).join()"),'true,true,true,false','Settings stay as they are unless chosen');
 await run("document.querySelector('dialog [aria-label=Extensions]').click()");await run("document.querySelector('dialog .btn-primary').click()");await wait('fixture.restoring');assert.equal(await run('JSON.stringify(fixture.restoring)'),JSON.stringify({id:'copy-1',parts:['lists','progress']}));
 await run("document.querySelector('dialog').close()");
 await section('Torrents');await wait("document.querySelector('[aria-label=\"Download category\"]')");assert.equal(await run("document.querySelector('input[type=password]').value"),'');assert.equal(await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Test connection').disabled"),true);
 await run("document.querySelector('[aria-label=\"Enable qBittorrent\"]').click()");await wait('fixture.settings.downloads.qbittorrentEnabled===true');
 await run("[...document.querySelectorAll('a')].find(a=>a.textContent==='Open downloads').click()");await wait("document.body.textContent.includes('Fixture download')");
 await wait("document.querySelector('[aria-label=\"Pause Fixture download\"]')");await run("document.querySelector('[aria-label=\"Pause Fixture download\"]').click()");await wait("fixture.paused==='a'.repeat(40)");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Add transfer').click()");await wait("document.querySelector('textarea')");
 await run("var field=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'magnet:?xt=urn:btih:fixture');field.dispatchEvent(new Event('input',{bubbles:true}))");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Add to qBittorrent').click()");await wait("fixture.added?.[0]==='magnet:?xt=urn:btih:fixture'");
 await run("[...document.querySelectorAll('a')].find(a=>a.textContent==='Connection settings').click()");await wait("document.querySelector('[aria-label=\"Download category\"]')");
 await section('Diagnostics');await wait("document.body.textContent.includes('Last stream failed')");assert.equal(await run("document.body.textContent.includes('taking too long') || document.body.textContent.includes('load this video in time')"),true);
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Check extension updates').click()");await wait("document.body.textContent.includes('Update 1.1.0 available')");assert.equal(await run("document.body.textContent.includes('Update 9.0.0')"),false);
 await section('Updates');await wait("document.querySelector('#app-updates')");
 await section('Appearance');await wait("document.querySelector('[role=group][aria-label=Theme]')");
 assert.equal(await run("!!document.querySelector('[aria-label=\"Navigation layout\"]')"),false,'The top menu is the only navigation');
 const background=async color=>{await run("var hex=document.querySelector('[aria-label=\"Background color hex\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(hex,"+JSON.stringify(color)+");hex.dispatchEvent(new Event('input',{bubbles:true}))");};
 await background('#1b2a3a');await wait("document.documentElement.dataset.colorMode==='dark'");assert.equal(await run('fixture.settings.appearance.theme'),'light','A dark background turns the ink light without changing the theme');
 await background('#dfeadf');await wait("document.documentElement.dataset.colorMode==='light'");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Reset appearance').click()");await wait("document.documentElement.dataset.colorMode==='dark'");
 if(process.env.VESTRA_SETTINGS_SCREENSHOT){const fs=require('node:fs'),path=require('node:path');fs.mkdirSync(path.dirname(process.env.VESTRA_SETTINGS_SCREENSHOT),{recursive:true});for(const width of [1280,700]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,350));fs.writeFileSync(process.env.VESTRA_SETTINGS_SCREENSHOT+'-'+width+'.png',(await win.webContents.capturePage()).toPNG());}}

 if(process.env.VESTRA_ANILIST_SCREENSHOT){const fs=require('node:fs'),path=require('node:path');await section('Accounts');await wait("[...document.querySelectorAll('button')].some(b=>b.textContent==='Sign in with AniList')");fs.mkdirSync(path.dirname(process.env.VESTRA_ANILIST_SCREENSHOT),{recursive:true});for(const width of [1280,700,420]){win.setContentSize(width,900);await new Promise(r=>setTimeout(r,150));await run("[...document.querySelectorAll('h3')].find(h=>h.textContent==='AniList account').scrollIntoView({block:'start'})");assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);fs.writeFileSync(process.env.VESTRA_ANILIST_SCREENSHOT+'-'+width+'.png',(await win.webContents.capturePage()).toPNG());}}
 await run('fixture.openTopBar()');await wait("document.querySelector('.cine-avatar')");
 await run("document.querySelector('.cine-avatar').click()");await wait("document.querySelector('.cine-profile:popover-open nav a')");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Sign in with AniList').click()");await wait("document.body.textContent.includes('Waiting for AniList')");
 await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Cancel sign-in').click()");await wait("!document.body.textContent.includes('Waiting for AniList')");
 await run("fixture.account={...fixture.account,connected:true,user:{id:7,name:'Sidebar fixture',avatar:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2228%22 height=%2228%22/%3E',url:'https://anilist.co/user/7'}};for(const listener of fixture.accountListeners)listener(structuredClone(fixture.account))");
 await wait("document.querySelector('.cine-avatar img')?.complete");assert.equal(await run("document.querySelector('.cine-avatar').getAttribute('aria-label')"),'Menu, signed in as Sidebar fixture');
 if(process.env.VESTRA_SIDEBAR_SCREENSHOT){const fs=require('node:fs');win.setContentSize(700,700);await new Promise(r=>setTimeout(r,150));fs.writeFileSync(process.env.VESTRA_SIDEBAR_SCREENSHOT,(await win.webContents.capturePage()).toPNG());}
 await run("document.querySelector('.cine-avatar img').dispatchEvent(new Event('error'))");await wait("!document.querySelector('.cine-avatar img')");
 for(const [width,height] of [[1280,900],[960,460]]){win.setContentSize(width,height);await new Promise(r=>setTimeout(r,80));assert.equal(await run("(()=>{const r=document.querySelector('.cine-profile').getBoundingClientRect();return r.top>=0 && r.right<=innerWidth && r.left>=0})()"),true,'Profile menu leaves the window at '+width);assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);assert.equal(await run("[...document.querySelectorAll('.cine-window button')].at(-1).getBoundingClientRect().right<=innerWidth"),true);}
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await wait("!document.querySelector('.cine-profile:popover-open')");
 await run("document.querySelector('.cine-avatar').click()");await wait("document.querySelector('.cine-profile:popover-open button')");await run("[...document.querySelectorAll('button')].find(b=>b.textContent==='Disconnect AniList').click()");await wait("document.querySelector('.cine-avatar').getAttribute('aria-label')==='Menu'");
 assert.equal(await run("document.querySelector('.cine-profile-account a').getAttribute('href')"),'/settings?section=connections');
 console.log('PASS profile menu sign-in, cancel, live avatar, fallback, disconnect, Escape dismissal and placement at the smallest window');
 await run('fixtureRoot.unmount()');await wait('fixture.listeners.size===0 && fixture.accountListeners.size===0');console.log('PASS setting search, dependency retention, default source, scanner JSON validation, live colors, settings navigation, immediate appearance, partial persistence, failure recovery, torrent setup, health, updates and cleanup');win.destroy();app.exit(0);
 }catch(e){console.error(e);win?.destroy();app.exit(1);}});`,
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
      reject(Error("Settings UI timed out"));
    }, 60000);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      code === 0
        ? accept()
        : reject(Error("Settings UI failed (" + code + ")"));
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
