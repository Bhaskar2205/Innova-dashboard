"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * In a staff member's menu. Tabs opened in the last minute show at once from the browser,
 * so each tap on a link also asks whether the owner changed this person's access
 * meanwhile; if so the page is loaded again, which locks or opens it, and updates the
 * menu. The pages themselves always check on the server: this only keeps an already
 * opened one from lingering.
 */
export function AccessWatch({ access }: { access: string }) {
  const router = useRouter();
  useEffect(() => {
    let here = true;
    const check = () =>
      fetch("/api/access", { cache: "no-store" })
        .then((r) => r.json())
        .then((r: { access?: string }) => {
          if (here && r.access !== undefined && r.access !== access) router.refresh();
        })
        .catch(() => undefined);
    const tapped = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a[href]")) void check();
    };
    const back = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("click", tapped, true);
    document.addEventListener("visibilitychange", back);
    return () => {
      here = false;
      document.removeEventListener("click", tapped, true);
      document.removeEventListener("visibilitychange", back);
    };
  }, [access, router]);
  return null;
}
