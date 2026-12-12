import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "./icons";

/** Top bar and page frame for the staff portal (phone-first). */
export function StaffShell({ name, title, hint, back = true, signOut, children }: { name: string; title?: string; hint?: string; back?: boolean; signOut: () => Promise<void>; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="onyx-panel sticky top-0 z-30 border-b border-[rgba(216,174,99,0.25)]">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <Link href="/staff" className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={30} />
            <div className="leading-tight">
              <div className="font-display text-gold-leaf text-[15px] font-semibold uppercase tracking-[0.1em]">Innov Creaton</div>
              <div className="text-[9.5px] uppercase tracking-[0.2em] text-onyx-ink-2">Staff portal</div>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-2 text-[13px] text-[#f7e8c4]">
            <span className="max-w-[110px] truncate">{name}</span>
            <form action={signOut}>
              <button type="submit" className="rounded-lg border border-[rgba(216,174,99,0.35)] px-2.5 py-1 text-[12px] text-onyx-ink-2 hover:text-[#f7e8c4]">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="rise mx-auto max-w-xl px-4 pb-16 pt-5">
        {back && (
          <Link href="/staff" className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent">
            ← Home · होम
          </Link>
        )}
        {title && <h1 className="font-display text-[30px] font-semibold leading-tight">{title}</h1>}
        {hint && <p className="mb-4 mt-1 text-[13.5px] text-ink-2">{hint}</p>}
        {children}
      </main>
    </div>
  );
}

/** Shown on a staff page the owner has not given this person. */
export function NoAccess({ what }: { what: string }) {
  return (
    <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[14px] text-ink-2">
      You don&apos;t have access to {what}. Ask the owner if you need it.
      <br />
      <Link href="/staff" className="mt-2 inline-block font-medium text-accent">
        ← Home · होम
      </Link>
    </p>
  );
}

/** Top bar and page frame for the client portal. */
export function ClientShell({ name, signOut, children }: { name: string; signOut: () => Promise<void>; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="onyx-panel sticky top-0 z-30 border-b border-[rgba(216,174,99,0.25)]">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-3 px-4 py-3 md:px-8">
          <Link href="/portal" className="flex items-center gap-3">
            <BrandMark size={34} />
            <div className="leading-tight">
              <div className="font-display text-gold-leaf text-[17px] font-semibold uppercase tracking-[0.12em]">Innov Creaton</div>
              <div className="text-[9.5px] uppercase tracking-[0.22em] text-onyx-ink-2">Client portal · {name}</div>
            </div>
          </Link>
          <nav className="ml-auto flex items-center gap-2 text-[13px]">
            <Link href="/portal" className="rounded-lg px-3 py-1.5 text-onyx-ink-2 hover:text-[#f7e8c4]">
              Overview
            </Link>
            <Link href="/portal/new" className="btn btn-gold btn-sm">
              New request
            </Link>
            <form action={signOut}>
              <button type="submit" className="rounded-lg px-3 py-1.5 text-onyx-ink-2 hover:text-[#f7e8c4]">
                Sign out
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="rise mx-auto max-w-[1120px] px-4 pb-16 pt-6 md:px-8 md:pt-8">{children}</main>
      <footer className="mx-auto max-w-[1120px] px-4 pb-8 text-center text-[11px] uppercase tracking-[0.2em] text-ink-3 md:px-8">Innov Creaton · Fine jewellery · Jaipur</footer>
    </div>
  );
}
