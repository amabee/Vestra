import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { bridge } from "@/lib/bridge";

const accountKey = ["anilist-account"];

export function useAniListAccount() {
  const cache = useQueryClient();
  useEffect(
    () =>
      bridge.anilistAccount.onChanged((value) =>
        cache.setQueryData(accountKey, value),
      ),
    [cache],
  );
  const { data } = useQuery({
    queryKey: accountKey,
    queryFn: bridge.anilistAccount.status,
    retry: false,
    refetchInterval: (query) =>
      ["waiting", "connecting"].includes(query.state.data?.login?.phase ?? "")
        ? 2000
        : false,
  });
  return data;
}

/** Optional, and says so: Vestra works the same without an account. */
export function AniListStep({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const cache = useQueryClient();
  const account = useAniListAccount();
  const action = useMutation({
    mutationFn: (kind: "sign-in" | "cancel") =>
      kind === "sign-in"
        ? bridge.anilistAccount.signIn()
        : bridge.anilistAccount.cancelSignIn(),
    onSuccess: (value) => cache.setQueryData(accountKey, value),
  });
  const phase = account?.login?.phase;
  const waiting = phase === "waiting" || phase === "connecting";
  const problem = account?.login?.message ?? action.error?.message;
  return (
    <>
      <div className="setup-main">
        <div className="setup-panel setup-account">
          {account?.connected ? (
            <div className="setup-person" role="status">
              {account.user?.avatar && (
                <img
                  src={account.user.avatar}
                  alt=""
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="ui-copy">
                <strong>Signed in as {account.user?.name}</strong>
                <span>Your lists are on their way to your Library.</span>
              </div>
            </div>
          ) : (
            <>
              <ul>
                <li>Shows you are watching appear on Home, ready to resume.</li>
                <li>Episodes and chapters you finish are marked on AniList.</li>
                <li>New episodes of your shows appear in the schedule.</li>
              </ul>
              {waiting ? (
                <div className="ui-actions">
                  <span role="status">
                    {phase === "connecting"
                      ? "Finishing sign-in…"
                      : "Approve Vestra in your browser. It connects by itself."}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    disabled={action.isPending}
                    onClick={() => action.mutate("cancel")}
                  >
                    Cancel sign-in
                  </button>
                </div>
              ) : (
                <div className="ui-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!account || action.isPending}
                    onClick={() => action.mutate("sign-in")}
                  >
                    Sign in with AniList
                  </button>
                  <span>Opens AniList in your browser.</span>
                </div>
              )}
              {problem && (
                <p role="alert" className="setup-error">
                  {problem}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <footer className="setup-foot">
        <button type="button" className="cine-pill" onClick={onDone}>
          {account?.connected ? "Open Vestra" : "Finish without AniList"}
        </button>
        <button type="button" className="setup-quiet" onClick={onBack}>
          Back
        </button>
      </footer>
    </>
  );
}
