import { describe, it, expect, vi } from "vitest";
import { extensionManifestSchema } from "./manifest";
import {
  NativePluginRegistry,
  pluginPanelSchema,
  assertPluginMethods,
} from "./plugin";
import { createQuickJSRuntime } from "./runtime/quickjs";
import type { InstalledExtension } from "./install";
const definition = {
  id: "vestra-test",
  name: "Test plugin",
  version: "1.0.0",
  sdkVersion: "1.8.0",
  main: "index.js",
  role: "plugin",
  kinds: [],
  permissions: [],
  hosts: [],
  plugin: {
    panels: [
      {
        id: "main",
        title: "Panel",
        actions: [{ id: "increment", label: "Increment" }],
      },
    ],
    events: ["app:ready"],
  },
};
function record(): InstalledExtension {
  return {
    id: definition.id,
    name: definition.name,
    version: definition.version,
    type: "plugin",
    manifest: extensionManifestSchema.parse(definition),
    enabled: true,
  } as InstalledExtension;
}
const panel = () => ({
  title: "Panel",
  items: [{ id: "one", title: "Plain text" }],
  actions: [{ id: "increment", label: "Increment" }],
});
const methods = ["getPanel", "runAction", "onEvent"];
it("passes only the selected AniList ID to a declared context panel", async () => {
  const call = vi.fn(async () => ({ title: "Watch order", items: [] }));
  const registry = new NativePluginRegistry(call, () => true);
  registry.attach(record(), methods);
  await registry.getPanel(definition.id, "main", 16498);
  expect(call).toHaveBeenLastCalledWith(definition.id, "getPanel", ["main"]);
  const contextual = {
    ...definition,
    sdkVersion: "1.10.0",
    plugin: {
      panels: [{ id: "main", title: "Watch order", context: "anilist-anime" }],
    },
  };
  expect(
    extensionManifestSchema.safeParse({ ...contextual, sdkVersion: "1.9.0" })
      .success,
  ).toBe(false);
  registry.attach(
    { ...record(), manifest: extensionManifestSchema.parse(contextual) },
    ["getPanel"],
  );
  await registry.getPanel(definition.id, "main", 16498);
  expect(call).toHaveBeenLastCalledWith(definition.id, "getPanel", [
    "main",
    { animeId: 16498 },
  ]);
  await expect(registry.getPanel(definition.id, "main", -1)).rejects.toThrow();
});

it("passes manga context only to Manga Tools panels", async () => {
  const call = vi.fn(async () => ({ title: "Credits", items: [] }));
  const registry = new NativePluginRegistry(call, () => true);
  const contextual = {
    ...definition,
    sdkVersion: "1.12.0",
    plugin: {
      panels: [{ id: "main", title: "Credits", context: "anilist-manga" }],
    },
  };
  expect(
    extensionManifestSchema.safeParse({ ...contextual, sdkVersion: "1.11.0" })
      .success,
  ).toBe(false);
  registry.attach(
    { ...record(), manifest: extensionManifestSchema.parse(contextual) },
    ["getPanel"],
  );
  await registry.getPanel(definition.id, "main", 42);
  expect(call).toHaveBeenLastCalledWith(definition.id, "getPanel", ["main"]);
  await registry.getPanel(definition.id, "main", undefined, 30013);
  expect(call).toHaveBeenLastCalledWith(definition.id, "getPanel", [
    "main",
    { mangaId: 30013 },
  ]);
  await expect(
    registry.getPanel(definition.id, "main", undefined, -1),
  ).rejects.toThrow();
});

