"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Only mention a check or a problem when the figures on the page are at least this old. */
const WORTH_SAYING_MS = 15 * 60_000;

/** Someone is typing or choosing in a box: new figures wait for the next check, so nothing jumps under them. */
function busyTyping() {
  const a = document.activeElement;
  return !!a && a instanceof HTMLElement && (a.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(a.tagName));
}

/**
 * Asks the server to check this page's sheet copies with Google, and reloads the page's
 * figures in place if they changed. The page stays fully usable meanwhile. See LiveSheets.
 * While the page is open and on screen, it checks again every `every` ms (and when the
 * person comes back to the tab after that long), so a change in Google Sheets shows up
 * without pressing Refresh.
 */
export function SheetWatch({ items, old, since, first, every }: { items: [string, string][]; old: string[]; since: number; first: boolean; every: number }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "done" | { problem: string }>("checking");
  const [stale, setStale] = useState(false);
  const ask = JSON.stringify({ items, old, first, every });

  useEffect(() => {
    let here = true;
    let busy = false;
    let lastCheck = Date.now();
    const { items, old, first, every } = JSON.parse(ask) as { items: [string, string][]; old: string[]; first: boolean; every: number };

    const check = async (again: boolean) => {
      if (busy) return;
      busy = true;
      lastCheck = Date.now();
      // On opening: only the old copies (and the waited-for one). Later: everything on the page.
      const body = again ? { items, every } : { items: items.filter(([name]) => old.includes(name)), first };
      try {
        const res = await fetch("/api/sheets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const r = (await res.json()) as { changed?: boolean; problem?: string };
        if (!here) return;
        if (r.changed && !busyTyping()) router.refresh();
        if (!again) setState(r.problem !== undefined ? { problem: r.problem } : "done");
      } catch {
        // Offline, or the server is restarting: the copy on the page stays.
        if (here && !again) setState("done");
      } finally {
        busy = false;
      }
    };

    void (async () => {
      setStale(Date.now() - since > WORTH_SAYING_MS);
      if (!old.length && !first) return setState("done");
      setState("checking");
      await check(false);
    })();

    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck >= every) void check(true);
    };
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      here = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ask, since, router]);

  if (!stale || state === "done") return null;
  const when = new Date(since).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  const problem = typeof state === "object" ? state.problem : null;
  return (
    <div role="status" className="fixed bottom-20 left-1/2 md:bottom-4 z-40 w-max max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-2xl border border-border bg-surface px-4 py-2 text-[12.5px] text-ink-2 shadow-lift">
      {problem !== null ? (
        <>
          <span className="font-medium text-critical-ink">Google Sheets could not be checked.</span> Showing the copy from {when}. {problem}
        </>
      ) : (
        <>
          <span className="mr-2 inline-block h-2 w-2 animate-ping rounded-full bg-gold align-middle" aria-hidden />
          Showing figures from {when}. Checking Google Sheets…
        </>
      )}
    </div>
  );
}
