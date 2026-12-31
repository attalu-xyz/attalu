import { useSyncExternalStore } from "react";

/** The shell's own breakpoint. */
const QUERY = "(max-width: 56rem)";

const subscribe = (changed: () => void) => {
  const media = matchMedia(QUERY);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};

/** The ticket is drawn once, either beside the page or in a sheet. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches);
