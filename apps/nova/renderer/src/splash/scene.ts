import { gsap } from "gsap";

/** Seconds until the name, mascot and star have all arrived. */
const SETTLED = 1.6;
const between = gsap.utils.random;

const TWINKLES = [
  [38, 62],
  [92, 28],
  [128, 104],
  [176, 52],
  [214, 132],
  [262, 24],
  [300, 88],
  [338, 44],
  [70, 150],
  [24, 118],
  [360, 150],
  [236, 74],
] as const;

export interface SplashScene {
  /** Move the star to a number of finished steps. */
  progress(done: number): void;
  /** Finish the intro, flare, then resolve. `hurry` skips the rest of the intro. */
  finish(hurry: boolean): Promise<void>;
  dispose(): void;
}

function add(parent: Element, className: string) {
  const element = document.createElement("i");
  element.className = className;
  parent.append(element);
  return element;
}

function fall(layer: Element, amount: number, near: number, snow: boolean) {
  for (let i = 0; i < amount; i++) {
    const flake = add(layer, "flake");
    const scale = i < near ? between(1.7, 2.5) : between(0.35, 1.05);
    const duration = between(5, 9) / (snow ? 1 : Math.sqrt(scale));
    const x = between(0.1, 1.2) * innerWidth;
    gsap.set(flake, {
      scale,
      rotation: between(0, 360),
      opacity: 0.88,
      filter: scale > 1.5 ? "blur(2.5px)" : scale < 0.5 ? "blur(.7px)" : "none",
    });
    gsap
      .timeline({ repeat: -1 })
      .fromTo(
        flake,
        { y: -60 },
        { y: innerHeight + 70, duration, ease: "none" },
        0,
      )
      .fromTo(
        flake,
        { x },
        {
          x: x - (snow ? between(30, 120) : between(180, 420)),
          duration,
          ease: "sine.inOut",
        },
        0,
      )
      .to(
        flake,
        {
          rotation: `+=${between(160, 420)}`,
          rotationX: snow ? 0 : between(120, 420),
          duration,
          ease: "none",
        },
        0,
      )
      // Start part-way down so the air is already full when the scene opens.
      .time(between(0, duration));
  }
}

/** The settled picture, used as it is when motion is reduced. */
function stillScene(root: HTMLElement): SplashScene {
  const sky = root.querySelector(".sky")!;
  TWINKLES.forEach(([left, top], i) => {
    const star = add(sky, i % 4 === 1 ? "twinkle twinkle-cross" : "twinkle");
    star.style.left = `${left}px`;
    star.style.top = `${top}px`;
  });
  return {
    progress: (done) => paintProgress(root, done),
    finish: async () => {},
    dispose: () => sky.replaceChildren(),
  };
}

function paintProgress(root: HTMLElement, done: number) {
  gsap.set(root.querySelector(".fill"), { scaleX: done / 4 });
  gsap.set(root.querySelector(".runner"), { xPercent: done * 25 });
  root
    .querySelectorAll<HTMLElement>(".marker")
    .forEach((marker, i) =>
      marker.toggleAttribute("data-lit", done >= i + 0.98),
    );
}

