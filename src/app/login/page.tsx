import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { lockedUntilPasswordSet } from "@/lib/auth";
import { robotCheckKey } from "@/lib/recaptcha";
import { BrandMark, Icon } from "@/components/icons";
import { Lozenge } from "@/components/jewel";
import { GemArt } from "./gem-art";
import { LoginForm } from "./login-form";

/** Reads ?from= inside its own Suspense boundary so the page itself shows at once. */
async function FormWithReturnPath({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { from } = await searchParams;
  return <LoginForm from={typeof from === "string" ? from : "/"} siteKey={robotCheckKey()} />;
}

/** Gold dust rising slowly in the background (fixed spots, so server and browser agree). */
const DUST = [
  { l: 8, t: 78, s: 2, d: 0, t2: 14 },
  { l: 17, t: 40, s: 1.5, d: 3, t2: 18 },
  { l: 26, t: 88, s: 2.5, d: 6, t2: 16 },
  { l: 34, t: 60, s: 1.5, d: 1.5, t2: 20 },
  { l: 43, t: 92, s: 2, d: 8, t2: 15 },
  { l: 52, t: 30, s: 1.5, d: 4.5, t2: 19 },
  { l: 61, t: 70, s: 2, d: 2, t2: 17 },
  { l: 69, t: 95, s: 1.5, d: 7, t2: 21 },
  { l: 77, t: 52, s: 2.5, d: 5, t2: 16 },
  { l: 85, t: 84, s: 1.5, d: 9, t2: 18 },
  { l: 92, t: 36, s: 2, d: 2.5, t2: 22 },
  { l: 96, t: 66, s: 1.5, d: 6.5, t2: 15 },
];

/** Trust tags under the sign-in card. With Google's robot check on, the Google tag names that. */
const trustTags = (): { label: string; path: ReactNode }[] => [
  {
    label: robotCheckKey() ? "Protected by Google reCAPTCHA" : "Protected by Google Cloud Armor",
    path: (
      <>
        <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" />
        <path d="m9 12 2.2 2.2L15.5 10" />
      </>
    ),
  },
  {
    label: "AWS Security",
    path: (
      <>
        <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 7.97" />
        <rect x="9.5" y="13" width="5" height="5.5" rx="1" />
        <path d="M10.5 13v-1.2a1.5 1.5 0 0 1 3 0V13" />
      </>
    ),
  },
  {
    label: "Claude AI Bot",
    path: (
      <>
        <path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z" />
        <path d="M18.5 15.5c.25 1.6 1 2.35 2.5 2.5-1.5.25-2.25 1-2.5 2.5-.25-1.5-1-2.25-2.5-2.5 1.5-.15 2.25-.9 2.5-2.5Z" />
      </>
    ),
  },
];

const FEATURES = [
  { icon: "grid", text: "Live from Google Sheets" },
  { icon: "team", text: "Staff & client portals" },
  { icon: "lock", text: "Private sign-in" },
];

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="login-bg fixed inset-0 z-50 overflow-y-auto text-[#f7e8c4]">
      {/* backdrop: jaali lattice fading in from the corners, gold dust */}
      <div
        className="jaali pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ maskImage: "radial-gradient(ellipse at 30% 40%, transparent 30%, black 85%)", WebkitMaskImage: "radial-gradient(ellipse at 30% 40%, transparent 30%, black 85%)" }}
        aria-hidden
      />
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {DUST.map((p, i) => (
          <span
            key={i}
            className="login-dust absolute rounded-full bg-[#f3d79c]"
            style={{ left: `${p.l}%`, top: `${p.t}%`, width: p.s, height: p.s, boxShadow: "0 0 6px 1px rgba(243,215,156,0.6)", animationDuration: `${p.t2}s`, animationDelay: `${p.d}s` }}
          />
        ))}
      </div>

      <div className="relative grid min-h-full lg:grid-cols-[1.1fr_1fr]">
        {/* the showcase (computers) */}
        <section className="relative hidden flex-col justify-center px-14 py-12 lg:flex xl:px-24 [@media(max-height:800px)]:py-8">
          <GemArt id="gem-lg" className="login-up -ml-6 w-[300px] xl:w-[340px] [@media(max-height:800px)]:w-[210px]" />
          <div className="login-up mt-6 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.34em] text-gold-2" style={{ animationDelay: "0.5s" }}>
            <Lozenge size={6} />
            Fine jewellery · Jaipur
          </div>
          <h2 className="login-up mt-4 font-display text-[56px] font-semibold leading-[1.02] text-[#f7ecd6] xl:text-[66px] [@media(max-height:800px)]:text-[48px]" style={{ animationDelay: "0.65s" }}>
            Every piece,
            <br />
            <span className="text-gold-leaf italic">from sample</span>
            <br />
            to shipment.
          </h2>
          <p className="login-up mt-5 max-w-[440px] text-[15px] leading-relaxed text-onyx-ink-2" style={{ animationDelay: "0.8s" }}>
            Sampling, silver and brass batches, job work, stock and orders, together in one place.
          </p>
          <ul className="login-up mt-8 flex flex-wrap [@media(max-height:800px)]:mt-6 gap-x-7 gap-y-3 text-[12.5px] text-onyx-ink-2" style={{ animationDelay: "0.95s" }}>
            {FEATURES.map((f) => (
              <li key={f.text} className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full border border-[rgba(216,174,99,0.3)] text-gold-2">
                  <Icon name={f.icon} size={14} />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
          <div className="absolute bottom-[12%] right-0 top-[12%] w-px bg-[linear-gradient(180deg,transparent,var(--gold-2)_30%,var(--gold-2)_70%,transparent)] opacity-30" aria-hidden />
        </section>

        {/* the sign-in card */}
        <main className="flex min-w-0 flex-col items-center justify-center px-4 py-10 sm:px-8 [@media(max-height:800px)]:py-6">
          <GemArt id="gem-sm" className="login-up -mb-4 w-[150px] lg:hidden" />
          <div className="login-card login-up relative w-full max-w-[410px] rounded-[26px] px-6 pb-7 pt-8 sm:px-9 [@media(max-height:800px)]:pb-5 [@media(max-height:800px)]:pt-6" style={{ animationDelay: "0.2s" }}>
            <div className="hairline-gold absolute inset-x-10 top-0 h-px opacity-70" aria-hidden />
            <div className="flex flex-col items-center text-center">
              <div className="rounded-[16px] shadow-[0_10px_30px_-10px_rgba(216,174,99,0.7)]">
                <BrandMark size={52} />
              </div>
              <h1 className="mt-4 whitespace-nowrap font-display text-[24px] min-[390px]:text-[28px] font-semibold uppercase leading-none tracking-[0.16em] text-gold-leaf">Innov Creaton</h1>
              <div className="mt-3 flex w-full items-center gap-3" aria-hidden>
                <span className="h-px flex-1 bg-[linear-gradient(90deg,transparent,rgba(216,174,99,0.5))]" />
                <Lozenge size={6} className="text-gold-2" />
                <span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(216,174,99,0.5),transparent)]" />
              </div>
              <p className="mt-4 font-display text-[24px] font-medium leading-tight text-[#f7ecd6]">Welcome back</p>
              <p className="mt-1 text-[13px] text-onyx-ink-2">Sign in to your production dashboard</p>
            </div>

            <div className="mt-7 [@media(max-height:800px)]:mt-5">
              {lockedUntilPasswordSet() ? (
                <div className="space-y-2 rounded-2xl border border-[rgba(216,174,99,0.3)] bg-[rgba(255,248,235,0.04)] p-5 text-sm text-onyx-ink-2">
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
                <Suspense fallback={<LoginForm from="/" siteKey={robotCheckKey()} />}>
                  <FormWithReturnPath searchParams={searchParams} />
                </Suspense>
              )}
            </div>

            <div className="mt-6 flex items-center justify-center gap-2 border-t border-[rgba(216,174,99,0.14)] pt-5 text-[12.5px] text-onyx-ink-2">
              <span>Not an owner?</span>
              <Link href="/staff/login" className="font-medium text-gold-2 underline-offset-4 hover:text-[#f3d79c] hover:underline">
                Staff sign-in
              </Link>
              <span aria-hidden className="text-[rgba(216,174,99,0.4)]">
                ·
              </span>
              <Link href="/portal/login" className="font-medium text-gold-2 underline-offset-4 hover:text-[#f3d79c] hover:underline">
                Client sign-in
              </Link>
            </div>
          </div>
          <ul className="login-up mt-6 flex max-w-[540px] flex-wrap justify-center gap-2 [@media(max-height:800px)]:mt-4" style={{ animationDelay: "0.55s" }} aria-label="Security">
            {trustTags().map((t) => (
              <li
                key={t.label}
                className="flex items-center gap-1.5 rounded-full border border-[rgba(216,174,99,0.28)] bg-[rgba(255,248,235,0.04)] px-3 py-1.5 text-[11.5px] font-medium text-[#ecdcb8] backdrop-blur"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="text-gold-2" aria-hidden>
                  {t.path}
                </svg>
                {t.label}
              </li>
            ))}
          </ul>
          <p className="login-up mt-5 flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-[rgba(247,232,196,0.4)]" style={{ animationDelay: "0.7s" }}>
            <Icon name="lock" size={12} />
            Encrypted sign-in · Production dashboard
          </p>
        </main>
      </div>
    </div>
  );
}
