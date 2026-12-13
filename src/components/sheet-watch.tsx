"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Only mention a check or a problem when the figures on the page are at least this old. */
const WORTH_SAYING_MS = 15 * 60_000;

/**
 * Asks the server to check this page's sheet copies with Google, and reloads the page's
 * figures in place if they changed. The page stays fully usable meanwhile. See LiveSheets.
 */
export function SheetWatch({ items, since, first }: { items: [string, string][]; since: number; first: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "done" | { problem: string }>("checking");
  const [old, setOld] = useState(false);
  const ask = JSON.stringify({ items, first });

  useEffect(() => {
    let here = true;
    (async () => {
      setOld(Date.now() - since > WORTH_SAYING_MS);
      setState("checking");
      try {
        const res = await fetch("/api/sheets", { method: "POST", headers: { "Content-Type": "application/json" }, body: ask });
        const r = (await res.json()) as { changed?: boolean; problem?: string };
        if (!here) return;
        if (r.changed) router.refresh();
        setState(r.problem !== undefined ? { problem: r.problem } : "done");
      } catch {
        // Offline, or the server is restarting: the copy on the page stays.
        if (here) setState("done");
      }
    })();
    return () => {
      here = false;
    };
  }, [ask, since, router]);

  if (!old || state === "done") return null;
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
