"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SAVED_ANSWERS, type SavedAnswer } from "@/lib/agent-answers";
import { BrandMark, Icon } from "./icons";

/**
 * The agent button in the bottom right corner of the owner's dashboard. No AI is
 * connected yet: it says so, and offers ready questions with saved answers
 * (lib/agent-answers). Drawn by AgentForOwner, for the owner only.
 */
export function AgentChat() {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<SavedAnswer | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 md:bottom-6 md:right-6 print:hidden">
      {open && (
        <section
          id="agent-chat"
          aria-label="Innov Creaton Agent"
          className="max-h-[calc(100dvh-112px)] w-[min(330px,calc(100vw-32px))] overflow-y-auto rounded-2xl border border-border bg-surface shadow-lift"
        >
          <header className="onyx-panel flex items-center gap-3 px-4 py-3.5">
            <BrandMark size={32} />
            <div className="min-w-0 flex-1">
              <div className="text-[14.5px] font-semibold text-[#f7e8c4]">Innov Creaton Agent</div>
              <div className="flex items-center gap-1.5 text-[12px] text-[rgba(247,232,196,0.7)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#e0685c]" aria-hidden />
                Not connected
              </div>
            </div>
          </header>
          {shown ? (
            <div className="px-4 pb-5 pt-3">
              <button type="button" onClick={() => setShown(null)} className="-ml-1 flex cursor-pointer items-center gap-1 rounded-md px-1 py-1 text-[12.5px] text-ink-2 hover:text-ink">
                <Chevron back /> All questions
              </button>
              <h3 className="mt-2 font-display text-[20px] font-semibold leading-tight">{shown.q}</h3>
              <div className="mt-2.5 space-y-2 text-[14px] leading-relaxed text-ink-2">
                {shown.a.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <Link href={shown.link.href} onClick={() => setOpen(false)} className="btn btn-gold mt-4 w-full justify-center">
                Open {shown.link.label}
              </Link>
            </div>
          ) : (
            <>
              <div className="px-4 pb-3 pt-4">
                <h3 className="font-display text-[20px] font-semibold leading-tight">Welcome to Innov Creaton Agent</h3>
                <p className="mt-1 text-[12.5px] leading-snug text-critical-ink">Claude connection is not linked. Please re-link.</p>
              </div>
              <ul className="border-t border-line pb-1.5">
                {SAVED_ANSWERS.map((x) => (
                  <li key={x.q} className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => setShown(x)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-[14px] transition-colors hover:bg-surface-2">
                      <span className="text-gold">
                        <Icon name={x.icon} size={17} />
                      </span>
                      <span className="min-w-0 flex-1">{x.q}</span>
                      <span className="text-ink-3">
                        <Chevron />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      <button
        ref={button}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setShown(null);
        }}
        aria-expanded={open}
        aria-controls={open ? "agent-chat" : undefined}
        aria-label={open ? "Close Innov Creaton Agent" : "Open Innov Creaton Agent"}
        className="btn-gold grid h-14 w-14 cursor-pointer place-items-center rounded-full shadow-lift"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {open ? (
            <path d="M6 6l12 12M18 6 6 18" />
          ) : (
            <>
              <path d="M12 3.2v2.6" />
              <circle cx="12" cy="2.8" r="0.9" fill="currentColor" stroke="none" />
              <rect x="4.5" y="5.8" width="15" height="11" rx="3.6" />
              <path d="M9 16.8v3.4l4-3.4M2.4 10v3M21.6 10v3M9.6 13.6c1.4 1 3.4 1 4.8 0" />
              <circle cx="9.2" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
              <circle cx="14.8" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

function Chevron({ back = false }: { back?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
