import { gsap } from "gsap";
import { motionReduced, playEntrance } from "@/lib/entrance-motion";

const between = gsap.utils.random;

/** Petals, or snow in December, drifting across the artwork. */
function fall(layer: Element, snow: boolean) {
  const { width, height } = layer.getBoundingClientRect();
  for (let i = 0; i < (snow ? 18 : 9); i++) {
    const flake = document.createElement("i");
    flake.className = "nova-update-flake";
    layer.append(flake);
    const duration = between(7, 12);
    const x = between(0.05, 1.25) * width;
    gsap.set(flake, { scale: between(0.4, 1), rotation: between(0, 360) });
    gsap
      .timeline({ repeat: -1 })
      .fromTo(flake, { y: -20 }, { y: height + 20, duration, ease: "none" }, 0)
      .fromTo(
        flake,
        { x },
        { x: x - between(40, 180), duration, ease: "sine.inOut" },
        0,
      )
      .to(
        flake,
        {
          rotation: `+=${between(140, 360)}`,
          rotationX: snow ? 0 : between(120, 360),
          duration,
          ease: "none",
        },
        0,
      )
      // Start part-way down so the air is already full when the window opens.
      .time(between(0, duration));
  }
}

/** The window rises, the moon comes up, and the mascot climbs onto the line. */
export function playOpening(dialog: HTMLElement, snow: boolean): () => void {
  const layer = dialog.querySelector(".nova-update-drift");
  const stop = playEntrance(dialog, (timeline) => {
    timeline
      .fromTo(
        ".nova-update-card",
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.4,
          ease: "power3.out",
          clearProps: "opacity,transform",
        },
        0,
      )
      .fromTo(
        ".nova-update-scenery",
        { scale: 1.07 },
        { scale: 1, duration: 1.5, ease: "power3.out" },
        0,
      )
      .fromTo(
        ".nova-update-light",
        { opacity: 0, scale: 0.7 },
        { opacity: 0.6, scale: 1, duration: 1 },
        0.05,
      )
      .fromTo(
        ".nova-update-companion",
        { opacity: 0, x: 26 },
        { opacity: 1, x: 0, duration: 0.8, ease: "power3.out" },
        0.08,
      )
      .fromTo(
        ".nova-update-words",
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.55, ease: "power3.out" },
        0.14,
      )
      .fromTo(
        ".nova-update-mascot",
        { yPercent: 102 },
        { yPercent: 0, duration: 0.6, ease: "power3.out" },
        0.4,
      );
    const idle = { yoyo: true, repeat: -1, ease: "sine.inOut" };
    gsap.to(".nova-update-light", {
      opacity: 0.42,
      duration: 2.4,
      delay: 1.1,
      ...idle,
    });
    gsap.to(".nova-update-companion", {
      y: -4,
      duration: 2.8,
      delay: 1,
      ...idle,
    });
    gsap.to(".nova-update-mascot", {
      rotation: -1.6,
      duration: 1.8,
      delay: 1.1,
      ...idle,
    });
    if (layer) fall(layer, snow);
  });
  return () => {
    stop();
    layer?.replaceChildren();
  };
}

/** Moves the star along the line as the download arrives. */
export function moveStar(line: HTMLElement, percent: number) {
  const parts = {
    fill: line.querySelector(".nova-update-fill"),
    runner: line.querySelector(".nova-update-runner"),
  };
  const duration = motionReduced() ? 0 : 0.6;
  const options = { duration, ease: "power2.out", overwrite: "auto" } as const;
  gsap.to(parts.fill, { scaleX: percent / 100, ...options });
  gsap.to(parts.runner, { xPercent: percent, ...options });
}

/** One soft flash when the download is complete. */
export function flareStar(line: HTMLElement) {
  const star = line.querySelector(".nova-update-star");
  if (!star || motionReduced()) return;
  gsap
    .timeline({ delay: 0.45 })
    .to(star, { scale: 2.6, duration: 0.3, ease: "power2.in" })
    .to(star, { scale: 1, duration: 0.9, ease: "power3.out" });
}
