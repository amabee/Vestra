import { useState } from "react";
import type { RemoteSourcePlan } from "../../../../shared/sources";
import { ExtensionArtwork } from "@/components/extensions/extension-artwork";
import { ExtensionFact } from "@/components/extensions/extension-row";
import { Dialog } from "@/components/ui/dialog";

/** The consent step for a provider script: which websites it may reach. */
export function RemoteSourceReview({
  plan,
  busy,
  error,
  onApply,
  onCancel,
}: {
  plan: RemoteSourcePlan;
  busy: boolean;
  error?: string;
  onApply: (hosts: string[]) => void;
  onCancel: () => void;
}) {
  const [hosts, setHosts] = useState(plan.hosts.join("\n"));
  return (
    <Dialog
      title={`${plan.updating ? "Update" : "Install"} ${plan.name}`}
      art={<ExtensionArtwork name={plan.name} />}
      subtitle={
        <>
          {plan.type === "manga-provider" ? "Manga" : "Anime"} source,{" "}
          {plan.currentVersion
            ? `version ${plan.currentVersion} to ${plan.version}`
            : `version ${plan.version}`}
        </>
      }
      busy={busy}
      onClose={onCancel}
      onSubmit={() =>
        onApply([...new Set(hosts.split(/[\s,]+/).filter(Boolean))])
      }
      footer={
        <>
          {error && (
            <p role="alert" className="ui-error">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || !plan.changed}>
            {busy
              ? "Applying…"
              : plan.updating
                ? "Apply update"
                : "Install extension"}
          </button>
        </>
      }
    >
      {!plan.changed && (
        <p role="status" className="ui-hint">
          You already have this version.
        </p>
      )}
      <div className="ui-form">
        <label>
          Allowed websites
          <textarea
            className="textarea"
            rows={3}
            value={hosts}
            onChange={(event) => setHosts(event.target.value)}
          />
          <span className="ui-hint">
            One per line. It can only reach the websites listed here.
          </span>
        </label>
      </div>
      {!!plan.addedHosts.length && (
        <p className="ui-hint">
          {plan.inferredHosts
            ? "Suggested websites, found in the script: "
            : "New websites requested: "}
          {plan.addedHosts.join(", ")}
        </p>
      )}
      <details className="ui-more">
        <summary>Where this comes from</summary>
        <dl className="extension-facts">
          <ExtensionFact label="Manifest">{plan.manifestUrl}</ExtensionFact>
          <ExtensionFact label="Script">
            {plan.inlinePayload ? "Included in the manifest" : plan.payloadUrl}
          </ExtensionFact>
          <ExtensionFact label="SHA256">{plan.sha256}</ExtensionFact>
          <ExtensionFact label="Checksum">
            {plan.checksumVerified
              ? "Matches the one in the manifest"
              : "The manifest has none, so this exact download is what gets installed"}
          </ExtensionFact>
        </dl>
      </details>
    </Dialog>
  );
}
