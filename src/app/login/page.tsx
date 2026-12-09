import { lockedUntilPasswordSet } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { from } = await searchParams;
  return (
    <div className="mx-auto mt-16 max-w-sm rounded-xl border border-border bg-surface p-6">
      <div className="mb-5 flex items-center gap-2.5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-accent-soft text-[13px] font-bold text-accent">IC</div>
        <div>
          <h1 className="text-lg font-semibold leading-tight">Innov Creation</h1>
          <p className="text-[13px] text-ink-2">Sign in to the production dashboard</p>
        </div>
      </div>
      {lockedUntilPasswordSet() ? (
        <div className="space-y-2 text-sm text-ink-2">
          <p className="font-medium text-ink">Set a password to open the dashboard.</p>
          <p>
            The dashboard shows job workers&apos; phone numbers and payments, so online it stays locked until it has a password.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              In Vercel, open this project&apos;s <strong>Settings → Environment Variables</strong>.
            </li>
            <li>
              Add <code className="rounded bg-surface-2 px-1">DASHBOARD_PASSWORD</code> with a password of your choice.
            </li>
            <li>
              Go to <strong>Deployments</strong>, open the menu on the latest one and choose <strong>Redeploy</strong>.
            </li>
          </ol>
        </div>
      ) : (
        <LoginForm from={typeof from === "string" ? from : "/"} />
      )}
    </div>
  );
}
