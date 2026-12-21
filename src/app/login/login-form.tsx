"use client";

import { useActionState, useState, type KeyboardEvent, type ReactNode } from "react";
import { RobotCheck } from "@/components/robot-check";
import { login } from "./actions";

const FIELD = "login-field h-[52px] w-full rounded-xl pl-12 text-[15px] tracking-wide";
const LABEL = "mb-2 block text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgba(247,232,196,0.6)]";

function FieldIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-gold-2"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Username and password ("owner" with the dashboard password, or an admin's own). Enter or the gold button opens the dashboard. */
export function LoginForm({ from, siteKey }: { from: string; siteKey: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const watchCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="from" value={from} />
      <div>
        <label className={LABEL} htmlFor="username">
          Username
        </label>
        <div className="relative">
          <FieldIcon>
            <circle cx="12" cy="8.5" r="3.8" />
            <path d="M4.5 20.5c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
          </FieldIcon>
          <input
            id="username"
            className={`${FIELD} pr-4`}
            type="text"
            name="username"
            placeholder="Your username"
            required
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            defaultValue={state?.username}
            aria-invalid={!!state?.error}
          />
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="password">
          Password
        </label>
        <div className="relative">
          <FieldIcon>
            <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
          </FieldIcon>
          <input
            id="password"
            className={`${FIELD} pr-12`}
            type={show ? "text" : "password"}
            name="password"
            placeholder="Your password"
            required
            autoComplete="current-password"
            aria-invalid={!!state?.error}
            aria-describedby={caps ? "caps-note" : undefined}
            onKeyDown={watchCaps}
            onKeyUp={watchCaps}
            onBlur={() => setCaps(false)}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[rgba(247,232,196,0.5)] transition-colors hover:text-[#f7e8c4]"
            aria-label={show ? "Hide password" : "Show password"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="2.8" />
              {show && <path d="M4 20 20 4" />}
            </svg>
          </button>
        </div>
        {caps && (
          <p id="caps-note" className="mt-2 flex items-center gap-1.5 text-[12px] text-[#f3d79c]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 4 4 12h4v6h8v-6h4z" />
            </svg>
            Caps Lock is on
          </p>
        )}
      </div>
      <RobotCheck siteKey={siteKey} attempt={state} />
      {state?.error && (
        <p className="flex items-center justify-center gap-2 rounded-xl border border-[rgba(240,164,154,0.3)] bg-[rgba(240,164,154,0.08)] px-3 py-2.5 text-center text-[13px] text-[#f0a49a]" role="alert">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-gold login-shine group h-[52px] w-full justify-center gap-2 text-[13.5px] font-semibold uppercase tracking-[0.16em] shadow-[0_14px_34px_-14px_rgba(216,174,99,0.85)]"
        disabled={pending}
      >
        {pending ? (
          <>
            <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M21 12a9 9 0 1 1-6.2-8.56" />
            </svg>
            Signing in…
          </>
        ) : (
          <>
            Sign in
            <svg className="transition-transform duration-300 group-hover:translate-x-1" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </>
        )}
      </button>
    </form>
  );
}
