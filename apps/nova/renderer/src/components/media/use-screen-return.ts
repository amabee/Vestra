import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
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
  // A page may rewrite its own address right after Back, for example to add the
  // chosen source. The restore that Back started carries on across that.
  const pending = useRef<ReturnPosition>(undefined);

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

  /** Notes the place when a click opens a title in this window. */
  function rememberClick(event: MouseEvent<HTMLElement>) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const target = event.target as Element;
    const link = target.closest<HTMLElement>(
      "[data-screen-return], [data-anime-return]",
    );
    if (link) remember(link);
    else if (target.closest('a[href*="/media/"]')) remember(null);
  }

  useLayoutEffect(() => {
    const saved =
      navigation === "POP"
        ? positions.get(key)
        : navigation === "REPLACE"
          ? pending.current
          : undefined;
    pending.current = saved;
    const node = workspace.current;
    const main = node?.closest("main");
    if (!saved || !node || !main) return;
    setSlide(saved.slide);
    // Scroll first so the virtualized row containing the poster can mount.
    let frame = 0;
    const opener = () =>
      Array.from(
        node.querySelectorAll<HTMLElement>(
          "[data-screen-return], [data-anime-return]",
        ),
      ).find(
        (element) =>
          (element.dataset.screenReturn ?? element.dataset.animeReturn) ===
          saved.focus,
      );
    function restore() {
      if (!main || !node || !saved) return;
      main.scrollTop = saved.top;
      if (Math.abs(main.scrollTop - saved.top) > 1) return;
      const target = opener();
      if (saved.focus && !target) return;
      for (const shelf of node.querySelectorAll<HTMLElement>(
        "[data-screen-shelf]",
      ))
        shelf.scrollLeft = saved.shelves.get(shelf.dataset.screenShelf!) ?? 0;
      target?.focus({ preventScroll: true });
      finish();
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
    const timeout = window.setTimeout(() => {
      // The page can come back shorter than it was left. Focus still returns.
      if (saved.focus && main.contains(document.activeElement) === false)
        opener()?.focus({ preventScroll: true });
      finish();
    }, 1800);
    function finish() {
      pending.current = undefined;
      disconnect();
    }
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

  return { workspace, slide, setSlide, remember, rememberClick };
}
