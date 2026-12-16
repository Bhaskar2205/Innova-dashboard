"use client";

import { useActionState, useState } from "react";
import { login } from "./actions";

/** Username and password ("owner" with the dashboard password, or an admin's own). Enter or the gold button opens the dashboard. */
export function LoginForm({ from }: { from: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="from" value={from} />
      <label className="sr-only" htmlFor="username">
        Username
      </label>
      <div className="relative">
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
          <circle cx="12" cy="8.5" r="3.8" />
          <path d="M4.5 20.5c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
        </svg>
        <input
          id="username"
          className="h-[52px] w-full rounded-xl border border-[rgba(216,174,99,0.35)] bg-[rgba(255,248,235,0.05)] pl-12 pr-4 text-[15px] tracking-wide text-[#f7e8c4] outline-none backdrop-blur transition-[border-color,box-shadow] placeholder:text-[rgba(247,232,196,0.4)] focus:border-[#d8ae63] focus:shadow-[0_0_0_4px_rgba(216,174,99,0.15)]"
          type="text"
          name="username"
          placeholder="Username"
          required
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          aria-invalid={!!state?.error}
        />
      </div>
      <label className="sr-only" htmlFor="password">
        Password
      </label>
      <div className="group relative">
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
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
        <input
          id="password"
          className="h-[52px] w-full rounded-xl border border-[rgba(216,174,99,0.35)] bg-[rgba(255,248,235,0.05)] pl-12 pr-12 text-[15px] tracking-wide text-[#f7e8c4] outline-none backdrop-blur transition-[border-color,box-shadow] placeholder:text-[rgba(247,232,196,0.4)] focus:border-[#d8ae63] focus:shadow-[0_0_0_4px_rgba(216,174,99,0.15)]"
          type={show ? "text" : "password"}
          name="password"
          placeholder="Password"
          required
          autoComplete="current-password"
          aria-invalid={!!state?.error}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[rgba(247,232,196,0.55)] transition-colors hover:text-[#f7e8c4]"
          aria-label={show ? "Hide password" : "Show password"}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
            <circle cx="12" cy="12" r="2.8" />
            {show && <path d="M4 20 20 4" />}
          </svg>
        </button>
      </div>
      {state?.error && (
        <p className="text-center text-[13px] text-[#f0a49a]" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn-gold h-[50px] w-full justify-center text-[14px] tracking-[0.12em] uppercase" disabled={pending}>
        {pending ? "Opening…" : "Enter"}
      </button>
    </form>
  );
}
