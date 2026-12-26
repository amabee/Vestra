import { gsap } from "gsap";

export const motionReduced = () =>
  document.documentElement.dataset.motion === "reduced" ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Run a short entrance, reverting it when motion is reduced or the view closes. */
export function playEntrance(
  scope: HTMLElement,
  build: (timeline: gsap.core.Timeline) => void,
): () => void {
  if (document.documentElement.dataset.motion === "reduced") return () => {};
  const media = gsap.matchMedia();
  media.add(
    "(prefers-reduced-motion: no-preference)",
    () => {
      const timeline = gsap.timeline({ defaults: { ease: "power2.out" } });
      build(timeline);
    },
    scope,
  );
  return () => media.revert();
}
