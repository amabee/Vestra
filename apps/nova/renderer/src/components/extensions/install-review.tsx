import { useState } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import { PERMISSION_DESCRIPTORS } from "@vestra/extension-host/permissions";
import {
  extensionSupport,
  extensionTypeSchema,
} from "@vestra/provider-sdk/marketplace";
import { Dialog } from "@/components/ui/dialog";
import type { BrowseEntry, InstallCandidate, InstallPlan } from "@/lib/bridge";
import { ExtensionArtwork } from "./extension-artwork";
import { ExtensionFact } from "./extension-row";
import "@/routes/extensions.css";

/** Matches the marker the main process puts on a folder install. */
export const LOCAL_UNPACKED = "local:unpacked";

export const canInstall = (entry: BrowseEntry) =>
  extensionSupport(entry).supported &&
  entry.manifestURI.length > 0 &&
  !entry.tags.includes("installation-blocked");

export const installCandidate = (entry: BrowseEntry): InstallCandidate => ({
  id: entry.id,
  name: entry.name,
  version: entry.version,
  type: extensionTypeSchema.parse(entry.type),
  manifestURI: entry.manifestURI,
  payloadURI: entry.payloadURI,
  registryUrl: entry.registryUrl,
});

/**
 * The consent step.
 *
 * New installations start unchecked. Updates retain previously granted
 * permissions; newly requested permissions still need explicit consent.
 */
export function InstallReview({
  plan,
  heading = "Install",
  currentVersion,
  initialGranted = [],
  busy,
  error,
  onCancel,
  onInstall,
}: {
  plan: InstallPlan;
  heading?: "Install" | "Update";
  currentVersion?: string;
  initialGranted?: string[];
  busy: boolean;
  error: Error | null;
  onCancel: () => void;
  onInstall: (granted: string[]) => void;
}) {
  const [granted, setGranted] = useState<string[]>(initialGranted);
  const toggle = (permission: string) =>
    setGranted((current) =>
      current.includes(permission)
        ? current.filter((entry) => entry !== permission)
        : [...current, permission],
    );
  const { manifest } = plan;
  return (
    <Dialog
      title={`${heading} ${manifest.name}`}
      art={<ExtensionArtwork name={manifest.name} icon={manifest.icon} />}
      subtitle={
        currentVersion
          ? `Version ${currentVersion} to ${manifest.version}`
          : `Version ${manifest.version}${manifest.author ? `, by ${manifest.author}` : ""}`
      }
      busy={busy}
      onClose={onCancel}
      footer={
        <>
          {error && (
            <p role="alert" className="ui-error">
              {error.message}
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => onInstall(granted)}
          >
            {busy
              ? heading === "Update"
                ? "Updating…"
                : "Installing…"
              : granted.length === 0 && plan.requested.length > 0
                ? `${heading} with no permissions`
                : heading}
          </button>
        </>
      }
    >
      <section>
        <h3>
          {plan.requested.length ? "Choose what it may do" : "Permissions"}
        </h3>
        {plan.requested.length === 0 ? (
          <p className="ui-hint">
            It asks for nothing. It cannot reach the internet or read your
            library.
          </p>
        ) : (
          <div className="extension-permissions">
            {plan.requested.map((permission) => {
              const descriptor = PERMISSION_DESCRIPTORS[permission];
              return (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={granted.includes(permission)}
                    onChange={() => toggle(permission)}
                  />
                  <span className="ui-copy">
                    <span className="ui-label">{descriptor.title}</span>
                    <span className="ui-hint">{descriptor.risk}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {manifest.catalogueSource === "tmdb" && (
          <p className="ui-hint">
            It uses Vestra's TMDb connection for search and episode details.
            Your TMDb key stays in Vestra.
          </p>
        )}
      </section>
      {plan.hosts.length > 0 && (
        <section>
          <h3>Websites it can reach</h3>
          <p className="ui-hint" data-selectable>
            {plan.hosts.join(", ")}
          </p>
        </section>
      )}
      {plan.warnings.length > 0 && (
        <section>
          <h3>Worth knowing</h3>
          <ul className="extension-warnings">
            {plan.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="extension-pin" data-pinned={plan.pinned || undefined}>
        {plan.pinned ? (
          <ShieldCheck size={18} aria-hidden="true" />
        ) : (
          <TriangleAlert size={18} aria-hidden="true" />
        )}
        {plan.pinned
          ? "Its code is locked to one version, so it cannot change on you."
          : "Its author can change the code behind this link at any time."}
      </p>
      <details className="ui-more">
        <summary>Where this comes from</summary>
        <dl className="extension-facts">
          <ExtensionFact label="ID">{manifest.id}</ExtensionFact>
          <ExtensionFact label="Registry">
            {plan.candidate.registryUrl === LOCAL_UNPACKED
              ? "A folder on this computer"
              : plan.candidate.registryUrl}
          </ExtensionFact>
          <ExtensionFact label="Manifest">
            {plan.candidate.manifestURI}
          </ExtensionFact>
        </dl>
      </details>
    </Dialog>
  );
}
