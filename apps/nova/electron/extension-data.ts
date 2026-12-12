import type { PermissionGrant } from "@vestra/extension-host/permissions";
/** Re-check the active grant after the async read, so disabling/replacing cannot release stale data. */
export async function readExtensionData(
  resource: unknown,
  grant: PermissionGrant,
  read: { library: () => Promise<unknown>; progress: () => Promise<unknown> },
  active: () => Promise<boolean>,
) {
  if (resource !== "library" && resource !== "progress")
    throw Error("Unknown extension data resource.");
  if (
    !grant.granted.includes(
      resource === "library" ? "library:read" : "progress:read",
    ) ||
    !(await active())
  )
    throw Error("This extension was not granted access to this data.");
  const value = await read[resource]();
  if (!(await active()))
    throw Error("This extension's data access was revoked.");
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > 2 * 1048576)
    throw Error("Extension data exceeds 2 MiB.");
  return value;
}
