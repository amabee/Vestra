"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { Tabs, TabsList, TabsTrigger } from "../shipbits/ui/tabs";
import { useVisibleMediaMotion } from "../shipbits/lib/collection-media";
import { MonoIcon } from "./mono-icon";
import { createIconPainter } from "../../lib/mono-icon-motion";
import {
  createIconPlayer,
  type IconPlayer,
} from "../../lib/mono-icon-playback";
import type { MonoIconName } from "../../lib/mono-icons";

type Tab = { icon: MonoIconName; label: string; glyph?: ReactNode };
type DockTabs = readonly [Tab, ...Tab[]];
const defaultTabs: DockTabs = [
  { icon: "home", label: "Home" },
  { icon: "pen", label: "Lab" },
  { icon: "folder", label: "Work" },
  { icon: "work", label: "Experience" },
  { icon: "image", label: "Photos" },
];

export type MonoDockProps = {
  tabs?: DockTabs;
  width?: number;
  speed?: number;
  demo?: boolean;
  value?: MonoIconName | "";
  reduceMotion?: boolean;
  onValueChange?: (icon: MonoIconName) => void;
};

function Glyph({
  name,
  active,
  playing,
  rate,
}: {
  name: MonoIconName;
  active: boolean;
  playing: boolean;
  rate: number;
}): ReactElement {
  const svg = useRef<SVGSVGElement>(null);
  const player = useRef<IconPlayer | null>(null);

  useEffect(() => {
    const node = svg.current!;
    // The dock directs playback for pointer, keyboard, touch and the gallery.
    // Mark this icon as seen to skip the standalone icon's intro.
    const instance = createIconPlayer(name, new Set([name]), {
      paint: createIconPainter(node, name),
      state: (state) => {
        node.dataset.motionState = state;
      },
      delay: (ms, done) => {
        const timer = window.setTimeout(done, ms / rate);
        return () => window.clearTimeout(timer);
      },
      tween: (from, to, seconds, linear, onUpdate, onComplete) => {
        const tween = animate(from, to, {
          duration: seconds / rate,
          ease: linear ? "linear" : [0.22, 1, 0.36, 1],
          onUpdate,
          onComplete,
        });
        return () => tween.stop();
      },
    });
    player.current = instance;
    return () => instance.destroy();
  }, [name, rate]);

  useEffect(() => {
    player.current?.setVisible(playing);
    player.current?.setActive(active);
  }, [name, rate, playing, active]);

  return (
    <MonoIcon ref={svg} name={name} className="size-[58%] overflow-visible" />
  );
}

function DockItem({
  tab,
  index,
  selected,
  active,
  cursor,
  base,
  growth,
  rate,
  playing,
  indicator,
  demo,
}: {
  tab: Tab;
  index: number;
  selected: boolean;
  active: boolean;
  cursor: MotionValue<number>;
  base: number;
  growth: number;
  rate: number;
  playing: boolean;
  indicator: string;
  demo: boolean;
}): ReactElement {
  // Measured relative diameters at the pointer and its two neighbours: 2, 1.68, 1.36.
  const proximity = useTransform(cursor, (x) =>
    Math.max(0, 1 - 0.32 * Math.abs(index - x)),
  );
  const lift = useSpring(proximity, {
    stiffness: 580 * rate * rate,
    damping: 44 * rate,
    mass: 0.8,
  });
  const size = useTransform(lift, (amount) => base + amount * growth);
  const rise = useTransform(lift, (amount) => -amount * (base - growth) * 0.4);
  const circle = (
    <motion.span
      className="relative flex shrink-0 items-center justify-center rounded-full bg-[#232323]"
      style={{
        width: playing ? size : base,
        height: playing ? size : base,
        y: playing ? rise : 0,
      }}
    >
      <span
        className="flex size-full items-center justify-center transition-[filter] duration-200 data-[bright=true]:brightness-125 motion-reduce:transition-none"
        data-bright={active || selected}
      >
        {tab.glyph ?? (
          <Glyph
            name={tab.icon}
            active={active}
            playing={playing}
            rate={rate}
          />
        )}
      </span>
      {!demo && (
        <motion.span
          aria-hidden
          initial={false}
          animate={{
            opacity: active ? 1 : 0,
            y: active ? 0 : 4,
            scale: active ? 1 : 0.94,
          }}
          transition={{
            duration: playing ? 0.16 / rate : 0,
            delay: playing && active ? 0.32 / rate : 0,
          }}
          className="pointer-events-none absolute bottom-[calc(100%+10px)] flex items-center gap-1.5 rounded-full border border-white/10 bg-[#171717] py-1 pr-1 pl-2.5 text-[13px] font-medium text-white"
        >
          {tab.label}
          <kbd className="grid size-5 place-items-center rounded-full bg-white/[.07] font-sans text-[11px]">
            {index + 1}
          </kbd>
        </motion.span>
      )}
      {selected && (
        <motion.span
          layoutId={playing ? indicator : undefined}
          transition={{
            type: "spring",
            stiffness: 520 * rate * rate,
            damping: 36 * rate,
          }}
          className="absolute -bottom-1.5 size-1 rounded-full bg-[#898989]"
        />
      )}
    </motion.span>
  );
  if (demo) return <span className="flex shrink-0">{circle}</span>;
  return (
    <TabsTrigger
      value={tab.icon}
      data-index={index}
      aria-label={tab.label}
      aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
      className="h-auto flex-none cursor-pointer touch-manipulation rounded-full border-0 bg-transparent! p-0 shadow-none! transition-none focus-visible:ring-2 focus-visible:ring-white/80"
    >
      {circle}
    </TabsTrigger>
  );
}

