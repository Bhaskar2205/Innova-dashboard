"use client";

import { useActionState, useState } from "react";
import { unlockSuper } from "@/app/super-admin-actions";
import { Icon } from "./icons";

/** The Super admin page's lock: the super admin password opens it for 30 minutes. */
export function SuperLock() {
  const [state, action, pending] = useActionState(unlockSuper, undefined);
  const [show, setShow] = useState(false);
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <form action={action} className="w-full max-w-[380px] rounded-2xl border border-border bg-surface p-6 text-center shadow-card">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gold/15 text-gold">
          <Icon name="lock" size={22} />
        </div>
        <h1 className="mt-4 font-display text-[26px] font-semibold leading-tight">Super admin</h1>
        <p className="mt-1 text-[13.5px] text-ink-2">Enter the super admin password to add and manage admins.</p>
        <label className="sr-only" htmlFor="super-password">
          Super admin password
        </label>
        <div className="relative mt-5">
          <input
            id="super-password"
            className="input h-11 w-full pr-11"
            type={show ? "text" : "password"}
            name="password"
            placeholder="Super admin password"
            required
            autoFocus
            autoComplete="off"
            aria-invalid={!!state?.error}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:text-ink"
            aria-label={show ? "Hide password" : "Show password"}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="2.8" />
              {show && <path d="M4 20 20 4" />}
            </svg>
          </button>
        </div>
        {state?.error && (
          <p className="mt-3 text-[13px] text-critical-ink" role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" className="btn btn-gold mt-4 h-11 w-full justify-center" disabled={pending}>
          {pending ? "Opening…" : "Open"}
        </button>
      </form>
    </div>
  );
}
