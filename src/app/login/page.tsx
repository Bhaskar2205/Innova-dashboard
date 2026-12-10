import { Suspense } from "react";
import { lockedUntilPasswordSet } from "@/lib/auth";
import { BrandMark } from "@/components/icons";
import { Lozenge } from "@/components/jewel";
import { LoginForm } from "./login-form";

/** Reads ?from= inside its own Suspense boundary so the page itself shows at once. */
async function FormWithReturnPath({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { from } = await searchParams;
  return <LoginForm from={typeof from === "string" ? from : "/"} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <div className="onyx-panel fixed inset-0" aria-hidden>
        <div className="jaali absolute inset-0 opacity-[0.12]" />
      </div>
      <div className="relative mx-auto mt-6 max-w-sm md:mt-16">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark size={58} />
          <h1 className="font-display text-gold-leaf mt-5 text-[34px] font-semibold uppercase leading-none tracking-[0.14em]">Innov Creaton</h1>
          <div className="mt-3 flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.3em] text-onyx-ink-2">
            <Lozenge size={5} className="text-gold-2" />
            Fine jewellery · Jaipur
            <Lozenge size={5} className="text-gold-2" />
          </div>
        </div>
        <div className="rounded-2xl border border-[rgba(216,174,99,0.35)] bg-surface p-6 shadow-lift">
          <p className="mb-4 text-center text-[13px] text-ink-2">Sign in to the production dashboard</p>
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
            <Suspense fallback={<LoginForm from="/" />}>
              <FormWithReturnPath searchParams={searchParams} />
            </Suspense>
          )}
        </div>
      </div>
    </>
  );
}
