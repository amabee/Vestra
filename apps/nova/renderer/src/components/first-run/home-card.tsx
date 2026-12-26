import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import mascot from "../../resources/icon/mascot.png";
import { bridge } from "@/lib/bridge";
import { keys, useSettings } from "@/lib/queries";
import { useInstalledIds, useSaveSetup } from "./use-setup";
import "@/styles/controls.css";
import "./home-card.css";

/** What is left to set up, on Home, until it is put away. */
export function SetupCard() {
  const cache = useQueryClient();
  const { data: settings } = useSettings();
  const save = useSaveSetup();
  const setup = settings?.app.setup;
  const shown = setup === "ready" || setup === "skipped";
  const installed = useInstalledIds(shown);
  const account = useQuery({
    queryKey: ["anilist-account"],
    queryFn: bridge.anilistAccount.status,
    enabled: shown,
    retry: false,
  });
  const pick = useMutation({
    mutationFn: async () => {
      if (!(await bridge.library.pickFolder())) return;
      await cache.invalidateQueries({ queryKey: keys.settings });
      await bridge.library.scan();
      await cache.invalidateQueries({ queryKey: keys.library });
    },
  });
  if (!shown || !installed.data) return null;

  const hasFolder = settings!.library.folders.length > 0;
  const needsSource = !installed.data.length && !hasFolder;
  const wantsAccount = account.data?.connected === false;
  const left = (wantsAccount ? 1 : 0) + (hasFolder ? 0 : 1);
  if (!needsSource && !left && !pick.isPending && !pick.error) return null;

  return (
    <section
      className="setup-card cine-controls"
      aria-labelledby="setup-card-title"
    >
      <img src={mascot} alt="" />
      <div className="ui-copy">
        <h2 id="setup-card-title">
          {needsSource
            ? "Vestra needs a source before it can play anything"
            : "You are ready to watch and read"}
        </h2>
        <p>
          {needsSource
            ? "Setting one up takes about a minute. You can browse and save titles without it."
            : left === 2
              ? "Two more things, whenever you like."
              : "One more thing, whenever you like."}
        </p>
        {pick.error && <p role="alert">{pick.error.message}</p>}
      </div>
      <div className="ui-actions">
        {needsSource ? (
          <Link className="btn btn-primary" to="/welcome">
            Set up Vestra
          </Link>
        ) : (
          <>
            {wantsAccount && (
              <Link className="btn" to="/settings?section=connections">
                Bring your AniList list
              </Link>
            )}
            {(!hasFolder || pick.isPending) && (
              <button
                type="button"
                className="btn"
                disabled={pick.isPending}
                onClick={() => pick.mutate()}
              >
                {pick.isPending ? "Adding…" : "Add a folder of videos"}
              </button>
            )}
          </>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void save("hidden")}
        >
          {needsSource ? "Not now" : "Hide"}
        </button>
      </div>
    </section>
  );
}
