import { handleIpc } from "./ipc-security";
import { getHistory, getWatchlist } from "@vestra/storage";
import { tmdb } from "@vestra/api";
import {
  mediaDetailsSchema,
  mediaRefSchema,
  type MediaRef,
  type Season,
} from "@vestra/types";
import { z } from "zod";
import { ScreenService } from "./screen-service";
import { getDriver, getStreamSourceRegistry } from "./services";

let service: ScreenService | undefined;
export function getScreenService() {
  return (service ??= new ScreenService(getStreamSourceRegistry()));
}
export async function screenSnapshot(ref: MediaRef) {
  if (ref.kind !== "movie" && ref.kind !== "tv") return null;
  const known = getScreenService().remembered(ref);
  const source = getStreamSourceRegistry().get(ref.source);
  if (
    source?.catalogueDetails &&
    getStreamSourceRegistry().isEnabled(source.id)
  ) {
    try {
      return await source.catalogueDetails(ref.sourceId);
    } catch (error) {
      if (!known) throw error;
    }
  }
  if (known) return mediaDetailsSchema.parse(known);
  const matches = (row: { ref: MediaRef }) =>
    row.ref.source === ref.source &&
    row.ref.sourceId === ref.sourceId &&
    row.ref.kind === ref.kind;
  const saved =
    (await getWatchlist(getDriver())).find(matches)?.snapshot ??
    (await getHistory(getDriver())).find(matches)?.snapshot;
  return saved ? mediaDetailsSchema.parse(saved) : null;
}
/** One season's episodes, or null when nothing describes this title's seasons. */
export async function screenSeason(
  rawRef: unknown,
  rawSeason: unknown,
): Promise<Season | null> {
  const ref = mediaRefSchema.parse(rawRef);
  const season = z.number().int().min(0).max(1000).parse(rawSeason);
  if (ref.source === "tmdb")
    return tmdb.getSeason(ref.sourceId, season, {
      signal: AbortSignal.timeout(15000),
    });
  const registry = getStreamSourceRegistry();
  const source = registry.get(ref.source);
  return source?.catalogueSeason && registry.isEnabled(source.id)
    ? source.catalogueSeason(ref.sourceId, season)
    : null;
}
export function registerScreenIpc() {
  handleIpc("screen:season", (_e, ref, season) => screenSeason(ref, season));
  handleIpc("screen:sources", (_e, kind) => getScreenService().list(kind));
  handleIpc("screen:browse", (_e, query) => getScreenService().load(query));
}
