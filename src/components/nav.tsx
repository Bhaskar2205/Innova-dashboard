"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";

const groups: { title: string; items: { href: string; label: string; live?: boolean }[] }[] = [
  { title: "", items: [{ href: "/", label: "Overview" }] },
  {
    title: "Live from Google Sheets",
    items: [
      { href: "/silver", label: "Silver batches", live: true },
      { href: "/brass", label: "Brass batches", live: true },
      { href: "/job-workers", label: "Job workers", live: true },
      { href: "/product-photos", label: "Product photos", live: true },
    ],
  },
  {
    title: "Manage",
    items: [
      { href: "/orders", label: "Orders" },
      { href: "/production", label: "Production" },
      { href: "/stones", label: "Stones" },
      { href: "/quality", label: "Quality" },
      { href: "/tasks", label: "Follow-up calls" },
    ],
  },
  { title: "Setup", items: [{ href: "/setup", label: "Data & setup" }] },
];

export function Nav({ signOut }: { signOut: boolean }) {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
      <div className="flex items-center gap-2.5 px-5 py-4 md:py-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent-soft text-[13px] font-bold text-accent">IC</div>
        <div className="leading-tight">
          <div className="text-[15px] font-semibold">Innov Creation</div>
          <div className="text-xs text-ink-3">Production dashboard</div>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:gap-0 md:overflow-visible md:pb-6">
        {groups.map((g) => (
          <div key={g.title || "home"} className="flex gap-1 md:mb-3 md:flex-col md:gap-0.5">
            {g.title && <div className="hidden px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-3 md:block">{g.title}</div>}
            {g.items.map((it) => (
              <Link
                key={it.href}
                href={it.href}
                className={`flex items-center justify-between whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm ${
                  isActive(it.href) ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {it.label}
                {it.live && <span className="ml-2 h-1.5 w-1.5 rounded-full bg-good" aria-label="live" />}
              </Link>
            ))}
          </div>
        ))}
        {signOut && (
          <form action={logout} className="md:mt-auto">
            <button type="submit" className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-sm text-ink-2 hover:bg-surface-2 hover:text-ink md:w-full">
              Sign out
            </button>
          </form>
        )}
      </nav>
    </aside>
  );
}
