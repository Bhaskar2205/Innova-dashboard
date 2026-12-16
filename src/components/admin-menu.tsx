"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/login/actions";
import { Icon } from "./icons";

/**
 * The ⋮ menu for the owner and admins: who is signed in, Super admin (opens with the
 * super admin password) and Sign out. Top right on a computer; in the top bar on a phone.
 */
export function AdminMenu({ name, dark = false, signOut = true }: { name: string; dark?: boolean; signOut?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="More"
        className={`grid h-8 w-8 cursor-pointer place-items-center rounded-lg transition-colors ${
          dark ? "border border-[rgba(216,174,99,0.35)] text-gold-1 hover:bg-[rgba(216,174,99,0.12)]" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
        }`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="fixed right-3 top-[60px] z-50 w-60 overflow-hidden rounded-xl border border-border bg-surface text-ink shadow-lift md:absolute md:right-0 md:top-full md:mt-2">
          <div className="border-b border-line px-4 py-3 text-[12px] text-ink-2">
            Signed in as <span className="font-medium text-ink">{name}</span>
          </div>
          <Link role="menuitem" href="/super-admin" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 text-[14px] hover:bg-surface-2">
            <span className="text-gold">
              <Icon name="key" size={17} />
            </span>
            Super admin
          </Link>
          {signOut && (
            <form action={logout} className="border-t border-line">
              <button type="submit" role="menuitem" className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-[14px] hover:bg-surface-2">
                <span className="text-ink-3">
                  <Icon name="logout" size={17} />
                </span>
                Sign out
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
