"use client";

import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm({ from }: { from: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="from" value={from} />
      <label className="field">
        Password
        <input className="input" type="password" name="password" required autoFocus autoComplete="current-password" />
      </label>
      {state?.error && <p className="text-sm text-critical-ink">{state.error}</p>}
      <button type="submit" className="btn btn-primary w-full justify-center" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
