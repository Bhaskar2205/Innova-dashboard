"use client";

import Link from "next/link";
import { useSyncExternalStore, type ComponentProps } from "react";

const MOUSE = "(hover: hover) and (pointer: fine)";

/** On phones the "hover" comes together with the tap, and would only ask for the page twice. */
const useHasMouse = () =>
  useSyncExternalStore(
    (changed) => {
      const q = window.matchMedia(MOUSE);
      q.addEventListener("change", changed);
      return () => q.removeEventListener("change", changed);
    },
    () => window.matchMedia(MOUSE).matches,
    () => false,
  );

/**
 * A link for the menus and tab rows, where people click what they point at. With a mouse
 * the whole page, data included, loads as soon as the pointer reaches the link, so it is
 * usually there by the time of the click.
 *
 * Uses Next's dynamicOnHover option (next.config.ts), which is not in its published types
 * yet. If a later version drops it, links simply load on the click.
 */
export function QuickLink(props: ComponentProps<typeof Link>) {
  const loadOnHover = { unstable_dynamicOnHover: useHasMouse() };
  return <Link {...props} {...loadOnHover} />;
}
