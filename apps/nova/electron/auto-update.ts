import { handleIpc } from "./ipc-security";
import { app, BrowserWindow, net, type IpcMainInvokeEvent } from "electron";
import { autoUpdater } from "electron-updater";
import { UpdateController } from "./update-controller";

export function initAutoUpdate(
  window: () => BrowserWindow | null,
  onState?: (state: import("../shared/updates").AppUpdateState) => void,
  checkImmediately = false,
): UpdateController {
  // Portable launches and source runs have no installed NSIS upgrade target.
  const enabled =
    app.isPackaged &&
    process.platform === "win32" &&
    !process.env.PORTABLE_EXECUTABLE_DIR;
  const controller = new UpdateController(
    enabled ? autoUpdater : null,
    app.getVersion(),
    (state) => {
      onState?.(state);
      const target = window();
      if (target && !target.isDestroyed())
        target.webContents.send("updates:changed", state);
    },
  );
  const trusted = (event: IpcMainInvokeEvent) => {
    if (
      event.sender !== window()?.webContents ||
      event.senderFrame !== event.sender.mainFrame
    )
      throw Error("Update controls are only available in the app window.");
  };
  handleIpc("updates:state", (event) => {
    trusted(event);
    return controller.snapshot();
  });
  handleIpc("updates:installed-notes", async (event) => {
    trusted(event);
    const version = app.getVersion();
    if (!enabled || !/^\d+\.\d+\.\d+$/.test(version)) return "";
    try {
      const response = await net.fetch(
        `https://api.github.com/repos/amabee/Vestra/releases/tags/v${version}`,
        {
          headers: { Accept: "application/vnd.github.html+json" },
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) return "";
      const release: unknown = await response.json();
      return release !== null &&
        typeof release === "object" &&
        "tag_name" in release &&
        release.tag_name === `v${version}` &&
        "draft" in release &&
        release.draft === false &&
        "prerelease" in release &&
        release.prerelease === false &&
        "body_html" in release &&
        typeof release.body_html === "string"
        ? release.body_html.slice(0, 6000)
        : "";
    } catch {
      return "";
    }
  });
  handleIpc("updates:check", (event) => {
    trusted(event);
    return controller.check();
  });
  handleIpc("updates:download", (event) => {
    trusted(event);
    return controller.download();
  });
  handleIpc("updates:install", (event) => {
    trusted(event);
    return controller.install();
  });
  app.once("will-quit", () => controller.dispose());
  onState?.(controller.snapshot());
  controller.start(checkImmediately ? 0 : 30000);
  return controller;
}
