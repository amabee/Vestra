import { z } from "zod";
import type { InstalledExtension } from "./install";
import { can, type PermissionGrant } from "./permissions";

export const pluginIdSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9-]*$/);
export const pluginEventTypeSchema = z.enum([
  "app:ready",
  "library:changed",
  "progress:changed",
]);
export const pluginActionSchema = z
  .object({ id: pluginIdSchema, label: z.string().min(1).max(80) })
  .strict();
export const pluginContributionSchema = z
  .object({
    panels: z
      .array(
        z
          .object({
            id: pluginIdSchema,
            title: z.string().min(1).max(80),
            actions: z.array(pluginActionSchema).max(8).default([]),
            previews: z.boolean().default(false),
            context: z.enum(["anilist-anime", "anilist-manga"]).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(8),
    events: z.array(pluginEventTypeSchema).max(3).default([]),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (new Set(value.panels.map((p) => p.id)).size !== value.panels.length)
      ctx.addIssue({
        code: "custom",
        path: ["panels"],
        message: "Panel IDs must be unique.",
      });
    for (const [index, panel] of value.panels.entries())
      if (new Set(panel.actions.map((a) => a.id)).size !== panel.actions.length)
        ctx.addIssue({
          code: "custom",
          path: ["panels", index, "actions"],
          message: "Action IDs must be unique.",
        });
  });
const linkSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Plugin links must use HTTPS without credentials.");
export const pluginPanelSchema = z
  .object({
    title: z.string().min(1).max(120),
    description: z.string().max(2000).default(""),
    layout: z.enum(["list", "news"]).default("list"),
    items: z
      .array(
        z
          .object({
            id: z.string().min(1).max(120),
            title: z.string().min(1).max(300),
            description: z.string().max(2000).default(""),
            url: linkSchema.optional(),
            publishedAt: z.string().datetime().optional(),
            badge: z.string().max(60).optional(),
          })
          .strict(),
      )
      .max(100),
    actions: z.array(pluginActionSchema).max(8).default([]),
    emptyMessage: z.string().max(300).default("No items to show yet."),
  })
  .strict();
export type PluginPanel = z.infer<typeof pluginPanelSchema>;
export const pluginPreviewSchema = z
  .object({ imageUrl: linkSchema.optional() })
  .strict();
export const pluginAnimeIdSchema = z.number().int().min(1).max(2147483647);
export const pluginSummarySchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  description: z.string().max(2000),
  panels: z
    .array(
      z.object({
        id: pluginIdSchema,
        title: z.string().min(1).max(80),
        context: z.enum(["anilist-anime", "anilist-manga"]).optional(),
      }),
    )
    .max(8),
});
export type PluginSummary = z.infer<typeof pluginSummarySchema>;
export function assertPluginMethods(
  role: string | undefined,
  methods: readonly string[],
  hasEvents = false,
  hasActions = false,
  hasPreviews = false,
) {
  if (role !== "plugin") return;
  for (const method of [
    "getPanel",
    ...(hasEvents ? ["onEvent"] : []),
    ...(hasActions ? ["runAction"] : []),
    ...(hasPreviews ? ["getPreview"] : []),
  ])
    if (!methods.includes(method))
      throw Error(`Native plugin must export ${method}().`);
}
interface Entry {
  record: InstalledExtension;
  queue: Promise<unknown>;
  pendingEvents: Set<string>;
  pendingCalls: number;
  panels: Map<string, PluginPanel>;
}
/** Only validated data crosses this boundary. No guest HTML, JS or host objects enter the UI. */
export class NativePluginRegistry {
  private entries = new Map<string, Entry>();
  constructor(
    private call: (
      id: string,
      method: string,
      args: unknown[],
    ) => Promise<unknown>,
    private isLoaded: (id: string) => boolean,
    private onWarning = (message: string) => console.warn(message),
    private loadImage?: (
      url: string,
      grant: PermissionGrant,
    ) => Promise<string>,
  ) {}
  attach(record: InstalledExtension, methods: readonly string[]) {
    this.detach(record.id);
    if (record.manifest.role !== "plugin" || record.enabled === false) return;
    const contribution = record.manifest.plugin;
    if (!contribution) throw Error("Plugin contributions are missing.");
    assertPluginMethods(
      "plugin",
      methods,
      contribution.events.length > 0,
      contribution.panels.some((p) => p.actions.length > 0),
      contribution.panels.some((p) => p.previews),
    );
    if (this.entries.size >= 100)
      throw Error("At most 100 native plugins can be enabled at once.");
    this.entries.set(record.id, {
      record,
      queue: Promise.resolve(),
      pendingEvents: new Set(),
      pendingCalls: 0,
      panels: new Map(),
    });
  }
  detach(id: string) {
    this.entries.delete(id);
  }
  list(): PluginSummary[] {
    return [...this.entries.values()]
      .filter((e) => this.isLoaded(e.record.id))
      .map(({ record: r }) => ({
        id: r.id,
        name: r.name,
        description: r.manifest.description ?? "",
        panels: r.manifest.plugin!.panels.map(({ id, title, context }) => ({
          id,
          title,
          ...(context ? { context } : {}),
        })),
      }));
  }
  private enqueue<T>(
    id: string,
    work: (entry: Entry) => Promise<T>,
  ): Promise<T> {
    const entry = this.entries.get(id);
    if (!entry || !this.isLoaded(id))
      return Promise.reject(Error("This plugin is disabled or unavailable."));
    if (entry.pendingCalls >= 24)
      return Promise.reject(Error("This plugin is busy. Try again shortly."));
    entry.pendingCalls++;
    const current = () => {
      if (this.entries.get(id) !== entry || !this.isLoaded(id))
        throw Error("This plugin changed or was disabled. Reopen its panel.");
    };
    const result = entry.queue.then(async () => {
      current();
      const value = await work(entry);
      current();
      return value;
    });
    const settled = result.finally(() => {
      entry.pendingCalls--;
    });
    entry.queue = settled.catch(() => undefined);
    return settled;
  }
  private panel(entry: Entry, id: string) {
    const panel = entry.record.manifest.plugin!.panels.find((p) => p.id === id);
    if (!panel) throw Error("This panel is not declared by the plugin.");
    return panel;
  }
  private validate(entry: Entry, id: string, raw: unknown): PluginPanel {
    if (JSON.stringify(raw)?.length > 256 * 1024)
      throw Error("Plugin panel exceeds 256 KiB.");
    const value = pluginPanelSchema.parse(raw),
      declared = this.panel(entry, id);
    if (new Set(value.items.map((i) => i.id)).size !== value.items.length)
      throw Error("Plugin item IDs must be unique.");
    if (
      new Set(value.actions.map((a) => a.id)).size !== value.actions.length ||
      value.actions.some((a) => !declared.actions.some((d) => d.id === a.id))
    )
      throw Error("Plugin returned an undeclared action.");
    if (
      value.layout === "news" &&
      !/^1\.(?:9|[1-9]\d+)\./.test(entry.record.manifest.sdkVersion)
    )
      throw Error("News panels require SDK 1.9 or newer.");
    entry.panels.set(id, value);
    return value;
  }
  getPreview(id: string, panelId: string, itemId: string) {
    return this.enqueue(id, async (entry) => {
      if (
        !this.panel(entry, panelId).previews ||
        !entry.panels.get(panelId)?.items.some((i) => i.id === itemId)
      )
        throw Error("This preview is not part of the current plugin panel.");
      const grant = entry.record.grant;
      if (!can(grant, "network"))
        throw Error("Plugin previews require network permission.");
      const preview = pluginPreviewSchema.parse(
        await this.call(id, "getPreview", [panelId, itemId]),
      );
      if (!preview.imageUrl) return null;
      const url = new URL(preview.imageUrl);
      if (
        (url.port && url.port !== "443") ||
        !grant.allowedHosts.includes(url.hostname.toLowerCase())
      )
        throw Error("Preview images must use an approved plugin host.");
      if (!this.loadImage) return null;
      // Do not start privileged work for a replaced or disabled plugin.
      if (this.entries.get(id) !== entry || !this.isLoaded(id))
        throw Error("This plugin was disabled.");
      return this.loadImage(preview.imageUrl, grant);
    });
  }
  getPanel(id: string, panelId: string, animeId?: number, mangaId?: number) {
    return this.enqueue(id, async (entry) => {
      const declared = this.panel(entry, panelId);
      const args: unknown[] = [panelId];
      if (declared.context === "anilist-anime" && animeId !== undefined) {
        args.push({ animeId: pluginAnimeIdSchema.parse(animeId) });
      } else if (
        declared.context === "anilist-manga" &&
        mangaId !== undefined
      ) {
        args.push({ mangaId: pluginAnimeIdSchema.parse(mangaId) });
      }
      return this.validate(
        entry,
        panelId,
        await this.call(id, "getPanel", args),
      );
    });
  }
  runAction(id: string, panelId: string, actionId: string) {
    return this.enqueue(id, async (entry) => {
      const panel = this.panel(entry, panelId);
      if (!panel.actions.some((a) => a.id === actionId))
        throw Error("This action is not declared by the plugin.");
      return this.validate(
        entry,
        panelId,
        await this.call(id, "runAction", [panelId, actionId]),
      );
    });
  }
  async emit(type: z.infer<typeof pluginEventTypeSchema>) {
    await Promise.all(
      [...this.entries.values()]
        .filter(
          (e) =>
            e.record.manifest.plugin!.events.includes(type) &&
            !e.pendingEvents.has(type),
        )
        .map((e) => {
          e.pendingEvents.add(type);
          return this.enqueue(e.record.id, async () => {
            await this.call(e.record.id, "onEvent", [
              { type, at: new Date().toISOString() },
            ]);
          })
            .catch((error) =>
              this.onWarning(
                `[plugin:${e.record.id}] ${error instanceof Error ? error.message : "Event failed."}`,
              ),
            )
            .finally(() => e.pendingEvents.delete(type));
        }),
    );
  }
}
