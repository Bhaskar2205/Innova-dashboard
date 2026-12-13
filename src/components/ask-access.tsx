"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { requestAccess } from "@/app/staff/actions";

/**
 * The button on a locked tab. While a request waits, the page checks every 15 seconds
 * (only when it is on screen), so the tab opens by itself soon after the owner allows it.
 */
export function AskForAccess({ what, state }: { what: string; state: "none" | "waiting" | "declined" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  useEffect(() => {
    if (state !== "waiting") return;
    const check = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(check, 15_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [state, router]);

  if (state === "waiting") {
    return (
      <p role="status" className="rounded-2xl border border-[rgba(10,172,35,0.3)] bg-[rgba(10,172,35,0.07)] px-4 py-3.5 text-[14px] text-good-ink">
        ✓ Request sent. Waiting for the owner.
        <span className="mt-0.5 block text-[13px]">रिक्वेस्ट भेज दी है। मालिक के जवाब का इंतज़ार है।</span>
      </p>
    );
  }
  return (
    <>
      {state === "declined" && <p className="mb-3 text-[13.5px] text-ink-2">The owner said not now. You can ask again if you still need it.</p>}
      <button
        type="button"
        className="btn btn-gold h-12 w-full justify-center text-[15px]"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await requestAccess(what).catch(() => ({ error: "Could not send. Check the internet and try again." }));
            setError(res?.error ?? "");
          })
        }
      >
        {pending ? "Sending…" : state === "declined" ? "Ask again · फिर से मांगें" : "Request access · एक्सेस मांगें"}
      </button>
      {error && <p className="mt-2 text-[13px] text-critical-ink">{error}</p>}
    </>
  );
}
