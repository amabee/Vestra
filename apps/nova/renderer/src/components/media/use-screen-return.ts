import { useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router";

type ReturnPosition = {
  top: number;
  slide: number;
  focus?: string;
  shelves: Map<string, number>;
};

const positions = new Map<string, ReturnPosition>();

export function useScreenReturn() {
  const { key } = useLocation();
  const navigation = useNavigationType();
  const workspace = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);

  function remember(element: HTMLElement | null) {
    const node = workspace.current;
    if (!node) return;
    if (positions.size >= 40) positions.delete(positions.keys().next().value!);
    positions.set(key, {
      top: node.closest("main")?.scrollTop ?? 0,
      slide,
      focus: element?.dataset.screenReturn ?? element?.dataset.animeReturn,
      shelves: new Map(
        Array.from(
          node.querySelectorAll<HTMLElement>("[data-screen-shelf]"),
          (shelf) => [shelf.dataset.screenShelf!, shelf.scrollLeft],
        ),
      ),
    });
  }

  useLayoutEffect(() => {
    const saved = positions.get(key);
    const node = workspace.current;
    const main = node?.closest("main");
    if (navigation !== "POP" || !saved || !node || !main) return;
    setSlide(saved.slide);
    // Scroll first so the virtualized row containing the poster can mount.
    let frame = 0;
    function restore() {
      if (!main || !node || !saved) return;
      main.scrollTop = saved.top;
      if (Math.abs(main.scrollTop - saved.top) > 1) return;
      const target = Array.from(
        node.querySelectorAll<HTMLElement>(
          "[data-screen-return], [data-anime-return]",
        ),
      ).find(
        (element) =>
          (element.dataset.screenReturn ?? element.dataset.animeReturn) ===
          saved.focus,
      );
      if (saved.focus && !target) return;
      for (const shelf of node.querySelectorAll<HTMLElement>(
        "[data-screen-shelf]",
      ))
        shelf.scrollLeft = saved.shelves.get(shelf.dataset.screenShelf!) ?? 0;
      target?.focus({ preventScroll: true });
      disconnect();
    }
    const queueRestore = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          restore();
        });
    };
    const resize = new ResizeObserver(queueRestore);
    const rows = new MutationObserver(queueRestore);
    const timeout = window.setTimeout(disconnect, 1800);
    function disconnect() {
      resize.disconnect();
      rows.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    }
    resize.observe(node);
    rows.observe(node, { subtree: true, childList: true });
    queueRestore();
    return disconnect;
  }, [key, navigation]);

  return { workspace, slide, setSlide, remember };
}
