import { Suspense } from "react";
import { Nav } from "@/components/nav";
import { StatusIcon } from "@/components/ui";
import { passwordEnabled } from "@/lib/auth";
import { getDb, storageMode } from "@/lib/db";
import { staffPages } from "@/lib/staff-access";
import { viewer } from "@/lib/viewer";

/** The menu for whoever is signed in: everything for the owner, only their pages for staff. */
async function SideNav() {
  const v = await viewer();
  const sources = v ? (await getDb()).sources : [];
  const sheets = sources
    .filter((s) => v?.role === "owner" || (v?.role === "staff" && v.me.sheets?.[s.id]))
    .map((s) => ({ href: `/sheets/${s.id}`, label: s.label }));
  if (v?.role === "staff") return <Nav signOut staff={{ name: v.me.name, hrefs: staffPages(v.areas).map((a) => a.href) }} sheets={sheets} />;
  return <Nav signOut={passwordEnabled()} sheets={sheets} />;
}

/** The owner's dashboard: dark sidebar on the left, pages on the right. Staff see the pages they were given. */
export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Suspense fallback={<Nav signOut={false} staff={{ name: "", hrefs: [] }} />}>
        <SideNav />
      </Suspense>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-9">
        <div className="rise mx-auto max-w-[1280px]">
          {storageMode() === "temporary" && (
            <div role="status" className="mb-6 flex gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-card">
              <span className="mt-0.5">
                <StatusIcon tone="warning" />
              </span>
              <div>
                <strong className="font-medium">Changes are not being kept.</strong>{" "}
                <span className="text-ink-2">
                  Sheet figures are live, but orders, tasks and other entries made here can disappear when the site restarts. Connect a database in
                  Vercel (Storage → Upstash Redis) and redeploy to keep them.
                </span>
              </div>
            </div>
          )}
          {children}
          <footer className="mt-14 flex items-center justify-center gap-3 pb-2 text-[10.5px] font-medium uppercase tracking-[0.3em] text-ink-3" aria-hidden>
            <span className="h-px w-16 bg-[linear-gradient(90deg,transparent,var(--gold-2))] opacity-60" />
            Innov Creaton · Fine jewellery · Jaipur
            <span className="h-px w-16 bg-[linear-gradient(90deg,var(--gold-2),transparent)] opacity-60" />
          </footer>
        </div>
      </main>
    </div>
  );
}
