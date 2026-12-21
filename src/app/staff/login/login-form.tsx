"use client";

import { useActionState } from "react";
import { staffLogin } from "../actions";
import { LoginField, LoginButton } from "@/components/portal-login-fields";
import { RobotCheck } from "@/components/robot-check";

export function StaffLoginForm({ siteKey }: { siteKey: string }) {
  const [state, action, pending] = useActionState(staffLogin, undefined);
  return (
    <form action={action} className="space-y-3.5">
      <LoginField icon="user" name="name" label="Your name" placeholder="Your name · नाम" autoComplete="username" autoFocus={!state?.name} defaultValue={state?.name} required />
      <LoginField icon="lock" name="pin" label="PIN" placeholder="6-digit PIN · पिन" type="password" inputMode="numeric" maxLength={6} pattern="\d{6}" autoComplete="current-password" autoFocus={!!state?.name} required />
      <RobotCheck siteKey={siteKey} attempt={state} />
      {state?.error && (
        <p className="text-center text-[13px] text-[#f0a49a]" role="alert">
          {state.error}
        </p>
      )}
      <LoginButton pending={pending} />
    </form>
  );
}
