import { useSyncExternalStore } from "react";

/** Whether a media query matches, also after it changes. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (onChange) => {
      const media = matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
  );