describe("plugin previews", () => {
  const make = () =>
    ({
      ...record(),
      manifest: extensionManifestSchema.parse({
        ...definition,
        sdkVersion: "1.9.0",
        permissions: ["network"],
        hosts: ["example.org"],
        plugin: {
          ...definition.plugin,
          panels: [{ ...definition.plugin.panels[0], previews: true }],
        },
      }),
      grant: {
        extensionId: definition.id,
        granted: ["network"],
        allowedHosts: ["example.org"],
        grantedForVersion: "1.0.0",
        grantedAt: new Date().toISOString(),
      },
    }) as InstalledExtension;
  it("requires declared preview methods and SDK 1.9", () => {
    expect(
      extensionManifestSchema.safeParse({
        ...make().manifest,
        sdkVersion: "1.8.0",
      }).success,
    ).toBe(false);
    expect(() =>
      new NativePluginRegistry(
        async () => panel(),
        () => true,
      ).attach(make(), methods),
    ).toThrow("getPreview");
  });
  it("binds images to current items and exact approved hosts, never accepting renderer URLs", async () => {
    let raw: unknown = { imageUrl: "https://example.org/image.jpg" };
    const image = vi.fn(async () => "data:image/jpeg;base64,/9j/"),
      registry = new NativePluginRegistry(
        async (_, method) =>
          method === "getPanel" ? { ...panel(), layout: "news" } : raw,
        () => true,
        undefined,
        image,
      );
    registry.attach(make(), [...methods, "getPreview"]);
    await expect(
      registry.getPreview(definition.id, "main", "one"),
    ).rejects.toThrow("current");
    await registry.getPanel(definition.id, "main");
    expect(await registry.getPreview(definition.id, "main", "one")).toContain(
      "data:image",
    );
    for (const imageUrl of [
      "https://example.org.evil.test/a",
      "https://example.org:8443/a",
      "http://example.org/a",
      "file:///secret",
      "https://user:pass@example.org/a",
    ]) {
      raw = { imageUrl };
      await expect(
        registry.getPreview(definition.id, "main", "one"),
      ).rejects.toThrow();
    }
    raw = {};
    expect(await registry.getPreview(definition.id, "main", "one")).toBeNull();
    await expect(
      registry.getPreview(definition.id, "main", "other"),
    ).rejects.toThrow("current");
    expect(image).toHaveBeenCalledTimes(1);
    const denied = make();
    denied.grant = { ...denied.grant, granted: [] };
    registry.attach(denied, [...methods, "getPreview"]);
    await registry.getPanel(definition.id, "main");
    await expect(
      registry.getPreview(definition.id, "main", "one"),
    ).rejects.toThrow("permission");
  });
  it("rejects an image that finishes after a plugin is disabled", async () => {
    let release!: (value: string) => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const registry = new NativePluginRegistry(
      async (_, method) =>
        method === "getPanel"
          ? panel()
          : { imageUrl: "https://example.org/a.jpg" },
      () => true,
      undefined,
      async () => {
        started();
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    );
    registry.attach(make(), [...methods, "getPreview"]);
    await registry.getPanel(definition.id, "main");
    const pending = registry.getPreview(definition.id, "main", "one");
    await ready;
    registry.detach(definition.id);
    release("data:image/jpeg;base64,/9j/");
    await expect(pending).rejects.toThrow("disabled");
  });
});
describe("native plugin boundary", () => {
  it("requires SDK 1.8, declared panels and a separate role", () => {
    expect(extensionManifestSchema.safeParse(definition).success).toBe(true);
    for (const patch of [
      { sdkVersion: "1.7.0" },
      { role: "metadata" },
      { kinds: ["anime"] },
      { plugin: undefined },
      { plugin: { panels: [] } },
    ])
      expect(
        extensionManifestSchema.safeParse({ ...definition, ...patch }).success,
      ).toBe(false);
  });
  it("refuses duplicate panel/action identities and undeclared event names", () => {
    for (const plugin of [
      { panels: [...definition.plugin.panels, ...definition.plugin.panels] },
      {
        panels: [
          {
            id: "main",
            title: "Panel",
            actions: [
              { id: "a", label: "A" },
              { id: "a", label: "A" },
            ],
          },
        ],
      },
      { ...definition.plugin, events: ["filesystem:changed"] },
    ])
      expect(
        extensionManifestSchema.safeParse({ ...definition, plugin }).success,
      ).toBe(false);
  });
  it("requires implemented methods before a plugin becomes available", () => {
    expect(() => assertPluginMethods("plugin", [])).toThrow("getPanel");
    expect(() => assertPluginMethods("plugin", ["getPanel"], true)).toThrow(
      "onEvent",
    );
    expect(() =>
      assertPluginMethods("plugin", ["getPanel"], false, true),
    ).toThrow("runAction");
  });
  it("only advertises enabled, loaded plugins and validates all declared panels/actions", async () => {
    const call = vi.fn(async () => panel()),
      registry = new NativePluginRegistry(call, () => true);
    registry.attach(record(), methods);
    expect(registry.list()).toHaveLength(1);
    await registry.getPanel(definition.id, "main");
    expect(call).toHaveBeenCalledWith(definition.id, "getPanel", ["main"]);
    await expect(registry.getPanel(definition.id, "other")).rejects.toThrow(
      "not declared",
    );
    await expect(
      registry.runAction(definition.id, "main", "other"),
    ).rejects.toThrow("not declared");
    expect(call).toHaveBeenCalledTimes(1);
    registry.detach(definition.id);
    expect(registry.list()).toEqual([]);
    await expect(registry.getPanel(definition.id, "main")).rejects.toThrow(
      "disabled",
    );
    registry.attach({ ...record(), enabled: false }, methods);
    expect(registry.list()).toEqual([]);
  });
  it("rejects HTML, executable links, credentials, oversized payloads and undeclared actions", async () => {
    for (const raw of [
      { title: "P", html: "<script/>" },
      {
        title: "P",
        items: [{ id: "1", title: "T", url: "javascript:alert(1)" }],
      },
      {
        title: "P",
        items: [{ id: "1", title: "T", url: "https://user:pass@example.com" }],
      },
      {
        title: "P",
        items: Array.from({ length: 101 }, (_, i) => ({
          id: String(i),
          title: "T",
        })),
      },
    ])
      expect(pluginPanelSchema.safeParse(raw).success).toBe(false);
    const r = new NativePluginRegistry(
      async () => ({
        ...panel(),
        actions: [{ id: "undeclared", label: "No" }],
      }),
      () => true,
    );
    r.attach(record(), methods);
    await expect(r.getPanel(definition.id, "main")).rejects.toThrow(
      "undeclared",
    );
  });
  it("refuses stale results after disable or replacement", async () => {
    let finish!: (value: unknown) => void;
    const r = new NativePluginRegistry(
      () => new Promise((resolve) => (finish = resolve)),
      () => true,
    );
    r.attach(record(), methods);
    const pending = r.getPanel(definition.id, "main");
    await Promise.resolve();
    r.attach(record(), methods);
    finish(panel());
    await expect(pending).rejects.toThrow("changed");
  });
  it("serializes calls and coalesces event bursts without disclosing personal data", async () => {
    let done!: () => void;
    const args: unknown[][] = [];
    const call = vi.fn(
      async (_id: string, method: string, input: unknown[]) => {
        args.push(input);
        if (method === "onEvent")
          await new Promise<void>((resolve) => (done = resolve));
        return panel();
      },
    );
    const r = new NativePluginRegistry(call, () => true);
    r.attach(record(), methods);
    const event = r.emit("app:ready");
    await Promise.resolve();
    const duplicate = r.emit("app:ready");
    const request = r.getPanel(definition.id, "main");
    await Promise.resolve();
    expect(call).toHaveBeenCalledTimes(1);
    expect(Object.keys(args[0][0] as object).sort()).toEqual(["at", "type"]);
    done();
    await Promise.all([event, duplicate, request]);
    expect(call).toHaveBeenCalledTimes(2);
  });
  it("contains a failed hook and remains usable afterwards", async () => {
    const warn = vi.fn();
    const r = new NativePluginRegistry(
      async (_id, method) => {
        if (method === "onEvent") throw Error("Hook failure");
        return panel();
      },
      () => true,
      warn,
    );
    r.attach(record(), methods);
    await r.emit("app:ready");
    expect(warn).toHaveBeenCalled();
    expect((await r.getPanel(definition.id, "main")).title).toBe("Panel");
  });
  it("runs panels and action state inside real QuickJS without browser or Node access", async () => {
    const runtime = createQuickJSRuntime();
    const guest = await runtime.load({
      extensionId: definition.id,
      source: `export function activate({host}){let count=0;return {getPanel(){if(typeof process!=="undefined"||typeof document!=="undefined"||typeof require!=="undefined")throw Error("Ambient privilege");return {title:"Panel",items:[{id:"count",title:String(count)}],actions:[{id:"increment",label:"Increment"}]};},runAction(){count++;return {title:"Panel",items:[{id:"count",title:String(count)}],actions:[{id:"increment",label:"Increment"}]};},onEvent(){count++;}};}`,
      bridge: { extensionId: definition.id, log() {} },
    });
    try {
      const r = new NativePluginRegistry(
        (_, method, args) =>
          guest.call(method, args, AbortSignal.timeout(10000)),
        () => true,
      );
      r.attach(record(), await guest.listMethods(AbortSignal.timeout(10000)));
      await r.emit("app:ready");
      expect((await r.getPanel(definition.id, "main")).items[0].title).toBe(
        "1",
      );
      expect(
        (await r.runAction(definition.id, "main", "increment")).items[0].title,
      ).toBe("2");
    } finally {
      guest.dispose();
    }
  });
});
