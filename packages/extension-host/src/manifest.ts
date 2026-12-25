import { z } from "zod";

import { mediaKindSchema } from "@vestra/types";
import { pluginContributionSchema } from "./plugin";
import { discoveryManifestSchema } from "./discovery";

/**
 * The manifest a community extension ships, and the rules it must satisfy
 * before anything is downloaded.
 *
 * `ExtensionManifest` in the provider SDK describes the shape. This adds the
 * part that matters at load time: validation, and the constraints that make a
 * manifest usable as a security document rather than a description.
 */

/** Hostnames only — no scheme, no port, no path, no wildcards. */
const hostSchema = z
  .string()
  .min(1)
  .max(253)
  .toLowerCase()
  .regex(
    /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/,
    "Must be a bare hostname, e.g. api.example.com",
  );

export const extensionPermissionSchema = z.enum([
  "network",
  "network:session",
  "network:cookies",
  "library:read",
  "progress:read",
]);

/**
 * What an extension is *for*, as opposed to what media it covers.
 *
 * Orthogonal to `kinds`, which answers "what media type" — a scraper and a
 * catalogue can both declare `kinds: ["anime"]` while being entirely different
 * things. Without this the two are indistinguishable at load time and a stream
 * source would be registered as a search provider, appearing in the catalogue
 * as a source that returns titles nobody can open.
 *
 * Defaults to `metadata` so every extension installed before this existed
 * keeps working unchanged.
 */
export const extensionRoleSchema = z.enum([
  "metadata",
  "stream-source",
  "manga-source",
  "torrent-source",
  "plugin",
]);

export type ExtensionRole = z.infer<typeof extensionRoleSchema>;

