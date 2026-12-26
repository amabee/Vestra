import { build } from "esbuild";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = await mkdtemp(join(nova, "node_modules/.update-prompt-ui-"));
const require = createRequire(import.meta.url);

async function runner(config) {
  const { app, BrowserWindow } = require("electron");
  const assert = require("node:assert/strict");
  const fs = require("node:fs/promises");
  const path = require("node:path");
  app.setPath("userData", path.join(config.scratch, "profile"));
  app.commandLine.appendSwitch("disable-gpu");
  await app.whenReady();
  const win = new BrowserWindow({
    show: false,
    width: 1040,
    height: 850,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      offscreen: true,
    },
  });
  try {
    await win.loadFile(path.join(config.scratch, "index.html"));
    const run = async (source) => {
      try {
        return await win.webContents.executeJavaScript(source);
      } catch (error) {
        throw Error(source + ": " + error.message);
      }
    };
    const wait = async (source) => {
      const end = Date.now() + 7000;
      while (Date.now() < end) {
        if (await run(source)) return;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw Error("Update prompt did not reach " + source);
    };
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const capture = async (name, width, height) => {
      if (!config.screenshots) return;
      win.setContentSize(width, height);
      await pause(150);
      assert.equal(
        await run("document.documentElement.scrollWidth<=innerWidth"),
        true,
      );
      assert.equal(
        await run(
          "(()=>{const b=document.querySelector('dialog[open]').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight})()",
        ),
        true,
      );
      await fs.mkdir(config.screenshots, { recursive: true });
      await fs.writeFile(
        path.join(config.screenshots, name + ".png"),
        (await win.webContents.capturePage()).toPNG(),
      );
    };
    await wait("fixture.listeners.size===2");
    assert.equal(
      await run("document.querySelectorAll('dialog[open]').length"),
      0,
    );
    await run(
      "fixturePlayer.setState({item:{id:'playing'}});fixture.push({phase:'available',version:'0.2.8'})",
    );
    await pause(1100);
    assert.equal(
      await run("document.querySelectorAll('dialog[open]').length"),
      0,
      "Announcements must wait for playback",
    );
    await run(
      "fixture.visible=false;fixturePlayer.setState({item:null});document.dispatchEvent(new Event('visibilitychange'))",
    );
    await pause(100);
    assert.equal(
      await run("document.querySelectorAll('dialog[open]').length"),
      0,
      "Announcements must wait for a visible window",
    );
    await run(
      "fixture.visible=true;document.getElementById('other').showModal();document.dispatchEvent(new Event('visibilitychange'))",
    );
    await pause(100);
    assert.equal(
      await run(
        "document.querySelectorAll('.nova-update-dialog[open]').length",
      ),
      0,
      "Announcements must not stack over another modal",
    );
    await run(
      "document.getElementById('other').close();document.querySelector('[aria-haspopup=dialog]').focus();document.dispatchEvent(new Event('visibilitychange'))",
    );
    await wait(
      "document.querySelector('.nova-update-dialog[open]')&&document.querySelector('.nova-update-companion img').naturalWidth&&document.querySelector('.nova-update-mascot').naturalWidth",
    );
    assert.equal(await run("fixture.downloads+fixture.installs"), 0);
    assert.equal(
      await run(
        "document.querySelector('dialog[open]').contains(document.activeElement)",
      ),
      true,
    );
    assert.equal(
      await run(
        "document.querySelectorAll('.nova-update-notes img,.nova-update-notes script').length",
      ),
      0,
    );
    assert.equal(
      await run(
        "document.querySelector('.nova-update-notes strong').textContent",
      ),
      "Complete manga ports",
    );
    assert.equal(
      await run("document.querySelector('dialog[open] h2').textContent"),
      "Vestra 0.2.8",
    );
    assert.equal(
      await run("document.querySelector('.nova-update-words p').textContent"),
      "A new version is available. You have 0.2.7.",
    );
    assert.equal(
      await run(
        "document.querySelectorAll('.nova-update-dialog[data-christmas],.nova-update-notes .highlights').length",
      ),
      0,
      "Only a list of named changes is laid out as highlights",
    );
    assert.equal(
      await run(
        "getComputedStyle(document.querySelector('.nova-update-star')).visibility",
      ),
      "hidden",
      "The line is quiet until there is a download",
    );
    // Notes as they are really published, with their own title and install steps.
    await run(
      `fixture.push({version:'1.1.0',releaseNotes:${JSON.stringify(config.published)}})`,
    );
    await wait(
      "document.querySelector('.nova-update-dialog h2').textContent==='Vestra 1.1'",
    );
    assert.deepEqual(
      await run(
        "[document.querySelectorAll('.nova-update-notes .highlights > li').length,document.querySelectorAll('.nova-update-notes h2').length,/installer|code-signed/.test(document.querySelector('.nova-update-notes').textContent),document.querySelector('.nova-update-notes').textContent.includes('carry over')]",
      ),
      [6, 0, false, true],
    );
    await wait(
      "document.querySelector('.nova-update-card').style.transform === ''",
    );
    await capture("available-desktop", 1040, 850);
    await capture("available-compact", 420, 760);
    await run("document.documentElement.dataset.colorMode='light'");
    await capture("available-light", 1040, 850);
    await run("document.documentElement.dataset.colorMode='dark'");
    await capture("available-small", 960, 640);
    await run(
      "fixture.push({phase:'downloading',progress:{percent:62,transferred:94*1048576,total:152*1048576,bytesPerSecond:3*1048576}})",
    );
    await wait(
      "document.querySelector('.nova-update-hint strong')?.textContent==='62%, less than a minute left'",
    );
    await wait(
      "Math.abs(document.querySelector('.nova-update-star').getBoundingClientRect().left-document.querySelector('.nova-update-line').getBoundingClientRect().left-document.querySelector('.nova-update-line').offsetWidth*.62)<6",
    );
    await capture("downloading", 1040, 850);
    // The button under the pointer changes when a download finishes.
    await run(
      "document.querySelector('.nova-update-main').focus();fixture.push({phase:'downloaded',progress:null})",
    );
    await wait(
      "document.querySelector('.nova-update-main').textContent==='Restart and install'",
    );
    await run("document.querySelector('.nova-update-main').click()");
    assert.equal(
      await run("fixture.installs"),
      0,
      "A press meant for Keep browsing must not restart the app",
    );
    assert.equal(
      await run(
        "document.activeElement===document.querySelector('.nova-update-main')",
      ),
      true,
    );
    await pause(1700);
    await capture("ready-after-download", 1040, 850);
    await run(
      `fixture.push({phase:'available',version:'0.2.8',releaseNotes:${JSON.stringify(config.notes)}})`,
    );
    // The header button left during the download, so open it afresh.
    await run("document.querySelector('.nova-update-close').click()");
    await wait(
      "!document.querySelector('.nova-update-dialog[open]')&&document.querySelector('[aria-haspopup=dialog]')?.textContent.includes('0.2.8')",
    );
    await run(
      "document.querySelector('[aria-haspopup=dialog]').focus();document.querySelector('[aria-haspopup=dialog]').click()",
    );
    await wait("document.querySelector('.nova-update-dialog[open]')");
    await run(
      "document.querySelector('dialog[open]').dispatchEvent(new Event('cancel',{cancelable:true}))",
    );
    await wait("!document.querySelector('.nova-update-dialog[open]')");
    assert.equal(
      await run("document.activeElement.getAttribute('aria-haspopup')"),
      "dialog",
    );
    await run(
      "fixture.push({phase:'checking'});fixture.push({phase:'available'})",
    );
    await pause(1100);
    assert.equal(
      await run(
        "document.querySelectorAll('.nova-update-dialog[open]').length",
      ),
      0,
      "Same-version checks must not nag",
    );
    await run(
      "fixture.month=11;document.querySelector('[aria-haspopup=dialog]').click()",
    );
    const checkWinter = async () => {
      await wait(
        "document.querySelector('.nova-update-dialog[open][data-christmas] .nova-update-companion img')?.naturalWidth",
      );
      assert.equal(
        await run(
          "getComputedStyle(document.querySelector('.nova-update-scenery > div')).backgroundImage.includes('christmas')",
        ),
        true,
        "December changes the scene",
      );
    };
    win.setContentSize(390, 650);
    await checkWinter();
    await capture("available-christmas", 1040, 850);
    await checkWinter();
    await run(
      "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Download update').click()",
    );
    await wait("document.querySelector('dialog[open] progress')?.value===42");
    assert.equal(await run("fixture.installs"), 0);
    await run(
      "fixture.push({phase:'error',message:'Connection interrupted.'})",
    );
    await wait(
      "document.querySelector('dialog[open] [role=alert]')?.textContent==='Connection interrupted.'",
    );
    await run(
      "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Retry download').click()",
    );
    await wait("fixture.downloads===2");
    await run(
      "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Keep browsing').click()",
    );
    await wait("!document.querySelector('.nova-update-dialog[open]')");
    win.webContents.debugger.attach("1.3");
    await win.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await run("fixture.push({phase:'downloaded',message:null,progress:null})");
    await wait(
      "document.querySelector('.nova-update-dialog[open] .nova-update-words p')?.textContent==='Ready to install.'",
    );
    assert.equal(
      await run(
        "getComputedStyle(document.querySelector('.nova-update-card')).transform",
      ),
      "none",
    );
    assert.equal(
      await run("document.querySelectorAll('.nova-update-flake').length"),
      0,
      "Nothing drifts when motion is reduced",
    );
    assert.equal(
      await run(`(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(".nova-update-words h2"));
        return range.getBoundingClientRect().right <= document.querySelector(".nova-update-mascot").getBoundingClientRect().left;
      })()`),
      true,
      "A three-part version stops short of the mascot",
    );
    await capture("ready-desktop", 1040, 850);
    win.webContents.debugger.detach();
    assert.equal(await run("fixture.installs"), 0);
    await run(
      "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Restart and install').click()",
    );
    await wait("fixture.installs===1");
    await run(
      "sessionStorage.setItem('fixture-installed','yes');sessionStorage.setItem('fixture-month','11')",
    );
    await win.reload();
    await wait(
      "document.querySelector('dialog[open] h2')?.textContent==='What’s new'",
    );
    await checkWinter();
    assert.equal(
      await run("fixture.notesRequests"),
      0,
      "Downloaded notes should survive the upgrade offline",
    );
    assert.equal(
      await run("document.querySelector('.nova-update-words p').textContent"),
      "You are now on Vestra 0.2.8.",
    );
    assert.equal(
      await run(
        "document.querySelector('.nova-update-notes strong').textContent",
      ),
      "Complete manga ports",
    );
    assert.equal(
      await run("Boolean(document.querySelector('.nova-update-notes h2'))"),
      false,
      "Duplicate What’s New heading should be removed",
    );
    await capture("just-installed", 1040, 850);
    await capture("just-installed-compact", 420, 760);
    await run(
      "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Done').click()",
    );
    await wait("!document.querySelector('dialog[open]')");
    await win.reload();
    await wait("fixture.listeners.size===2");
    await pause(200);
    assert.equal(
      await run("Boolean(document.querySelector('dialog[open]'))"),
      false,
      "Acknowledged versions should stay dismissed after restart",
    );
    assert.equal(await run("fixture.notesRequests"), 0);
    await run("sessionStorage.setItem('fixture-installed','manual')");
    await win.reload();
    await wait(
      "document.querySelector('dialog[open] h2')?.textContent==='What’s new'",
    );
    assert.equal(
      await run("fixture.notesRequests"),
      1,
      "A manual install should look up notes for its version",
    );
    await run("fixtureRoot.unmount()");
    await wait("fixture.listeners.size===0");
    console.log(
      "PASS update modal: playback/visibility/modal deferral, focus/Escape, safe notes, published notes, December scene, moving line, progress/retry, explicit restart, reduced motion, and once-per-version notes after automatic and manual installs",
    );
    win.destroy();
    app.exit(0);
  } catch (error) {
    console.error(error);
    win.destroy();
    app.exit(1);
  }
}

