import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { healthOf } from "@vestra/provider-sdk/marketplace";
import { useNavigate } from "react-router";
import {
  ExtensionArtwork,
  extensionDescription,
} from "@/components/extensions/extension-artwork";
import {
  InstallReview,
  canInstall,
  installCandidate,
} from "@/components/extensions/install-review";
import { RemoteSourceReview } from "@/components/sources/remote-source";
import { Dialog } from "@/components/ui/dialog";
import { bridge, type InstallCandidate } from "@/lib/bridge";
import { matchesExtensionCategory } from "@/lib/extension-category";
import "./episodes.css";

const OFFERED = 4;

/**
 * Shown when someone presses Play with nothing installed to play it.
 *
 * It goes through the same review as the Extensions page, then hands back so
 * the episode they asked for can start.
 */
export function AddSourceDialog({
  kind,
  what,
  onAdded,
  onClose,
}: {
  kind: "anime" | "tv" | "movie";
  /** "episode 1", or "this film". */
  what: string;
  onAdded: () => void;
  onClose: () => void;
}) {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const browse = useQuery({
    queryKey: ["extensions", "browse", "offers"],
    queryFn: () => bridge.extensions.browse(),
    staleTime: 60000,
    retry: false,
  });
  const have = useQuery({
    queryKey: ["extensions", "installed-ids"],
    queryFn: async () => {
      const [installed, managed] = await Promise.all([
        bridge.extensions.installed(),
        bridge.sources.list(),
      ]);
      return [...installed, ...managed].map(({ id }) => id);
    },
    retry: false,
  });
  const category = kind === "anime" ? "onlinestream-provider" : kind;
  const offers = (browse.data?.entries ?? [])
    .filter(
      (entry) =>
        matchesExtensionCategory(entry, category) &&
        canInstall(entry) &&
        healthOf(entry) !== "broken" &&
        !entry.tags.includes("experimental") &&
        !have.data?.includes(entry.id),
    )
    .slice(0, OFFERED);

  const prepare = useMutation({
    mutationFn: (candidate: InstallCandidate) =>
      bridge.extensions.prepare(candidate),
  });
  const install = useMutation({
    mutationFn: async (
      approve:
        | { kind: "extension"; granted: string[]; candidate: InstallCandidate }
        | { kind: "provider"; token: string; hosts: string[] },
    ) => {
      if (approve.kind === "provider")
        await bridge.sources.applyRemote(approve.token, approve.hosts);
      else
        await bridge.extensions.install({
          candidate: approve.candidate,
          granted: approve.granted,
        });
    },
    onSuccess: () => {
      for (const key of ["extensions", "managed-sources", "source-health"])
        void cache.invalidateQueries({ queryKey: [key] });
      onAdded();
    },
  });

  const review = prepare.data;
  const back = () => {
    prepare.reset();
    install.reset();
  };
  if (review?.kind === "provider")
    return (
      <RemoteSourceReview
        plan={review.plan}
        busy={install.isPending}
        error={install.error?.message}
        onCancel={back}
        onApply={(hosts) =>
          install.mutate({ kind: "provider", token: review.plan.token, hosts })
        }
      />
    );
  if (review)
    return (
      <InstallReview
        plan={review.plan}
        busy={install.isPending}
        error={install.error}
        onCancel={back}
        onInstall={(granted) =>
          install.mutate({
            kind: "extension",
            candidate: review.plan.candidate,
            granted,
          })
        }
      />
    );
  return (
    <Dialog
      title="Add a source to watch"
      subtitle={`Vestra needs a source to play ${what}. You will see what it can access first, then it starts.`}
      busy={prepare.isPending}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={prepare.isPending}
            onClick={() => {
              onClose();
              void navigate("/extensions");
            }}
          >
            Browse all sources
          </button>
          <button
            type="button"
            className="btn"
            disabled={prepare.isPending}
            onClick={onClose}
          >
            Not now
          </button>
        </>
      }
    >
      {browse.isPending || have.isPending ? (
        <div role="status" className="ui-loading">
          <span className="sr-only">Finding sources…</span>
          <i />
          <i />
        </div>
      ) : browse.error || (!offers.length && browse.data?.errors.length) ? (
        <p role="alert" className="ui-error">
          Vestra could not load the list of sources. Check your connection.{" "}
          <button
            type="button"
            className="cine-link"
            onClick={() => void browse.refetch()}
          >
            Try again
          </button>
        </p>
      ) : offers.length ? (
        <ul className="source-offers">
          {offers.map((entry) => (
            <li key={`${entry.registryUrl}:${entry.id}`}>
              <ExtensionArtwork name={entry.name} icon={entry.icon} />
              <div className="ui-copy">
                <span className="ui-label">{entry.name}</span>
                <span className="ui-hint">
                  {extensionDescription(entry.description, entry.type)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                aria-label={`Add ${entry.name}`}
                disabled={prepare.isPending}
                onClick={() => prepare.mutate(installCandidate(entry))}
              >
                {prepare.isPending && prepare.variables.id === entry.id
                  ? "Checking…"
                  : "Add"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ui-hint">
          There is nothing to suggest right now. Browse all sources to add a
          registry or turn one back on.
        </p>
      )}
      {prepare.error && (
        <p role="alert" className="ui-error">
          {prepare.error.message}
        </p>
      )}
    </Dialog>
  );
}