export function MonoDock({
  tabs = defaultTabs,
  width = 280,
  speed = 1,
  demo = false,
  value,
  reduceMotion = false,
  onValueChange,
}: MonoDockProps): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const visibleMotion = useVisibleMediaMotion(root);
  const playing = visibleMotion && !reduceMotion;
  const indicator = useId();
  const cursor = useMotionValue(-5);
  const [active, setActive] = useState(-1);
  const [selection, setSelection] = useState(tabs[0].icon);
  const [available, setAvailable] = useState(width * 1.5);
  const rate = Math.min(2, Math.max(0.5, speed));
  const selected =
    value ??
    (tabs.some((tab) => tab.icon === selection) ? selection : tabs[0].icon);
  const resting = Math.min(available, width, Math.max(234, available / 1.22));
  const gap = resting * 0.032;
  const base = Math.min(
    resting * 0.16,
    (resting - gap * (tabs.length + 1) - 2) / tabs.length,
  );
  const growth = Math.min(base, (available - resting) / 3.1);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!demo || !playing) return;
    const steps = [0, 1, 2, 3, 4, -1, 2, -1];
    let step = 0;
    const timer = window.setInterval(() => {
      const next = steps[step++ % steps.length] ?? -1;
      cursor.set(next < 0 ? -5 : next);
      setActive(next);
      const tab = tabs[next];
      if (tab) setSelection(tab.icon);
    }, 1300 / rate);
    return () => window.clearInterval(timer);
  }, [cursor, demo, playing, rate, tabs]);

  function aim(position: number): void {
    cursor.set(position);
    setActive(Math.round(position));
  }
  function leave(): void {
    cursor.set(-5);
    setActive(-1);
  }
  function choose(icon: string): void {
    const tab = tabs.find((item) => item.icon === icon);
    if (!tab || selected === tab.icon) return;
    setSelection(tab.icon);
    onValueChange?.(tab.icon);
  }

  const items = tabs.map((tab, index) => (
    <DockItem
      key={tab.icon}
      {...{ tab, index, base, growth, cursor, playing, rate, indicator, demo }}
      active={active === index}
      selected={selected === tab.icon}
    />
  ));
  const rail =
    "flex w-fit items-end justify-center rounded-full border border-white/10 bg-[#151515] shadow-[0_6px_22px_#0002]";
  const style = {
    height: base + gap * 2 + 2,
    gap,
    padding: gap,
  };
  return (
    <div
      ref={root}
      style={{ width: width * 1.5 }}
      className="flex max-w-full justify-center select-none"
      aria-hidden={demo || undefined}
    >
      {demo ? (
        <div className={rail} style={style}>
          {items}
        </div>
      ) : (
        <Tabs value={selected} onValueChange={choose}>
          <TabsList
            aria-label="Navigation"
            className={rail}
            style={style}
            onPointerMove={(event) => {
              if (event.pointerType === "touch") return;
              // Map actual, moving circle centres to fractional tab positions.
              const centers = Array.from(
                event.currentTarget.querySelectorAll('[role="tab"]'),
                (node) => {
                  const box = node.getBoundingClientRect();
                  return box.left + box.width / 2;
                },
              );
              const x = event.clientX;
              const right = centers.findIndex((center) => center >= x);
              if (right < 1) aim(right === 0 ? 0 : centers.length - 1);
              else {
                const left = centers[right - 1];
                const end = centers[right];
                if (left !== undefined && end !== undefined && end > left)
                  aim(right - 1 + (x - left) / (end - left));
              }
            }}
            onPointerDown={(event) => {
              if (event.pointerType !== "touch") return;
              const target = (event.target as Element).closest<HTMLElement>(
                '[role="tab"]',
              );
              if (target) aim(Number(target.dataset.index));
            }}
            onPointerUp={(event) => {
              if (event.pointerType === "touch") leave();
            }}
            onPointerCancel={leave}
            onPointerLeave={leave}
            onFocus={(event) => {
              if (event.target.matches(":focus-visible"))
                aim(Number(event.target.dataset.index));
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) leave();
            }}
            onKeyDown={(event) => {
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                !/^[1-9]$/.test(event.key) ||
                Number(event.key) > tabs.length
              )
                return;
              event.preventDefault();
              const index = Number(event.key) - 1;
              event.currentTarget
                .querySelectorAll<HTMLElement>('[role="tab"]')
                [index]?.focus();
            }}
          >
            {items}
          </TabsList>
        </Tabs>
      )}
    </div>
  );
}