try {
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import {UpdatePrompt} from './renderer/src/components/updates/update-prompt';import {UpdateIndicator} from './renderer/src/components/updates/app-updates';import {usePlayer} from './renderer/src/lib/player-store';window.fixturePlayer=usePlayer;window.fixtureRoot=createRoot(document.getElementById('root'));fixtureRoot.render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><UpdateIndicator/><UpdatePrompt/></QueryClientProvider>);`,
      resolveDir: nova,
      loader: "tsx",
    },
    bundle: true,
    format: "iife",
    tsconfig: join(nova, "renderer/tsconfig.json"),
    loader: { ".webp": "dataurl", ".svg": "dataurl" },
    outfile: join(scratch, "ui.js"),
    plugins: [
      {
        name: "bridge",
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
  const main = await readFile(join(nova, "dist-renderer/index.html"), "utf8");
  const css = [...main.matchAll(/<link[^>]*href="([^"]+\.css)"/g)]
    .map(
      (m) =>
        `<link rel="stylesheet" href="${pathToFileURL(resolve(nova, "dist-renderer", m[1])).href}">`,
    )
    .join("");
  if (!css) throw Error("Build the renderer before testing the update modal.");
  const notes =
    '<h2>What’s new</h2><ul><li><strong>Complete manga ports</strong> in Foundry.</li><li>Better support for manga image CDNs.</li></ul><img src="https://notes.invalid/tracker"><script>window.fixtureAttack=1</script>';
  const published =
    "<h2>Vestra 1.1</h2>\n<ul>\n<li><strong>Press Play and it plays.</strong> Vestra picks a source for you, and tries the next one if it does not start. You can still choose your own in the player.</li>\n<li><strong>One search for everything.</strong> Press Ctrl+K anywhere to find titles, pages and settings, or to pick up what you were watching or reading.</li>\n<li><strong>Up next.</strong> The next episode is offered near the end of the current one, and the next chapter when you finish a chapter.</li>\n<li><strong>No more endless loading.</strong> Slow videos let you switch source or go back, look for a faster server, and stop after 45 seconds.</li>\n<li><strong>Clean up your downloads.</strong> Delete saved videos and chapters, and clear entries whose files are gone.</li>\n<li><strong>An easier start.</strong> A short setup suggests sources for what you like, with an optional AniList sign-in.</li>\n</ul>\n<p>Your settings, progress and extensions carry over.</p>\n<h2>Windows</h2>\n<p>Use <strong>Check for updates</strong> in Nova or download the Windows x64 installer below. The installer is not code-signed, so Windows may ask you to confirm before it runs.</p>";
  await writeFile(
    join(scratch, "index.html"),
    `<!doctype html><html data-theme="vestra"><head><meta name="viewport" content="width=device-width,initial-scale=1">${css}</head><body style="padding:2rem"><div id="root"></div><dialog id="other">Other task</dialog><script>
    const installed=sessionStorage.getItem('fixture-installed');
    if(!installed)localStorage.setItem('vestra.whats-new.seen-version','0.2.7');
    window.fixture={month:Number(sessionStorage.getItem('fixture-month') ?? 0),visible:true,state:{phase:'idle',currentVersion:installed==='manual'?'0.2.9':installed?'0.2.8':'0.2.7',version:null,releaseNotes:${JSON.stringify(notes).replace(/</g, "\\u003c")},lastCheckedAt:null,progress:null,message:null},listeners:new Set(),downloads:0,installs:0,notesRequests:0};Date.prototype.getMonth=()=>fixture.month;Object.defineProperty(document,'visibilityState',{get:()=>fixture.visible?'visible':'hidden'});
    fixture.push=s=>{fixture.state={...fixture.state,...s};for(const listener of fixture.listeners)listener(structuredClone(fixture.state));};
    window.fixtureBridge={updates:{state:async()=>fixture.state,installedNotes:async()=>{fixture.notesRequests++;return fixture.state.releaseNotes;},onChanged:listener=>{fixture.listeners.add(listener);return()=>fixture.listeners.delete(listener);},download:async()=>{fixture.downloads++;fixture.push({phase:'downloading',progress:{percent:42,total:104857600,transferred:44040192,bytesPerSecond:2097152}});return fixture.state;},install:async()=>{fixture.installs++;fixture.push({phase:'installing'});return fixture.state;}}};
  </script><script src="ui.js"></script></body></html>`,
  );
  await writeFile(
    join(scratch, "runner.cjs"),
    `(${runner.toString()})(${JSON.stringify({ scratch, notes, published, screenshots: process.env.VESTRA_UPDATE_SCREENSHOTS ?? null })});`,
  );
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((accept, reject) => {
    const child = spawn(require("electron"), [join(scratch, "runner.cjs")], {
      env,
      windowsHide: true,
      stdio: "inherit",
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Update modal fixture timed out"));
    }, 45000);
    child.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      code === 0
        ? accept()
        : reject(Error("Update modal fixture failed (" + code + ")"));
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