export const extensionManifestSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(100)
      // Used in storage keys and cache paths; keep it inert.
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        "May contain only letters, digits, dot, dash, underscore",
      ),
    name: z.string().min(1).max(120),
    version: z.string().min(1).max(40),
    main: z.string().min(1).max(200),
    sdkVersion: z.string().min(1).max(40),
    permissions: z.array(extensionPermissionSchema).max(8).default([]),
    /**
     * Hosts the extension intends to contact.
     *
     * Declared up front so the grant prompt can name them and the broker can
     * pin them. An extension without this list gets no network, even with the
     * `network` permission — "anywhere" is not a thing to consent to.
     */
    hosts: z.array(hostSchema).max(20).default([]),
    /**
     * Content kinds the extension returns from `search`.
     *
     * Drives routing and the category pages, so an extension that declares
     * none is loaded but never registered as a search provider — better than
     * filing its results under a kind it never claimed. Optional because an
     * extension need not be a provider at all.
     */
    kinds: z.array(mediaKindSchema).max(6).default([]),
    /**
     * What the extension is for. See `extensionRoleSchema`.
     *
     * Absent means `metadata`: extensions predate this field, and silently
     * re-roling an installed extension would change what the user consented to.
     */
    role: extensionRoleSchema.default("metadata"),
    /** SDK 1.5: host supplies public metadata; credentials never enter the guest. */
    catalogueSource: z.literal("tmdb").optional(),
    discovery: discoveryManifestSchema.optional(),
    plugin: pluginContributionSchema.optional(),
    author: z.string().max(120).optional(),
    homepage: z.string().url().optional(),
    description: z.string().max(2000).optional(),
    /** Optional HTTPS logo, displayed without changing its aspect ratio. */
    icon: z
      .string()
      .max(4096)
      .url()
      .refine((value) => {
        try {
          const url = new URL(value);
          return url.protocol === "https:" && !url.username && !url.password;
        } catch {
          return false;
        }
      }, "Artwork must use HTTPS without credentials")
      .optional(),
  })
  .superRefine((manifest, ctx) => {
    if (
      manifest.role === "torrent-source" &&
      (!/^1\.(?:1[1-9]|[2-9]\d|[1-9]\d{2,})\./.test(manifest.sdkVersion) ||
        manifest.kinds.length ||
        manifest.permissions.some((permission) => permission !== "network"))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["role"],
        message:
          "Torrent sources require SDK 1.11+, no catalogue kinds, and at most network permission.",
      });
    }
    if (manifest.role === "plugin") {
      if (
        manifest.plugin?.panels.some(
          (p) =>
            p.context &&
            (!/^1\.(?:1[0-9]|[2-9][0-9]|[1-9][0-9]{2,})\./.test(
              manifest.sdkVersion,
            ) ||
              p.actions.length ||
              p.previews),
        )
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["plugin"],
          message:
            "AniList context requires SDK 1.10 or newer and a panel without actions or previews.",
        });
      }
      if (
        manifest.plugin?.panels.some((p) => p.context === "anilist-manga") &&
        !/^1\.(?:1[2-9]|[2-9]\d|[1-9]\d{2,})\./.test(manifest.sdkVersion)
      )
        ctx.addIssue({
          code: "custom",
          path: ["sdkVersion"],
          message: "Manga context requires SDK 1.12 or newer.",
        });
      if (
        manifest.plugin?.panels.some((p) => p.previews) &&
        !/^1\.(?:9|[1-9]\d+)\./.test(manifest.sdkVersion)
      )
        ctx.addIssue({
          code: "custom",
          path: ["sdkVersion"],
          message: "Plugin previews require SDK 1.9 or newer.",
        });
      if (!/^1\.(?:[89]|[1-9]\d+)\./.test(manifest.sdkVersion))
        ctx.addIssue({
          code: "custom",
          path: ["sdkVersion"],
          message: "Native plugins require SDK 1.8 or newer.",
        });
      if (
        !manifest.plugin ||
        manifest.kinds.length ||
        manifest.discovery ||
        manifest.catalogueSource
      )
        ctx.addIssue({
          code: "custom",
          path: ["plugin"],
          message:
            "Plugins must declare panels and cannot act as media sources.",
        });
    } else if (manifest.plugin)
      ctx.addIssue({
        code: "custom",
        path: ["plugin"],
        message: "Only plugins may contribute panels, actions and events.",
      });
    if (
      manifest.catalogueSource &&
      (!/^1\.(?:[5-9]|[1-9]\d+)\./.test(manifest.sdkVersion) ||
        !manifest.permissions.includes("network") ||
        !manifest.hosts.includes("api.themoviedb.org"))
    )
      ctx.addIssue({
        code: "custom",
        path: ["catalogueSource"],
        message:
          "TMDb catalogue integration requires SDK 1.5+, network permission and the api.themoviedb.org host.",
      });

    if (
      manifest.catalogueSource &&
      (manifest.role !== "stream-source" ||
        manifest.kinds.length === 0 ||
        manifest.kinds.some((kind) => kind !== "movie" && kind !== "tv"))
    )
      ctx.addIssue({
        code: "custom",
        path: ["catalogueSource"],
        message:
          "TMDb catalogue integration requires a Movies/TV stream source.",
      });
    if (
      (manifest.permissions.includes("network:session") ||
        manifest.permissions.includes("network:cookies")) &&
      !manifest.permissions.includes("network")
    )
      ctx.addIssue({
        code: "custom",
        path: ["permissions"],
        message: "Source sessions and cookies also require network permission.",
      });
    if (
      manifest.discovery &&
      (manifest.role !== "stream-source" ||
        !manifest.kinds.some((kind) =>
          ["anime", "movie", "tv", "kdrama"].includes(kind),
        ))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["discovery"],
        message:
          "Discovery feeds require a stream-source role supporting anime, movies or series.",
      });
    }
    if (manifest.role === "manga-source" && manifest.kinds.length !== 0) {
      ctx.addIssue({
        code: "custom",
        path: ["kinds"],
        message:
          "A manga source uses its role to declare manga content; omit catalogue kinds.",
      });
    }
    if (
      manifest.permissions.includes("network") &&
      manifest.hosts.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["hosts"],
        message:
          "Requests the network permission but declares no hosts to reach.",
      });
    }

    if (
      !manifest.permissions.includes("network") &&
      manifest.hosts.length > 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["hosts"],
        message: "Declares hosts but does not request the network permission.",
      });
    }

    // `main` is joined onto the extension root. Anything that can climb out of
    // it is a path traversal waiting to happen.
    if (manifest.main.includes("..") || /^[/\\]/.test(manifest.main)) {
      ctx.addIssue({
        code: "custom",
        path: ["main"],
        message: "Must be a relative path inside the extension.",
      });
    }
  });

export type ValidatedManifest = z.infer<typeof extensionManifestSchema>;

export interface ManifestResult {
  manifest: ValidatedManifest | null;
  errors: string[];
}

export function parseManifest(input: unknown): ManifestResult {
  const parsed = extensionManifestSchema.safeParse(input);

  if (parsed.success) return { manifest: parsed.data, errors: [] };

  return {
    manifest: null,
    errors: parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "manifest"}: ${issue.message}`,
    ),
  };
}
