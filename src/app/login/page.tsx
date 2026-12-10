import { lockedUntilPasswordSet } from "@/lib/auth";
import { BrandMark } from "@/components/icons";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { from } = await searchParams;
  return (
    <div className="mx-auto mt-10 max-w-sm md:mt-20">
      <div className="mb-6 flex flex-col items-center text-center">
        <BrandMark size={52} />
        <h1 className="font-display mt-4 text-[28px] font-semibold leading-tight">Innov Creaton</h1>
        <p className="mt-1 text-[13.5px] text-ink-2">Production dashboard · Jaipur</p>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        {lockedUntilPasswordSet() ? (
          <div className="space-y-2 text-sm text-ink-2">
            <p className="font-medium text-ink">Set a password to open the dashboard.</p>
            <p>The dashboard shows job workers&apos; phone numbers and payments, so online it stays locked until it has a password.</p>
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
    </div>
  );
}
