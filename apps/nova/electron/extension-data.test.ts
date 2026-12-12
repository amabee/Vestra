import { it, expect, vi } from "vitest";
import { readExtensionData } from "./extension-data";
import type { PermissionGrant } from "@vestra/extension-host/permissions";
const grant = {
  extensionId: "test",
  granted: ["library:read"],
  allowedHosts: [],
  grantedAt: "",
  grantedForVersion: "1",
} as PermissionGrant;
it("only reads the explicitly granted resource", async () => {
  const read = {
    library: vi.fn(async () => [{ title: "Owned" }]),
    progress: vi.fn(async () => ({})),
  };
  expect(
    await readExtensionData("library", grant, read, async () => true),
  ).toEqual([{ title: "Owned" }]);
  await expect(
    readExtensionData("progress", grant, read, async () => true),
  ).rejects.toThrow("not granted");
  expect(read.progress).not.toHaveBeenCalled();
});
it("blocks secure mode, stale grants, unknown resources and oversized results", async () => {
  const read = {
    library: vi.fn(async () => "ok"),
    progress: vi.fn(async () => ({})),
  };
  await expect(
    readExtensionData("library", grant, read, async () => false),
  ).rejects.toThrow("not granted");
  expect(read.library).not.toHaveBeenCalled();
  await expect(
    readExtensionData("tokens", grant, read, async () => true),
  ).rejects.toThrow("Unknown");
  let active = true;
  read.library = vi.fn(async () => {
    active = false;
    return "private";
  });
  await expect(
    readExtensionData("library", grant, read, async () => active),
  ).rejects.toThrow("revoked");
  read.library = vi.fn(async () => "x".repeat(2 * 1048576));
  await expect(
    readExtensionData("library", grant, read, async () => true),
  ).rejects.toThrow("exceeds");
});
