import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, copyFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const nova = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  scratch = await mkdtemp(join(nova, "node_modules/.plugin-runtime-"));
try {
  await build({
    stdin: {
      contents: `export * from './electron/extensions';export {getDriver} from './electron/services';export {getSettings,saveSettings} from '@vestra/storage';export {NativePluginRegistry,extensionManifestSchema} from '@vestra/extension-host';`,
      resolveDir: nova,
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["electron"],
    outfile: join(scratch, "manager.cjs"),
    define: { "import.meta.url": "__bundleURL" },
    banner: {
      js: 'const __bundleURL=require("node:url").pathToFileURL(__filename).href;',
    },
  });
  for (const name of ["extension-worker.js", "emscripten-module.wasm"])
    await copyFile(join(nova, "dist-electron", name), join(scratch, name));
  const source = `export function activate({host}){let count=0;async function view(){const library=host.readLibrary?await host.readLibrary():[];const progress=host.readProgress?await host.readProgress():{};return {title:"Worker plugin",items:[{id:"state",title:library.length+" / "+Object.keys(progress).length+" / "+count}],actions:[{id:"increment",label:"Increment"}]};}return {getPanel:view,async runAction(){count++;return view();},onEvent(){count+=10;}};}`;
  await writeFile(
    join(scratch, "runner.cjs"),
    `const {app}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(join(scratch, "profile"))});app.whenReady().then(async()=>{const m=require('./manager.cjs');try{const driver=m.getDriver();const settings=await m.getSettings(driver);await m.saveSettings(driver,{...settings,extensions:{...settings.extensions,secureMode:false}});const manifest=m.extensionManifestSchema.parse({id:'native-test',name:'Worker test',version:'1.0.0',sdkVersion:'1.8.0',main:'index.js',role:'plugin',permissions:['library:read','progress:read'],plugin:{panels:[{id:'main',title:'Main',actions:[{id:'increment',label:'Increment'}]}],events:['app:ready']}});const grant={extensionId:manifest.id,granted:manifest.permissions,allowedHosts:[],grantedForVersion:'1.0.0',grantedAt:new Date().toISOString()};const methods=await m.loadExtension({extensionId:manifest.id,source:${JSON.stringify(source)},grant,role:'plugin',pluginEvents:true,pluginActions:true});const registry=new m.NativePluginRegistry(m.callExtension,id=>m.listLoadedExtensions().includes(id));registry.attach({id:manifest.id,name:manifest.name,manifest,grant,type:'plugin',enabled:true},methods);await registry.emit('app:ready');assert.equal((await registry.getPanel(manifest.id,'main')).items[0].title,'0 / 0 / 10');assert.equal((await registry.runAction(manifest.id,'main','increment')).items[0].title,'0 / 0 / 11');await m.saveSettings(driver,{...settings,extensions:{...settings.extensions,secureMode:true}});await assert.rejects(()=>registry.getPanel(manifest.id,'main'),/Secure Mode/);await m.unloadExtension(manifest.id);assert.equal(registry.list().length,0);await assert.rejects(()=>registry.getPanel(manifest.id,'main'),/disabled/);console.log('PASS real utility worker: plugin panels/actions/hooks, permissioned library/progress relay, Secure Mode and unload');m.stopExtensionWorker();app.exit(0);}catch(error){console.error(error);m.stopExtensionWorker();app.exit(1);}});`,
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
      reject(Error("Plugin worker test timed out"));
    }, 60000);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error("Plugin runtime failed: " + code));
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
