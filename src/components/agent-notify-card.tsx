import { sendTestEmail } from "@/app/actions";
import type { EmailStatus } from "@/lib/notify";
import { ActionButton } from "./client";
import { Card, StatusPill } from "./ui";

const code = "rounded bg-surface-2 px-1";

/** Data & setup: the agent's Claude key, voice, and "task done" emails, with how to switch emails on. */
export function AgentNotifyCard({ claude, email, sendingTo }: { claude: boolean; email: EmailStatus; sendingTo: string[] }) {
  return (
    <Card
      id="agent"
      className="mt-5 scroll-mt-6"
      title="Agent: voice and task-done emails"
      subtitle="The gold button at the bottom right does any task you type or say, reads its answer aloud, and tells you when a task is done."
    >
      <ul className="space-y-3 text-[13.5px] text-ink-2">
        <li className="flex items-start gap-3">
          <StatusPill tone={claude ? "good" : "critical"}>{claude ? "Linked" : "Not linked"}</StatusPill>
          <span>
            <strong className="text-ink">Claude:</strong>{" "}
            {claude ? (
              "the agent is connected and can do tasks."
            ) : (
              <>
                add the key from the Claude Console as <code className={code}>ANTHROPIC_API_KEY</code> in Vercel (Settings → Environment Variables), then Redeploy.
              </>
            )}
          </span>
        </li>
        <li className="flex items-start gap-3">
          <StatusPill tone="good">Ready</StatusPill>
          <span>
            <strong className="text-ink">Voice:</strong> in Chrome or Safari, open the agent and tap <strong>Talk</strong> (or the microphone next to Send). Allow the microphone the first time. Choose
            EN or हिं for the language you speak; replies in Hindi are read in a Hindi voice. <strong>Speak</strong> turns reading aloud on or off, and <strong>Alerts</strong> shows a Mac
            notification when a task finishes while the tab is in the background.
          </span>
        </li>
        <li className="flex items-start gap-3">
          <StatusPill tone={email === "on" ? "good" : email === "half" ? "critical" : "warning"}>{email === "on" ? "On" : email === "half" ? "Not working" : "Off"}</StatusPill>
          <span>
            <strong className="text-ink">Task-done emails:</strong>{" "}
            {email === "on"
              ? `after each task the agent finishes, an email goes to ${sendingTo.join(", ")} with what was asked and what was done.`
              : email === "half"
                ? "only one of RESEND_API_KEY and NOTIFY_EMAIL is set (or the email address isn't valid). Add both in Vercel and redeploy."
                : "switch them on below to get an email every time the agent finishes a task."}
          </span>
        </li>
      </ul>
      {email === "on" && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <ActionButton action={sendTestEmail}>Send a test email</ActionButton>
        </div>
      )}
      {email !== "on" && (
        <details className="mt-4 border-t border-line pt-4 text-[13.5px]" open={email === "half"}>
          <summary className="cursor-pointer font-medium text-accent">How to switch on task-done emails (about 5 minutes, free up to 100 emails a day)</summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink-2">
            <li>
              Open{" "}
              <a className="underline" href="https://resend.com/signup" target="_blank" rel="noreferrer">
                resend.com ↗
              </a>{" "}
              and sign up with the email address that should get the emails (for example with <strong>Continue with Google</strong>).
            </li>
            <li>
              In Resend, open <strong>API Keys</strong> → <strong>Create API Key</strong>. Name it “Dashboard”, choose <strong>Sending access</strong>, and click <strong>Add</strong>. Copy the key
              (it starts with <code className={code}>re_</code> and is shown only once).
            </li>
            <li>
              In Vercel, open <strong>Settings → Environment Variables</strong> and add <code className={code}>RESEND_API_KEY</code> = the key, and <code className={code}>NOTIFY_EMAIL</code> = the email
              address you signed up with. Save and <strong>Redeploy</strong>.
            </li>
            <li>Come back here and press “Send a test email”.</li>
          </ol>
          <p className="mt-3 text-ink-2">
            Without a web address (domain) of your own added in Resend, Resend only delivers to the address the Resend account was made with. The key works like a password: paste it only in Vercel,
            never in a chat.
          </p>
        </details>
      )}
    </Card>
  );
}
