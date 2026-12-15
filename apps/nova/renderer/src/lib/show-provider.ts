import { mediaKey, type MediaRef } from "@vestra/types";

const keyFor = (ref: MediaRef) => "vestra:show-provider:" + mediaKey(ref);

export function rememberedShowProvider(ref: MediaRef): string | undefined {
  try {
    return localStorage.getItem(keyFor(ref)) || undefined;
  } catch {
    return undefined;
  }
}

export function rememberShowProvider(ref: MediaRef, provider: string): void {
  try {
    if (provider) localStorage.setItem(keyFor(ref), provider);
    else localStorage.removeItem(keyFor(ref));
  } catch {
    // The current selection still works without persistent storage.
  }
}
