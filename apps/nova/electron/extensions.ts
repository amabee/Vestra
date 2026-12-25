import { prepareBundled } from "./bundled-extensions";
import { completeUnpacked } from "./extension-unpacked";
import { serializeExtensionChange } from "./extension-updates";
import { getSettings, getLocalFiles, getAllProgress } from "@vestra/storage";
import { readExtensionData } from "./extension-data";
import { getDriver } from "./services";
import {
  assertMangaSourceMethods,
  assertPluginMethods,
  assertDiscoveryMethods,
} from "@vestra/extension-host";
import { join } from "node:path";

import {
  createBrokeredFetch,
  type GuardedTransport,
} from "@vestra/extension-host/net";
import type { PermissionGrant } from "@vestra/extension-host/permissions";
import {
  listInstalled,
  readSource,
  saveInstalled,
} from "@vestra/extension-host/store";
import type { InstalledExtension } from "@vestra/extension-host/install";
import { NodeDriver } from "@vestra/storage";
import { utilityProcess, type UtilityProcess } from "electron";

import { safeFetch } from "./safe-fetch";

/**
 * Extension manager.
 *
 * Owns the worker that runs extension isolates, and keeps every decision the
 * worker is not trusted to make on this side of the boundary:
 *
 *   - the permission grant, and therefore which capabilities exist at all
 *   - the per-extension host allowlist and rate limits
 *   - the actual network call
 *
 * The worker asks; this answers. A compromised worker gains no reach it was
 * not already granted, because the grant is never evaluated there.
 */

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

interface Loaded {
  grant: PermissionGrant;
  fetcher: ReturnType<typeof createBrokeredFetch>;
}

let worker: UtilityProcess | null = null;
let sequence = 0;

const pending = new Map<string, Pending>();
const loaded = new Map<string, Loaded>();

/**
 * The real network call, made from the privileged process.
 *
 * Everything goes through `safeFetch`, which refuses anything that is not
 * https and anything resolving to a loopback, private, link-local or
 * carrier-grade-NAT address. Extension code has already passed the per-host
 * allowlist in `createBrokeredFetch` by the time it reaches here; this is the
 * backstop for what that allowlist cannot know, and the same guard covers
 * registry and manifest fetches during an install.
 */
export const transport: GuardedTransport = {
  async request({ url, method, headers, body, timeoutMs, maxBytes }) {
    return safeFetch({ url, method, headers, body, timeoutMs, maxBytes });
  },
};

function ensureWorker(): UtilityProcess {
  if (worker) return worker;

  const child = utilityProcess.fork(
    join(__dirname, "extension-worker.js"),
    [],
    {
      // No Electron APIs, no window, no privileged surface.
      serviceName: "vestra-extensions",
      stdio: "pipe",
    },
  );

  child.on("message", (message: unknown) => {
    void handleWorkerMessage(message);
  });

  child.on("exit", () => {
    worker = null;
    for (const [, entry] of pending) {
      entry.reject(new Error("The extension worker stopped."));
    }
    pending.clear();
    loaded.clear();
  });

  worker = child;
  return child;
}

