import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(tmpdir(), "vestra-loading-ui-"));
try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {PlayerChrome} from './renderer/src/components/player/player-chrome';createRoot(document.getElementById('root')).render(<PlayerChrome/>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    tsconfig: join(nova, "renderer/tsconfig.json"),
    bundle: true,
    loader: { ".png": "dataurl" },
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
          }));
        },
      },
    ],
  });
  const theme = (
    await readdir(join(nova, "dist-renderer/assets")).catch(() => [])
  ).find((file) => file.startsWith("theme-") && file.endsWith(".css"));
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head>${theme ? `<link rel="stylesheet" href="${pathToFileURL(join(nova, "dist-renderer/assets", theme)).href}">` : ""}<link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script>
    window.fixture={commands:[],seeks:[],state:{running:true,idle:false,paused:false,position:40,duration:1440,volume:1,muted:false,speed:1,subtitleDelay:0,subtitleScale:1,tracks:[],chapters:[],subtitleVisible:true,error:null},playing:{title:'Fixture',episodeLabel:'Ep 1',index:0,total:2,sessionId:1,autoSkip:false,loading:true,skips:[{kind:'opening',startSeconds:30,endSeconds:120}]}};
    window.fixtureBridge={subtitleFonts:{installed:async()=>[],search:async q=>{if(fixture.rejectSearch)throw Error("fixture search failure");return ["Roboto"]},install:async family=>{fixture.installedFont=family;return family}},mpv:{onState:fn=>{fixture.stateChanged=fn;return ()=>{};},subscribe:async()=>fixture.state,setSubtitlePosition:async n=>{fixture.height=n},setSubtitleFont:async n=>{if(fixture.rejectStyle)throw Error("fixture rejection");fixture.font=n},setSpeed:async n=>fixture.speed=n,seekBy:async n=>(fixture.steps??=[]).push(n),setSubtitleColor:async n=>{if(fixture.rejectStyle)throw Error("fixture rejection");fixture.color=n},seek:async n=>fixture.seeks.push(n)},player:{onNowPlaying:fn=>{fixture.playingChanged=fn;return ()=>{};},getNowPlaying:async()=>fixture.playing,setInteractive:async()=>{},setAnimeProvider:async n=>fixture.provider=n,send:async n=>fixture.commands.push(n),focus:async()=>{}},window:{isFullscreen:async()=>false,setFullscreen:async n=>fixture.fullscreen=n}};
  </script><script src="fixture.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `
    const {app,BrowserWindow}=require('electron');const assert=require('node:assert/strict');
    app.setPath("userData",${JSON.stringify(join(scratch, "profile"))});app.commandLine.appendSwitch('disable-gpu');app.whenReady().then(async()=>{
      const win=new BrowserWindow({show:false,webPreferences:{offscreen:true,contextIsolation:false}});
      win.webContents.on("console-message",e=>{if(e.level==="error")console.error(e.message)});
      const capture=async name=>{const prefix=process.env.VESTRA_LOADER_SCREENSHOT;if(!prefix)return;require('node:fs').mkdirSync(require('node:path').dirname(prefix),{recursive:true});for(const width of [1200,375]){win.setContentSize(width,700);await new Promise(r=>setTimeout(r,200));require('node:fs').writeFileSync(prefix+'-'+name+'-'+width+'.png',(await win.webContents.capturePage()).toPNG());}win.setContentSize(1000,700);};
      const run=s=>win.webContents.executeJavaScript(s);const until=async s=>{for(let i=0;i<150;i++){if(await run('Boolean('+s+')'))return;await new Promise(r=>setTimeout(r,20));}throw Error('Timeout '+s);};
      try {
        await win.loadFile(${JSON.stringify(join(scratch, "index.html"))});
        await until('document.querySelector(".video-loader")');
        assert.equal(await run('getComputedStyle(document.querySelector(".video-loader-track span")).animationName'),'video-loader-sweep');
        assert.equal(await run('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("Skip opening"))'),false);
        assert.equal(await run('document.querySelector(".video-loader-title").textContent+"|"+document.querySelector(".video-loader-episode").textContent'),'Fixture|Ep 1');
        assert.equal(await run('!!document.querySelector(".video-loader--opening")'),true);
        assert.equal(await run('!!document.querySelector(".video-loader [role=status]")'),true);
        await capture('opening');
        // After a while, waiting is a choice. Only the wait itself is real here.
        assert.equal(await run('[...document.querySelectorAll("button")].some(b=>b.textContent==="Choose another source")'),false);
        await new Promise(r=>setTimeout(r,8100));
        await until('document.querySelector(".video-loader")?.textContent.includes("This source is slow. You can keep waiting")');
        assert.equal(await run('document.querySelector(".player").dataset.idle'),undefined,'The way back stays visible');
        const press=async name=>{const at=await run('(()=>{const r=[...document.querySelectorAll(".video-loader button")].find(b=>b.textContent.trim().startsWith('+JSON.stringify(name)+')).getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()');for(const type of ['mouseDown','mouseUp'])win.webContents.sendInputEvent({type,button:'left',clickCount:1,...at});};
        await press('Go back');await until('fixture.commands.at(-1)==="close"');
        await press('Choose another source');await until('fixture.commands.at(-1)==="change-source"');
        await run('fixture.playing.animeProviders={options:[{id:"a",name:"First source"},{id:"b",name:"Second source"}],active:"a",pending:null,error:null,movesOn:true};fixture.playingChanged({...fixture.playing})');
        await until('document.querySelector(".video-loader")?.textContent.includes("the next one is tried")');await capture('slow');
        await press('Choose another source');await until('document.querySelector(".video-loader [data-player-panel]")');await capture('slow-source');
        await press('Second source');await until('fixture.provider?.id==="b"');
        await run('fixture.provider=undefined;delete fixture.playing.animeProviders;fixture.commands=[];fixture.playing={...fixture.playing,sessionId:1};fixture.playingChanged(fixture.playing)');
        await run('fixture.playing={...fixture.playing,loading:false};fixture.playingChanged(fixture.playing)');
        await until('!document.querySelector(".video-loader")');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("Skip opening"))');
        const label=name=>'document.querySelector("[aria-label="+JSON.stringify("'+name+'")+"]")';
        await run('window.press=(el,type="pointerdown")=>el.dispatchEvent(new PointerEvent(type,{bubbles:true}));window.click=el=>{press(el);el.click()};window.byText=t=>[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===t);0');
        await capture('controls');
        await until('fixture.height<100');
        // The button that opens a menu also closes it; pressing the picture does too.
        await run('click('+label('Settings')+')');await until('document.querySelector("[data-player-panel]")');
        await run('click('+label('Settings')+')');await until('!document.querySelector("[data-player-panel]")');
        await run('click('+label('Settings')+')');await until('document.querySelector("[data-player-panel]")');
        await capture('menu');
        await run('press(document.querySelector(".player"))');await until('!document.querySelector("[data-player-panel]")');
        // Pressing a control twice quickly is not a request for fullscreen.
        await run(label('Forward 10 seconds')+'.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');assert.equal(await run('fixture.fullscreen'),undefined);
        await run('document.querySelector(".player").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');await until('fixture.fullscreen===true');
        await run(label('Exit fullscreen')+'.click()');await until('fixture.fullscreen===false');
        await run(label('Back 10 seconds')+'.click();'+label('Forward 10 seconds')+'.click()');assert.deepEqual(await run('fixture.steps'),[-10,10]);
        assert.equal(await run(label('Previous episode')+'.disabled'),true);
        await run(label('Next episode')+'.click()');assert.equal(await run('fixture.commands.at(-1)'),'next');
        await run('byText("Skip opening").click()');assert.equal(await run('fixture.seeks.at(-1)'),120);
        assert.equal(await run(label('Seek')+'.getAttribute("aria-valuetext")'),'0:40 of 24:00');
        // Choosing another source.
        const sources='animeProviders:{options:[{id:"a",name:"First source"},{id:"b",name:"Second source"},{id:"c",name:"Third source"}],active:"a",pending:null,error:null';
        const row=t=>'[...document.querySelectorAll("[data-player-panel] button")].find(b=>b.textContent.trim().startsWith("'+t+'"))';
        await run('fixture.playingChanged({...fixture.playing,'+sources+',unavailable:["c"],notice:"Now playing from First source."}})');
        await until('document.querySelector(".player-notice")?.textContent==="Now playing from First source."');
        await run('click('+label('Settings')+')');await until(row('Source'));assert.match(await run(row('Source')+'.textContent'),/First source/);
        await run('click('+row('Source')+')');await until(row('Second source'));await capture('source');
        assert.equal(await run(row('First source')+'.getAttribute("aria-pressed")'),'true');
        assert.deepEqual(await run('['+row('Third source')+'.disabled,'+row('Third source')+'.textContent.includes("Not available")]'),[true,true]);
        await run('click('+row('Second source')+')');assert.deepEqual(await run('fixture.provider'),{id:'b',sessionId:1});
        await run('click('+label('Settings')+')');await until('!document.querySelector("[data-player-panel]")');
        // With another source left to try, a failure is only a longer wait.
        await run('fixture.playingChanged({...fixture.playing,playbackError:"Playback stopped",'+sources+',movesOn:true}})');
        await until('document.querySelector(".video-loader")');assert.equal(await run('!!byText("Try again")'),false);
        await run('fixture.playingChanged({...fixture.playing,playbackError:"Playback stopped",'+sources+',movesOn:false}})');
        await until('byText("Try again")');
        await run('fixture.playingChanged(fixture.playing)');await until('!byText("Try again")');
        // Near the end, the next episode is offered with a countdown.
        const nextUp='next:{label:"Episode 2",name:"A title of its own",image:null,autoplay:true}';
        await run('fixture.playingChanged({...fixture.playing,'+nextUp+'})');await new Promise(r=>setTimeout(r,60));
        assert.equal(await run('!!document.querySelector(".player-next")'),false,'Not while the episode is running');
        await run('fixture.stateChanged({...fixture.state,position:1428})');
        await until('document.querySelector(".player-next")?.textContent.includes("Up next in 12 seconds")');await capture('up-next');
        assert.match(await run('document.querySelector(".player-next").textContent'),/A title of its own/);
        await run('byText("Play now").click()');assert.equal(await run('fixture.commands.at(-1)'),'next');
        await run('byText("Cancel").click()');assert.equal(await run('fixture.commands.at(-1)'),'stay');
        await run('click('+label('Settings')+')');await until('!document.querySelector(".player-next")');
        await run('click('+label('Settings')+')');await until('document.querySelector(".player-next")');
        // Credits count as the end only when nothing comes after them.
        const credits=end=>'fixture.playingChanged({...fixture.playing,skips:[{kind:"ending",startSeconds:1300,endSeconds:'+end+',skipId:null}],'+nextUp+'})';
        await run(credits(1390)+';fixture.stateChanged({...fixture.state,position:1310})');
        await until('byText("Skip ending")');assert.equal(await run('!!document.querySelector(".player-next")'),false);
        await run(credits(1438));await until('document.querySelector(".player-next")?.textContent.includes("Up next when this ends")');
        assert.equal(await run('!!byText("Skip ending")'),false);
        // With autoplay off it waits to be asked.
        await run('fixture.playingChanged({...fixture.playing,next:{label:"Episode 2",name:null,image:null,autoplay:false}});fixture.stateChanged({...fixture.state,position:1440,ended:true,paused:true})');
        await until('byText("Not now")');assert.equal(await run('document.querySelector(".player-next p").textContent'),'Up next');
        await run('fixture.playingChanged(fixture.playing);fixture.stateChanged(fixture.state)');await until('!document.querySelector(".player-next")');
        // The controls fade while playing, and come back for a key press.
        await until('document.querySelector(".player").dataset.idle');await until('fixture.height===100');
        await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"l"}))');await until('!document.querySelector(".player").dataset.idle');
        await run('fixture.playingChanged(fixture.playing)');
        console.log('PASS controls: menus, double presses, seeking, episodes, skipping, sources, fading and subtitle height');
        await run('localStorage.setItem("vestra.subtitleFont","invalid; font");localStorage.setItem("vestra.subtitleColor","invalid-color");document.querySelector("button[aria-label=Settings]").click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.startsWith("Subtitles"))');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.startsWith("Subtitles")).click()');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.startsWith("Font"))');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.startsWith("Font")).click()');
        await until('document.querySelector("select")');
        assert.equal(await run('document.querySelector("select").value'),'');
        await run('var field=document.querySelector("select");field.value="Georgia";field.dispatchEvent(new Event("change",{bubbles:true}))');
        await until('fixture.font==="Georgia" && localStorage.getItem("vestra.subtitleFont")==="Georgia"');
        await run('fixture.rejectStyle=true;var field=document.querySelector("select");field.value="";field.dispatchEvent(new Event("change",{bubbles:true}))');
        await until('document.querySelector("[role=alert]")?.textContent.includes("Could not apply subtitle font")');
        assert.equal(await run('localStorage.getItem("vestra.subtitleFont")'),'Georgia');
        await run('fixture.rejectStyle=false;var field=document.querySelector("input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"Ro");field.dispatchEvent(new Event("input",{bubbles:true}))');
        await until('document.querySelector("[role=status]")?.textContent.includes("Searching")');
        await run('var field=document.querySelector("input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"");field.dispatchEvent(new Event("input",{bubbles:true}))');
        await until('!document.querySelector("[role=status]")?.textContent.includes("Searching")');
        await run('fixture.rejectSearch=true;var field=document.querySelector("input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"Ro");field.dispatchEvent(new Event("input",{bubbles:true}))');
        await until('document.querySelector("[role=alert]")?.textContent.includes("Could not search Google Fonts")');
        await run('fixture.rejectSearch=false;var field=document.querySelector("input[type=search]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"Rob");field.dispatchEvent(new Event("input",{bubbles:true}))');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("Roboto"))');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("Roboto")).click()');
        await until('fixture.installedFont==="Roboto" && fixture.font==="Roboto" && localStorage.getItem("vestra.subtitleFont")==="Roboto"');
        await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
        await until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.startsWith("Colour"))');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.startsWith("Colour")).click()');
        await until('Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Subtitle colour Yellow")');
        await run('fixture.rejectStyle=false;Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Subtitle colour Yellow").click()');
        await until('fixture.color==="#FFE600" && localStorage.getItem("vestra.subtitleColor")==="#FFE600"');
        await run('fixture.rejectStyle=true;Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")==="Subtitle colour Cyan").click()');
        await until('document.querySelector("[role=alert]")?.textContent.includes("Could not apply subtitle colour")');
        assert.equal(await run('localStorage.getItem("vestra.subtitleColor")'),'#FFE600');
        await run('document.querySelector("button[aria-label=Settings]").click()');
        console.log('PASS subtitle menu navigation, validated preferences, font/colour apply and failed command recovery');
        await run('fixture.stateChanged({...fixture.state,buffering:true,bufferedSeconds:2.5,downloadBytesPerSecond:1048576})');
        await until('document.querySelector(".video-loader")?.textContent.includes("Buffering")');
        assert.ok(await run('document.querySelector(".video-loader-health")?.textContent.includes("2.5 s ready")'));
        assert.equal(await run('!!document.querySelector(".video-loader--buffering")'),true);
        assert.equal(await run('!!document.querySelector(".video-loader-health").closest("[role=status]")'),false);
        await capture('buffering');
        assert.ok(await run('document.querySelector(".video-loader-health")?.textContent.includes("1.0 MB/s")'));
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
        assert.equal(await run('getComputedStyle(document.querySelector(".video-loader-ring")).animationName'),'none');
        win.webContents.debugger.detach();
        await run('fixture.stateChanged({...fixture.state,buffering:true,bufferedSeconds:NaN,downloadBytesPerSecond:-1})');
        await until('!document.querySelector(".video-loader-health")');
        await run('fixture.playingChanged({...fixture.playing,playbackError:"No playable mirror was available. Sub: C# provider worker stopped. https://secret.example/private-token"})');
        await until('document.querySelector("[role=alert]")?.textContent.includes("Playback was interrupted")');
        assert.equal(await run('!!document.querySelector(".video-loader")'),false);
        await capture('error');
        await run('Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Try again").click()');
        assert.equal(await run('fixture.commands.at(-1)'),'retry');
        assert.equal(await run('document.querySelector("[role=alert]").textContent.includes("C#")'),false);
        assert.equal(await run('document.querySelector("[role=alert]").textContent.includes("secret.example")'),false);
        await run('Array.from(document.querySelectorAll("[role=alert] button")).find(b=>b.textContent==="Close").click()');
        assert.equal(await run('fixture.commands.at(-1)'),'close');
        await run('fixture.playingChanged({...fixture.playing,playbackError:null});fixture.stateChanged({...fixture.state,error:"unrecognized private failure https://secret.example/token"})');
        await until('document.querySelector("[role=alert]")?.textContent.includes("We couldn")');
        assert.equal(await run('document.querySelector("[role=alert]").textContent.includes("secret")'),false);
        console.log('PASS native overlay animated loader, ready state, buffering, skip suppression and visible retry');
        win.destroy();app.exit(0);
      }catch(e){console.error(e);win.destroy();app.exit(1);}
    });
  `,
  );
  const require = createRequire(import.meta.url);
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
      reject(Error("Loading UI timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  assert.equal(code, 0);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
