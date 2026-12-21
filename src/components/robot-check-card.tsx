import type { ReactNode } from "react";
import type { RobotCheckStatus } from "@/lib/recaptcha";
import { CopyButton } from "./client";
import { Card, StatusPill } from "./ui";

const SHOWN: Record<RobotCheckStatus, { tone: "good" | "warning" | "critical"; pill: string; text: ReactNode }> = {
  off: { tone: "warning", pill: "Off", text: "The sign-in pages use passwords and try limits only." },
  half: { tone: "critical", pill: "Not working", text: "Only one of the two keys is set. Add the other one in Vercel and redeploy." },
  on: { tone: "good", pill: "On", text: "Google checks every sign-in on the owner, staff and client pages." },
  waiting: {
    tone: "warning",
    pill: "One step left",
    text: "The keys are in. Sign in once in a private window with the box ticked: as soon as Google confirms that tick, the check is on for everyone. If this still says “One step left” after that, a key or the domain is wrong; nobody is locked out meanwhile.",
  },
};

/** Data & setup: whether Google's "I'm not a robot" check guards the sign-in pages, and how to turn it on. */
export function RobotCheckCard({ status, addresses }: { status: RobotCheckStatus; addresses: string[] }) {
  const s = SHOWN[status];
  return (
    <Card id="robot-check" className="mt-5 scroll-mt-6" title="Google check on sign-in" subtitle="Google reCAPTCHA (“I'm not a robot”) stops programs from guessing passwords and PINs.">
      <p className="flex items-start gap-3 text-[13.5px] text-ink-2">
        <StatusPill tone={s.tone}>{s.pill}</StatusPill>
        <span>{s.text}</span>
      </p>
      {status !== "on" && (
        <details className="mt-4 border-t border-line pt-4 text-[13.5px]" open={status === "off"}>
          <summary className="cursor-pointer font-medium text-accent">How to turn it on (about 5 minutes, free up to 10,000 sign-ins a month)</summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink-2">
            <li>
              Open{" "}
              <a className="underline" href="https://www.google.com/recaptcha/admin/create" target="_blank" rel="noreferrer">
                Google reCAPTCHA ↗
              </a>{" "}
              and sign in with your Google account. Type any label, for example “Dashboard”.
            </li>
            <li>
              For the type choose <strong>Challenge (v2)</strong>, then <strong>“I&apos;m not a robot” tick box</strong>. The score type (v3) will not work here.
            </li>
            <li>
              Under domains, add:
              {addresses.map((a) => (
                <span key={a} className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="break-all rounded bg-surface-2 px-1">{a}</code>
                  <CopyButton text={a} />
                </span>
              ))}
            </li>
            <li>
              Submit. Google shows two keys. In Vercel, open <strong>Settings → Environment Variables</strong> and add the site key as{" "}
              <code className="rounded bg-surface-2 px-1">RECAPTCHA_SITE_KEY</code> and the secret key as <code className="rounded bg-surface-2 px-1">RECAPTCHA_SECRET_KEY</code>. Save and{" "}
              <strong>Redeploy</strong>.
            </li>
            <li>Sign in once in a private window, with the box ticked. This card then says “On”. To turn the check off again, delete both keys in Vercel and redeploy.</li>
          </ol>
          <p className="mt-3 text-ink-2">The secret key works like a password: paste it only in Vercel, never in a chat.</p>
        </details>
      )}
    </Card>
  );
}