async function handleWorkerMessage(message: unknown): Promise<void> {
  if (typeof message !== "object" || message === null || !("kind" in message))
    return;

  const payload = message as { kind: string; [key: string]: unknown };

  if (payload.kind === "result") {
    const entry = pending.get(String(payload.id));
    if (!entry) return;
    pending.delete(String(payload.id));

    if (payload.ok === true) entry.resolve(payload.value);
    else
      entry.reject(
        new Error(String(payload.error ?? "Extension call failed.")),
      );
    return;
  }

  if (payload.kind === "log") {
    console.info(
      `[extension:${String(payload.extensionId)}]`,
      String(payload.message),
    );
    return;
  }

  if (payload.kind === "read") {
    const id = String(payload.id),
      extensionId = String(payload.extensionId),
      entry = loaded.get(extensionId);
    try {
      if (!entry) throw Error("This extension is not loaded.");
      const active = async () =>
        loaded.get(extensionId) === entry &&
        !(await getSettings(getDriver())).extensions.secureMode;
      const value = await readExtensionData(
        payload.resource,
        entry.grant,
        {
          library: () => getLocalFiles(getDriver()),
          progress: () => getAllProgress(getDriver()),
        },
        active,
      );
      worker?.postMessage({ kind: "read-result", id, ok: true, value });
    } catch (error) {
      worker?.postMessage({
        kind: "read-result",
        id,
        ok: false,
        error: error instanceof Error ? error.message : "Data access failed.",
      });
    }
    return;
  }

  if (payload.kind === "fetch") {
    const id = String(payload.id);
    const extensionId = String(payload.extensionId);
    const entry = loaded.get(extensionId);

    try {
      if (
        entry &&
        (await getSettings(getDriver())).extensions.secureMode &&
        entry.grant.granted.some((p) => p !== "network")
      ) {
        throw new Error(
          "Secure Mode blocks extensions granted source sessions or personal library/progress access. Review this extension's permissions or turn Secure Mode off.",
        );
      }
      if (!entry?.fetcher) {
        throw new Error("This extension was not granted network access.");
      }

      const request = payload.request as {
        url: string;
        method?: "GET" | "POST";
      };
      const value = await entry.fetcher({ ...request, url: request.url });
      worker?.postMessage({ kind: "fetch-result", id, ok: true, value });
    } catch (error) {
      worker?.postMessage({
        kind: "fetch-result",
        id,
        ok: false,
        error: error instanceof Error ? error.message : "Request failed.",
      });
    }
  }
}

function send(message: Record<string, unknown>): Promise<unknown> {
  const child = ensureWorker();
  const id = `req-${(sequence += 1)}`;

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.postMessage({ ...message, id });
  });
}

export async function loadExtension(input: {
  extensionId: string;
  source: string;
  grant: PermissionGrant;
  role?: string;
  discovery?: boolean;
  pluginEvents?: boolean;
  pluginActions?: boolean;
  pluginPreviews?: boolean;
}): Promise<string[]> {
  // The fetcher is built here, from the grant, and stays here. The worker only
  // ever receives the outcome of a request it asked for.
  loaded.set(input.extensionId, {
    grant: input.grant,
    fetcher: createBrokeredFetch(input.grant, transport),
  });

  try {
    const result = await send({
      kind: "load",
      extensionId: input.extensionId,
      source: input.source,
      grant: input.grant,
    });

    const methods = (result as { methods?: unknown })?.methods;
    const names = Array.isArray(methods)
      ? methods.filter((m) => typeof m === "string")
      : [];
    assertPluginMethods(
      input.role,
      names,
      input.pluginEvents,
      input.pluginActions,
      input.pluginPreviews,
    );
    assertMangaSourceMethods(input.role, names);
    if (input.role === "torrent-source" && !names.includes("searchTorrents"))
      throw Error("A torrent source must export searchTorrents().");
    assertDiscoveryMethods(!!input.discovery, names);
    return names;
  } catch (error) {
    await unloadExtension(input.extensionId).catch(() => undefined);
    throw error;
  }
}

export async function callExtension(
  extensionId: string,
  method: string,
  args: unknown[],
): Promise<unknown> {
  const entry = loaded.get(extensionId);
  if (
    (await getSettings(getDriver())).extensions.secureMode &&
    entry?.grant.granted.some((p) => p !== "network")
  )
    throw new Error(
      "Secure Mode blocks this extension's elevated permissions.",
    );
  return send({ kind: "call", extensionId, method, args });
}

export async function unloadExtension(extensionId: string): Promise<void> {
  loaded.delete(extensionId);
  if (worker) await send({ kind: "unload", extensionId });
}

export function listLoadedExtensions(): string[] {
  return [...loaded.keys()];
}

export interface StartupReport {
  loaded: string[];
  skipped: { id: string; reason: string }[];
  /** Exported methods per extension, for whoever decides what to do with them. */
  methods: Record<string, string[]>;
  /** The records that loaded, so callers need not re-read the store. */
  records: InstalledExtension[];
}

