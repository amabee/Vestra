import { getSettings } from "@vestra/storage";
import { app, BrowserWindow, dialog } from "electron";
import { join } from "node:path";
import { Backups, backupFileName } from "./backups";
import { handleIpc } from "./ipc-security";
import { getDriver, resolveDataDir } from "./services";

let backups: Backups | null = null;
/** Beside the data folder, so losing one does not take the other with it. */
const service = () =>
  (backups ??= new Backups(
    resolveDataDir(),
    join(app.getPath("userData"), "backups"),
  ));

const FILTERS = [{ name: "Vestra backup", extensions: ["vestrabackup"] }];

/** Returns whether this start was meant to restore a copy. */
export async function applyRequestedBackup(): Promise<boolean> {
  await service().applyRequested();
  return service().sessionRestored() !== null;
}

export function registerBackupIpc() {
  handleIpc("backups:list", () => service().overview());
  handleIpc("backups:create", async () => {
    await service().create();
    return service().overview();
  });
  handleIpc("backups:export", async () => {
    const chosen = await dialog.showSaveDialog({
      title: "Save a backup file",
      defaultPath: join(app.getPath("documents"), backupFileName(Date.now())),
      filters: FILTERS,
    });
    if (chosen.canceled || !chosen.filePath) return false;
    await service().exportTo(chosen.filePath);
    return true;
  });
  handleIpc("backups:choose", async () => {
    const chosen = await dialog.showOpenDialog({
      title: "Choose a backup file",
      properties: ["openFile"],
      filters: FILTERS,
    });
    if (chosen.canceled || !chosen.filePaths[0]) return null;
    return service().choose(chosen.filePaths[0]);
  });
  handleIpc("backups:restore", async (_event, raw: unknown) => {
    await service().request(raw);
    // After the reply, or the page would see the request fail.
    setTimeout(() => {
      app.relaunch();
      app.quit();
    }, 250);
  });
}

/** Once a day while Vestra is open, a little after startup has settled. */
export function startAutomaticBackups() {
  const tick = async () => {
    try {
      if (!(await getSettings(getDriver())).app.autoBackup) return;
      if (!(await service().autoIfDue())) return;
      for (const window of BrowserWindow.getAllWindows())
        if (!window.isDestroyed()) window.webContents.send("backups:changed");
    } catch (error) {
      console.warn("[backups] could not make today's copy", error);
    }
  };
  setTimeout(() => void tick(), 20_000).unref();
  setInterval(() => void tick(), 30 * 60_000).unref();
}
