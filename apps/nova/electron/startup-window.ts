import { app, BrowserWindow, dialog } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { handleIpc, secureWindow } from "./ipc-security";
import { StartupGate } from "./startup-gate";

/** The splash's ending takes about two seconds at most; never wait on it longer. */
const ENDING_LIMIT_MS = 3500;
const FADE_MS = 320;

export function createStartupWindow(options: {
  icon: string;
  rendererRoot: string;
  main: () => BrowserWindow | null;
  devUrl?: string;
}) {
  const file = join(options.rendererRoot, "splash.html");
  const url = options.devUrl
    ? `${options.devUrl}/splash.html`
    : pathToFileURL(file).href;
  const splash = new BrowserWindow({
    width: 800,
    height: 540,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: "Starting Vestra Nova",
    icon: options.icon,
    backgroundColor: "#08080a",
    webPreferences: {
      preload: join(__dirname, "preload-splash.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // The ending must still run if another window covers the splash.
      backgroundThrottling: false,
    },
  });
  let revealed = false;
  let endingTimer: ReturnType<typeof setTimeout> | undefined;
  /** Show the app behind the splash, then fade the splash away. */
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    clearTimeout(endingTimer);
    const main = options.main();
    const live = !splash.isDestroyed();
    if (live) splash.setAlwaysOnTop(true);
    if (main && !main.isDestroyed()) {
      main.maximize();
      main.show();
      main.focus();
    }
    if (!live) return;
    if (gate.snapshot().appearance?.reducedMotion) {
      splash.destroy();
      return;
    }
    const started = Date.now();
    const fade = setInterval(() => {
      const left = 1 - (Date.now() - started) / FADE_MS;
      if (!splash.isDestroyed() && left > 0) splash.setOpacity(left);
      else {
        clearInterval(fade);
        if (!splash.isDestroyed()) splash.destroy();
      }
    }, 16);
  };
  secureWindow(splash, "splash", url);
  const gate = new StartupGate(
    app.getVersion(),
    (state) => {
      if (!splash.isDestroyed())
        splash.webContents.send("startup:changed", state);
    },
    () => {
      endingTimer = setTimeout(reveal, ENDING_LIMIT_MS);
    },
  );
  handleIpc("startup:state", () => gate.snapshot());
  handleIpc("startup:continue", () => gate.continue());
  handleIpc("startup:finished", () => {
    if (gate.snapshot().opened) reveal();
  });
  handleIpc("startup:quit", () => app.quit());
  handleIpc("startup:retry", () => {
    app.relaunch();
    app.quit();
  });
  handleIpc("startup:renderer-ready", (event, warnings: unknown) => {
    if (event.sender !== options.main()?.webContents)
      throw Error("Only the app can confirm readiness.");
    if (
      !Number.isInteger(warnings) ||
      (warnings as number) < 0 ||
      (warnings as number) > 6
    )
      throw Error("Invalid startup result.");
    gate.rendererReady(warnings as number);
  });
  const shown = new Promise<void>((resolve, reject) => {
    splash.once("ready-to-show", () => {
      splash.show();
      resolve();
    });
    void (options.devUrl ? splash.loadURL(url) : splash.loadFile(file)).catch(
      (error) => {
        gate.dispose();
        dialog.showErrorBox(
          "Vestra couldn't start",
          "The startup screen couldn't load. Restart Nova, or reinstall the latest build.",
        );
        app.quit();
        reject(error);
      },
    );
  });
  splash.on("close", () => {
    if (!gate.snapshot().opened) app.quit();
  });
  // Closing the splash during its ending goes straight to the app.
  splash.on("closed", () => {
    if (gate.snapshot().opened) reveal();
  });
  app.once("will-quit", () => {
    clearTimeout(endingTimer);
    gate.dispose();
  });
  return {
    gate,
    shown,
    focus: () => {
      if (!splash.isDestroyed()) {
        splash.show();
        splash.focus();
      }
    },
  };
}
