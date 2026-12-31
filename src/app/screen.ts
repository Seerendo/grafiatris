import { useEffect, useRef } from "react";
import { create } from "zustand";

/** What the frame of the application (components/shell) and the screens in it say to each other. */
const useRefreshed = create<{ count: number }>(() => ({ count: 0 }));
export const refreshScreen = (): void =>
  useRefreshed.setState(({ count }) => ({ count: count + 1 }));

/** Runs `refresh` each time it is asked for, and never when it is first drawn. */
export function useScreenRefresh(refresh: () => void): void {
  const count = useRefreshed((state) => state.count);
  const seen = useRef(count);
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    latest.current();
  }, [count]);
}

/** What asks before it is left, because something in it is not saved. */
let holding: ((go: () => void) => void) | null = null;
/** Goes, or lets what is not saved ask first. */
export const leaveScreen = (go: () => void): void => (holding ? holding(go) : go());

/** With something not saved, `ask` is called before it is left, and the browser asks too. */
export function useHoldScreen(unsaved: boolean, ask: (go: () => void) => void): void {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    if (!unsaved) return;
    const mine = (go: () => void) => latest.current(go);
    holding = mine;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      if (holding === mine) holding = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [unsaved]);
}