export function createScene(
  root: HTMLElement,
  { snow, still }: { snow: boolean; still: boolean },
): SplashScene {
  if (still) return stillScene(root);

  const layers = root.querySelectorAll<HTMLElement>(".sky, .drift");
  const bar = { done: 0 };
  let intro!: gsap.core.Timeline;
  let moveStar = (_done: number, _duration: number) => {};
  const parallax: Array<(x: number, y: number) => void> = [];

  const context = gsap.context(() => {
    const styles = getComputedStyle(document.documentElement);
    const light = `at ${styles.getPropertyValue("--light-x").trim()} ${styles.getPropertyValue("--light-y").trim()}`;
    const glow = (brightness: number) =>
      `brightness(${brightness}) drop-shadow(0 0 22px #ff9a5a55)`;

    intro = gsap
      .timeline({ defaults: { ease: "power3.out" } })
      // A spark, a line of light, and the moon.
      .fromTo(
        ".spark",
        { scale: 0, opacity: 1 },
        { scale: 1, duration: 0.22, ease: "back.out(2)" },
        0,
      )
      .fromTo(
        ".streak",
        { scaleX: 0, opacity: 1 },
        { scaleX: 1, duration: 0.5, ease: "expo.out" },
        0.12,
      )
      .to(".streak", { opacity: 0, duration: 0.45, ease: "power1.in" }, 0.5)
      .fromTo(
        ".scene",
        { clipPath: `circle(0% ${light})` },
        {
          clipPath: `circle(${snow ? 7 : 11.4}% ${light})`,
          duration: 0.34,
          ease: "power2.out",
        },
        0.12,
      )
      .to(".spark", { scale: 6, opacity: 0, duration: 0.35 }, 0.2)
      // The scene opens from it.
      .to(
        ".scene",
        {
          clipPath: `circle(130% ${light})`,
          duration: 0.95,
          ease: "expo.inOut",
        },
        0.34,
      )
      .fromTo(
        ".scenery",
        { scale: 1.2 },
        { scale: 1.08, duration: 1.3, ease: "power2.inOut" },
        0.2,
      )
      .fromTo(
        ".moon",
        { opacity: 0, scale: 0.3 },
        { opacity: 0.9, scale: 1, duration: 0.8 },
        0.12,
      )
      .fromTo(".drift", { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.8)
      .fromTo(
        ".character",
        { x: snow ? 70 : -70, opacity: 0, filter: glow(0.15) },
        { x: 0, opacity: 1, duration: 0.95, ease: "expo.out" },
        0.6,
      )
      .to(
        ".character",
        { filter: glow(1), duration: 0.9, ease: "power2.out" },
        0.75,
      )
      // The name rises and the mascot climbs onto it.
      .fromTo(
        ".wordmark span",
        { yPercent: 115 },
        { yPercent: 0, duration: 0.75, ease: "expo.out", stagger: 0.035 },
        0.72,
      )
      .fromTo(
        ".perch",
        { yPercent: 105 },
        { yPercent: 0, duration: 0.6, ease: "back.out(1.4)" },
        1,
      )
      .fromTo(
        ".track",
        { scaleX: 0, transformOrigin: "0 50%" },
        { scaleX: 1, duration: 0.55, ease: "expo.out" },
        0.85,
      )
      .fromTo(
        ".star",
        { scale: 0, rotation: -90 },
        { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(2.4)" },
        0.95,
      )
      .fromTo(
        ".splash-bottom",
        { opacity: 0 },
        { opacity: 1, duration: 0.4 },
        1.05,
      )
      .fromTo(
        ".landed",
        { y: -230, x: 70, rotation: -160 },
        { y: 0, rotation: 0, duration: 1.7, ease: "sine.out" },
        1.35,
      )
      .to(".landed", { x: 0, duration: 1.7, ease: "back.out(2.2)" }, 1.35)
      .fromTo(".landed", { opacity: 0 }, { opacity: 1, duration: 0.3 }, 1.35);

    // Quiet movement for as long as loading takes.
    gsap.to(".moon", {
      opacity: 0.55,
      duration: 1.7,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
      delay: 1,
    });
    gsap.to(".character", {
      y: -5,
      duration: 2.4,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
      delay: SETTLED,
    });
    gsap.to(".perch", {
      rotation: -1.8,
      duration: 1.5,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
      delay: 1.75,
    });
    gsap.to(".star svg", {
      scale: 0.8,
      duration: 0.9,
      yoyo: true,
      repeat: -1,
      ease: "sine.inOut",
      delay: SETTLED,
    });

    const sky = root.querySelector(".sky")!;
    TWINKLES.forEach(([x, y], i) => {
      const star = add(sky, i % 4 === 1 ? "twinkle twinkle-cross" : "twinkle");
      gsap.set(star, { x, y, opacity: 0 });
      gsap.to(star, {
        opacity: between(0.6, 1),
        duration: between(0.5, 1.1),
        yoyo: true,
        repeat: -1,
        ease: "sine.inOut",
        delay: between(0.9, 1.9),
      });
    });
    const shooting = add(sky, "shooting-star");
    gsap.set(shooting, { rotation: 20 });
    gsap
      .timeline({ delay: 1.9, repeat: -1, repeatDelay: 5 })
      .fromTo(
        shooting,
        { x: -60, y: 18 },
        { x: 270, y: 138, duration: 0.75, ease: "power1.in" },
        0,
      )
      .fromTo(
        shooting,
        { opacity: 0, scaleX: 0.2 },
        { opacity: 0.95, scaleX: 1, duration: 0.3, ease: "none" },
        0,
      )
      .to(shooting, { opacity: 0, duration: 0.3, ease: "none" }, 0.45);
    fall(root.querySelector(".drift-far")!, snow ? 34 : 14, 0, snow);
    fall(root.querySelector(".drift-near")!, snow ? 14 : 8, 3, snow);

    moveStar = (done, duration) => {
      gsap.to(bar, {
        done,
        duration,
        ease: "power2.inOut",
        overwrite: true,
        onUpdate: () => paintProgress(root, bar.done),
      });
    };

    for (const [target, depth] of [
      [".backdrop", -10],
      [".moon", -10],
      [".drift-far", -18],
      [".companion", -24],
      [".drift-near", -44],
    ] as const) {
      const x = gsap.quickTo(target, "x", { duration: 0.9, ease: "power3" });
      const y = gsap.quickTo(target, "y", { duration: 0.9, ease: "power3" });
      parallax.push((px, py) => {
        x(px * depth);
        y(py * depth * 0.5);
      });
    }
  }, root);

  const onPointer = (event: PointerEvent) => {
    const x = event.clientX / innerWidth - 0.5;
    const y = event.clientY / innerHeight - 0.5;
    for (const move of parallax) move(x, y);
  };
  root.addEventListener("pointermove", onPointer);

  let finishing: Promise<void> | undefined;
  return {
    progress(done) {
      if (finishing) return;
      // Hold the star at the start until it has landed on the bar.
      const wait = Math.max(0, 1.2 - intro.time());
      context.add(() => {
        gsap.killTweensOf(moveStar);
        gsap.delayedCall(wait, moveStar, [done, 0.6]);
      });
    },
    finish(hurry) {
      finishing ??= new Promise((resolve) => {
        context.add(() => {
          gsap.killTweensOf(moveStar);
          const wait = hurry ? 0 : Math.max(0, SETTLED - 0.35 - intro.time());
          gsap
            .timeline({ delay: wait, onComplete: resolve })
            .add(() => moveStar(4, 0.4))
            .to(
              ".star",
              { scale: 3.2, duration: 0.32, ease: "power2.in" },
              0.36,
            )
            .to(
              ".moon",
              {
                scale: 2.4,
                opacity: 1,
                duration: 0.42,
                ease: "power2.in",
                overwrite: true,
              },
              0.26,
            );
        });
      });
      return finishing;
    },
    dispose() {
      root.removeEventListener("pointermove", onPointer);
      gsap.killTweensOf(moveStar);
      gsap.killTweensOf(bar);
      context.revert();
      for (const layer of layers) layer.replaceChildren();
    },
  };
}
