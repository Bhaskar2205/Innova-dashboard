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
    <div className="onyx-panel fixed inset-0 z-50 overflow-y-auto">
      <div className="jaali pointer-events-none absolute inset-0 opacity-[0.1]" aria-hidden />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(216,174,99,0.35), transparent 65%)" }}
        aria-hidden
      />
      <main className="relative grid min-h-full place-items-center px-4 py-10">
        <div className="w-full max-w-[360px]">
          <div className="mb-9 flex flex-col items-center text-center">
            <BrandMark size={64} />
            <h1 className="font-display text-gold-leaf mt-6 whitespace-nowrap text-[32px] font-semibold uppercase leading-none tracking-[0.16em] sm:text-[36px]">
              Innov Creaton
            </h1>
            <div className="mt-3.5 flex items-center gap-2.5 text-[10.5px] font-medium uppercase tracking-[0.32em] text-onyx-ink-2">
              <Lozenge size={5} className="text-gold-2" />
              Fine jewellery · Jaipur
              <Lozenge size={5} className="text-gold-2" />
            </div>
          </div>
          {lockedUntilPasswordSet() ? (
            <div className="space-y-2 rounded-2xl border border-[rgba(216,174,99,0.3)] bg-[rgba(255,248,235,0.04)] p-6 text-sm text-onyx-ink-2 backdrop-blur">
              <p className="font-medium text-[#f7e8c4]">Set a password to open the dashboard.</p>
              <p>The dashboard shows job workers&apos; phone numbers and payments, so online it stays locked until it has a password.</p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  In Vercel, open this project&apos;s <strong>Settings → Environment Variables</strong>.
                </li>
                <li>
                  Add <code className="rounded bg-[rgba(255,255,255,0.08)] px-1">DASHBOARD_PASSWORD</code> with a password of your choice.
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
          <p className="mt-10 text-center text-[10px] uppercase tracking-[0.3em] text-[rgba(247,232,196,0.35)]">Production dashboard</p>
        </div>
      </main>
    </div>
  );
}
