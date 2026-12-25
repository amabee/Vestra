import moonlitCharacter from "../resources/startup/moonlit-character.webp";
import christmasTraveler from "../resources/startup/christmas-traveler.webp";
import { isChristmasSeason } from "../lib/christmas-season";
import { createScene, type SplashScene } from "./scene";
import type { StartupState, StartupStep } from "../../../shared/startup";

interface SplashBridge {
  state(): Promise<StartupState>;
  onChanged(listener: (state: StartupState) => void): () => void;
  continue(): Promise<unknown>;
  retry(): Promise<unknown>;
  quit(): Promise<unknown>;
  finished(): Promise<unknown>;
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
const message = document.querySelector<HTMLParagraphElement>("#message")!;
const open = document.querySelector<HTMLButtonElement>("#continue")!;
const retry = document.querySelector<HTMLButtonElement>("#retry")!;
const progress = document.querySelector<HTMLProgressElement>("#progress")!;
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
let latest: StartupState | undefined;
let scene: SplashScene | undefined;
let artReady = false;
let still: boolean | undefined;
let hurry = false;
let finished = false;
const systemStill = matchMedia("(prefers-reduced-motion: reduce)");

/** Start, or restart, the scene once the art and the motion preference are known. */
function updateScene(state: StartupState | undefined) {
  if (!artReady || finished) return;
  const wanted =
    Boolean(state?.appearance?.reducedMotion) || systemStill.matches;
  if (!scene || still !== wanted) {
    scene?.dispose();
    still = wanted;
    root.dataset.motion = wanted ? "reduced" : "system";
    scene = createScene(splash, { snow: christmas, still: wanted });
    root.dataset.ready = "";
  }
  if (state?.opened) {
    finished = true;
    void scene.finish(hurry).then(() => api?.finished());
  } else scene.progress(progress.value);
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Local files, so this is quick; never hold the splash back for them.
void Promise.race([
  Promise.allSettled([
    document.fonts.load('760 100px "Mona Sans Variable"'),
    character.decode(),
    splash.querySelector<HTMLImageElement>(".mascot")!.decode(),
  ]),
  pause(600),
])
  // The saved motion preference normally arrives within this time.
  .then(() => (latest?.appearance ? undefined : pause(250)))
  .then(() => {
    artReady = true;
    updateScene(latest);
  });
systemStill.addEventListener("change", () => updateScene(latest));
window.addEventListener("pagehide", () => scene?.dispose(), { once: true });

function render(state: StartupState) {
  latest = state;
  document.querySelector("#version")!.textContent = `Nova ${state.version}`;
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
  updateScene(state);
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
    message.textContent = active
      ? stepMessages[active]
      : "Getting Vestra ready";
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
open.addEventListener("click", () => {
  hurry = true;
  void action(open, api?.continue);
});
retry.addEventListener("click", () => void action(retry, api?.retry));
document
  .querySelector<HTMLButtonElement>("#quit")!
  .addEventListener(
    "click",
    (event) => void action(event.currentTarget as HTMLButtonElement, api?.quit),
  );
