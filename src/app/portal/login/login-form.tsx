"use client";

import { useActionState } from "react";
import { clientLogin } from "../actions";
import { LoginField, LoginButton } from "@/components/portal-login-fields";
import { RobotCheck } from "@/components/robot-check";

export function ClientLoginForm({ siteKey }: { siteKey: string }) {
  const [state, action, pending] = useActionState(clientLogin, undefined);
  return (
    <form action={action} className="space-y-3.5">
      <LoginField icon="user" name="loginId" label="Login ID" placeholder="Login ID" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus={!state?.loginId} defaultValue={state?.loginId} required />
      <LoginField icon="lock" name="password" label="Password" placeholder="Password" type="password" autoComplete="current-password" autoFocus={!!state?.loginId} required />
      <RobotCheck siteKey={siteKey} attempt={state} />
      {state?.error && (
        <p className="text-center text-[13px] text-[#f0a49a]" role="alert">
          {state.error}
        </p>
      )}
      <LoginButton pending={pending} label="Sign in" />
    </form>
  );
}
