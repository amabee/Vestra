import moonlitCharacter from "../resources/startup/moonlit-character.webp";
import christmasTraveler from "../resources/startup/christmas-traveler.webp";
import { isChristmasSeason } from "../lib/christmas-season";
import { playEntrance } from "../lib/entrance-motion";
import type { StartupState, StartupStep } from "../../../shared/startup";

interface SplashBridge {
  state(): Promise<StartupState>;
  onChanged(listener: (state: StartupState) => void): () => void;
  continue(): Promise<unknown>;
  retry(): Promise<unknown>;
  quit(): Promise<unknown>;
}
declare global {
  interface Window {
    novaStartup?: SplashBridge;
  }
}
const root = document.documentElement;
const christmas = isChristmasSeason();
root.dataset.christmas = christmas ? "on" : "off";
const splash = document.querySelector<HTMLElement>(".splash")!;
const character = splash.querySelector<HTMLImageElement>(".character")!;
character.src = christmas ? christmasTraveler : moonlitCharacter;
const api = window.novaStartup;
let stopEntrance: (() => void) | undefined;
window.addEventListener("pagehide", () => stopEntrance?.(), { once: true });
const message = document.querySelector<HTMLParagraphElement>("#message")!;
const open = document.querySelector<HTMLButtonElement>("#continue")!;
const retry = document.querySelector<HTMLButtonElement>("#retry")!;
const progress = document.querySelector<HTMLProgressElement>("#progress")!;
const count = document.querySelector("#count")!;
const stepMessages: Record<StartupStep, string> = {
  config: "Loading your setup",
  cache: "Loading your saved stories",
  extensions: "Loading your sources",
  updates: "Checking for updates",
};
const statuses = {
  waiting: "Next",
  loading: "Loading",
  ready: "Ready",
  warning: "Check in app",
  background: "In background",
};
function render(state: StartupState) {
  if (state.appearance) {
    const { theme, reducedMotion } = state.appearance;
    root.dataset.theme = theme;
    root.dataset.motion = reducedMotion ? "reduced" : "system";
    if (reducedMotion) stopEntrance?.();
    else if (!state.opened && !state.error && !stopEntrance)
      stopEntrance = playEntrance(splash, (timeline) => {
        timeline
          .fromTo(
            ".mascot",
            { opacity: 0.72, y: 6 },
            { opacity: 1, y: 0, duration: 0.42, clearProps: "opacity,transform" },
          )
          .fromTo(
            ".splash-bottom",
            { opacity: 0.85, y: 4 },
            { opacity: 1, y: 0, duration: 0.28, clearProps: "opacity,transform" },
            0.08,
          );
      });
  }
  document.querySelector("#version")!.textContent =
    `Vestra Nova ${state.version}`;
  let completed = 0;
  for (const [step, status] of Object.entries(state.steps)) {
    const row = document.querySelector<HTMLElement>(`[data-step="${step}"]`);
    if (!row) continue;
    row.dataset.status = status;
    row.querySelector("small")!.textContent =
      step === "updates" && status === "ready"
        ? state.update === "available"
          ? "Update available"
          : state.update === "disabled"
            ? "Manual updates"
            : "Up to date"
        : statuses[status];
    if (["ready", "warning"].includes(status)) completed++;
  }
  progress.value = completed;
  count.textContent = `${completed} of ${progress.max}`;
  open.hidden = !state.canContinue || state.opened;
  retry.hidden = !state.error;
  if (state.error)
    message.textContent = "Startup couldn't finish. Restart Nova to try again.";
  else if (state.opened)
    message.textContent = "All yours. Let's find something good.";
  else {
    const active = (Object.keys(state.steps) as StartupStep[]).find(
      (step) => state.steps[step] === "loading",
    );
    message.textContent = active ? stepMessages[active] : "Getting Vestra ready";
  }
}
if (api) {
  let received = false;
  const unsubscribe = api.onChanged((state) => {
    received = true;
    render(state);
  });
  void api
    .state()
    .then((state) => {
      if (!received) render(state);
    })
    .catch(() => {
      message.textContent =
        "Couldn't read startup progress. Restart Nova to try again.";
      retry.hidden = false;
    });
  window.addEventListener("pagehide", unsubscribe, { once: true });
}
async function action(
  button: HTMLButtonElement,
  call: (() => Promise<unknown>) | undefined,
) {
  if (!call) return;
  button.disabled = true;
  try {
    await call();
  } catch {
    message.textContent = "That didn't work. Please close and restart Nova.";
  } finally {
    button.disabled = false;
  }
}
open.addEventListener("click", () => void action(open, api?.continue));
retry.addEventListener("click", () => void action(retry, api?.retry));
document
  .querySelector<HTMLButtonElement>("#quit")!
  .addEventListener(
    "click",
    (event) => void action(event.currentTarget as HTMLButtonElement, api?.quit),
  );
