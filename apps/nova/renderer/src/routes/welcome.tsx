import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import moonlit from "../resources/startup/moonlit-character.webp";
import { AppearanceController } from "@/components/chrome/appearance";
import { WindowControls } from "@/components/chrome/window-controls";
import {
  AniListStep,
  useAniListAccount,
} from "@/components/first-run/anilist-step";
import { SourceStep } from "@/components/first-run/source-step";
import type { Want } from "@/components/first-run/suggest";
import { useSaveSetup } from "@/components/first-run/use-setup";
import { WantStep } from "@/components/first-run/want-step";
import { bridge } from "@/lib/bridge";
import { keys } from "@/lib/queries";
import "@/styles/cinema.css";
import "@/styles/controls.css";
import "./welcome.css";

type Step = "want" | "sources" | "anilist";

/** Setup, in up to three short steps. Every one of them can be skipped. */
export function WelcomeRoute() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const save = useSaveSetup();
  const account = useAniListAccount();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<Step>("want");
  const [wants, setWants] = useState<Want[]>([]);
  const mounted = useRef(false);
  // The button that was pressed has gone, so the new title takes the focus.
  useEffect(() => {
    if (mounted.current) heading.current?.focus();
    mounted.current = true;
  }, [step]);

  async function finish(skipped = false) {
    const [ids, folders] = await Promise.all([
      Promise.all([bridge.extensions.installed(), bridge.sources.list()])
        .then((lists) => lists.flat().length)
        .catch(() => 0),
      bridge.library.folders().then(
        (list) => list.length,
        () => 0,
      ),
    ]);
    if (folders && wants.includes("files"))
      void bridge.library
        .scan()
        .catch(() => undefined)
        .finally(() => cache.invalidateQueries({ queryKey: keys.library }));
    await save(!ids && !folders ? "skipped" : skipped ? "hidden" : "ready");
    // Home was never drawn with the new sources, so nothing may be reused.
    void cache.invalidateQueries();
    void navigate("/", { replace: true });
  }
  // Only worth asking where AniList has something to bring, and where the
  // account could actually be kept.
  const asksAccount =
    (wants.includes("anime") || wants.includes("manga")) &&
    !!account &&
    !account.connected &&
    account.encryptionAvailable &&
    account.login?.configured !== false;
  const [asked, setAsked] = useState(false);
  const afterSources = () => {
    if (!asksAccount && !asked) return void finish();
    setAsked(true);
    setStep("anilist");
  };
  const onlyFiles = wants.length === 1 && wants[0] === "files";
  const [title, lead] = {
    want: [
      "What will you watch and read?",
      "Pick as many as you like. Vestra sets up only what you choose, and you can change it later.",
    ],
    sources: onlyFiles
      ? [
          "Where are your videos?",
          "Vestra looks through the folder and finds the titles for you.",
        ]
      : [
          "Where should it play from?",
          "Vestra finds titles by itself, but it needs a source to play them. Here is one for each thing you picked.",
        ],
    anilist: [
      "Do you keep a list on AniList?",
      "Sign in to bring it with you. This is optional, and it is in Settings if you want it later.",
    ],
  }[step] as [string, string];

  return (
    <div className="setup cine-controls" data-step={step}>
      <AppearanceController />
      {step !== "want" && <img className="setup-figure" src={moonlit} alt="" />}
      <header className="setup-bar drag-region">
        <span>Vestra</span>
        <WindowControls />
      </header>
      <main className="cine-page cine-controls setup-page">
        <div className="setup-title">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <p>{lead}</p>
        </div>
        {step === "want" ? (
          <>
            <WantStep
              wants={wants}
              onToggle={(want) =>
                setWants((current) =>
                  current.includes(want)
                    ? current.filter((entry) => entry !== want)
                    : [...current, want],
                )
              }
            />
            <footer className="setup-foot">
              <button
                type="button"
                className="cine-pill"
                disabled={!wants.length}
                onClick={() => setStep("sources")}
              >
                Continue
              </button>
              <button
                type="button"
                className="setup-quiet"
                onClick={() => void finish(true)}
              >
                Skip for now
              </button>
            </footer>
          </>
        ) : step === "sources" ? (
          <SourceStep
            wants={wants}
            onBack={() => setStep("want")}
            onSkip={afterSources}
            onDone={afterSources}
          />
        ) : (
          <AniListStep
            onBack={() => setStep("sources")}
            onDone={() => void finish()}
          />
        )}
      </main>
    </div>
  );
}