/**
 * Load every installed extension at startup.
 *
 * `readSource` re-verifies the stored fingerprint, so a payload that was
 * altered on disk since install yields null and the extension is skipped
 * rather than run. One bad extension never stops the others — this returns a
 * report instead of throwing.
 */
export function loadInstalledExtensions(dataDir: string, bundledRoot?: string) {
  return serializeExtensionChange(() =>
    startInstalledExtensions(dataDir, bundledRoot),
  );
}

async function startInstalledExtensions(
  dataDir: string,
  bundledRoot?: string,
): Promise<StartupReport> {
  const driver = new NodeDriver(dataDir);
  const report: StartupReport = {
    loaded: [],
    skipped: [],
    methods: {},
    records: [],
  };
  const records = await listInstalled(driver).catch(() => []);
  for (const original of records) {
    if (original.enabled === false) continue;
    try {
      const source = await readSource(driver, original);
      if (source === null)
        throw Error(
          "Stored code does not match the fingerprint recorded at install.",
        );
      let record = original;
      let methods: string[] | undefined;
      // Upgrade recognized bundled plugin payloads using their existing grants.
      const nextVersion = bundledPluginUpgrade(original);
      if (bundledRoot && nextVersion) {
        try {
          const plan = await prepareBundled(bundledRoot, original.id);
          if (
            plan.manifest.version === nextVersion &&
            plan.manifest.role === "plugin" &&
            plan.requested.every((permission) =>
              original.grant.granted.includes(permission),
            ) &&
            plan.hosts.every((host) =>
              original.grant.allowedHosts.includes(host),
            )
          ) {
            const built = await completeUnpacked(plan, plan.requested);
            const next = {
              ...built.record,
              enabled: original.enabled,
              installedAt: original.installedAt,
            };
            const newMethods = await loadStoredExtension(next, built.source);
            await saveInstalled(driver, next, built.source);
            record = next;
            methods = newMethods;
          }
        } catch (error) {
          console.warn(
            "[nova] could not upgrade bundled plugin",
            original.id,
            error,
          );
        }
      }
      methods ??= await loadStoredExtension(record, source);
      report.loaded.push(record.id);
      report.methods[record.id] = methods;
      report.records.push(record);
    } catch (error) {
      report.skipped.push({
        id: original.id,
        reason: error instanceof Error ? error.message : "Failed to load.",
      });
    }
  }
  return report;
}

function bundledPluginUpgrade(record: InstalledExtension) {
  if (record.manifest.role !== "plugin") return undefined;
  if (
    record.id === "vestra-anime-news" &&
    ((record.version === "1.0.0" &&
      record.integrity ===
        "66ede13eef5b0195218b544f34e6efc752fba993726ef5e5b95a796501650376") ||
      (record.version === "1.1.0" &&
        record.integrity ===
          "123af0f9b0ae87b3b396a0a6931189499e762001ee0db34af3bd3d9c2e6dfcd9"))
  )
    return "1.1.1";
  if (
    record.id === "vestra-anime-reviews" &&
    record.version === "1.0.0" &&
    record.integrity ===
      "c267bd27481d0610175680c418b37187f95efd563ff06163c3f93467db24cb89"
  )
    return "1.1.0";
}

function loadStoredExtension(record: InstalledExtension, source: string) {
  return loadExtension({
    extensionId: record.id,
    source,
    grant: record.grant,
    role: record.manifest.role,
    discovery: !!record.manifest.discovery,
    pluginEvents: !!record.manifest.plugin?.events.length,
    pluginPreviews: record.manifest.plugin?.panels.some((p) => p.previews),
    pluginActions: record.manifest.plugin?.panels.some(
      (p) => p.actions.length > 0,
    ),
  });
}

/** Called on quit. Killing the worker disposes every isolate with it. */
export function stopExtensionWorker(): void {
  worker?.kill();
  worker = null;
  pending.clear();
  loaded.clear();
}
