import { useCallback, useEffect, useRef, useState } from "react";

import { bridge } from "@/lib/bridge";

export function editableTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      "input,select,textarea,[contenteditable]:not([contenteditable=false]),[role=textbox]",
    )
  );
}

/** Reader controls stay in the state the reader explicitly chose. */
export function useReaderChrome() {
  const [immersive, setImmersive] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState("");
  const wake = useCallback(() => setImmersive(false), []);
  const toggleControls = useCallback(() => setImmersive((old) => !old), []);
  // The window goes fullscreen, as it does for video. Page fullscreen needs a
  // permission this app refuses to every page.
  const changeFullscreen = useCallback(async (value: boolean) => {
    try {
      setFullscreen(await bridge.window.setFullscreen(value));
      setError("");
    } catch {
      setError(
        "Fullscreen could not be opened. You can continue reading in this window.",
      );
    }
  }, []);
  const toggleFullscreen = useCallback(
    () => changeFullscreen(!fullscreen),
    [changeFullscreen, fullscreen],
  );
  // Leaving the reader leaves the fullscreen it opened.
  useEffect(() => {
    if (!fullscreen) return;
    const sync = () =>
      void bridge.window.isFullscreen().then(setFullscreen, () => undefined);
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [fullscreen]);
  const entered = useRef(false);
  entered.current = fullscreen;
  useEffect(
    () => () => {
      if (entered.current)
        void bridge.window.setFullscreen(false).catch(() => undefined);
    },
    [],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        editableTarget(event.target)
      )
        return;
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.key.toLowerCase() === "i") {
        event.preventDefault();
        toggleControls();
      } else if (event.key === "Escape" && fullscreen) {
        void changeFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleFullscreen, toggleControls, changeFullscreen, fullscreen]);
  return {
    immersive,
    setImmersive,
    fullscreen,
    toggleFullscreen,
    error,
    wake,
    toggleControls,
    visible: !immersive,
  };
}
