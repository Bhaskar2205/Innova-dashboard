"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";
import { BrandMark, Icon } from "./icons";

type Item = { href: string; label: string; icon: string; live?: boolean };

const groups: { title: string; items: Item[] }[] = [
  { title: "", items: [{ href: "/", label: "Overview", icon: "overview" }] },
  {
    title: "Live from Google Sheets",
    items: [
      { href: "/sampling", label: "Sampling", icon: "sampling", live: true },
      { href: "/silver", label: "Silver batches", icon: "silver", live: true },
      { href: "/brass", label: "Brass batches", icon: "brass", live: true },
      { href: "/job-workers", label: "Job workers", icon: "workers", live: true },
      { href: "/product-photos", label: "Product photos", icon: "photos", live: true },
    ],
  },
  {
    title: "Manage",
    items: [
      { href: "/orders", label: "Orders", icon: "orders" },
      { href: "/production", label: "Production", icon: "production" },
      { href: "/stones", label: "Stones", icon: "stones" },
      { href: "/quality", label: "Quality", icon: "quality" },
      { href: "/tasks", label: "Follow-up calls", icon: "calls" },
    ],
  },
  { title: "Setup", items: [{ href: "/setup", label: "Data & setup", icon: "setup" }] },
];

export function Nav({ signOut }: { signOut: boolean }) {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <aside className="bg-side text-side-ink md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col">
      <div className="flex items-center gap-3 px-5 py-4 md:px-6 md:pb-6 md:pt-7">
        <BrandMark />
        <div className="leading-tight">
          <div className="font-display text-[17px] font-semibold text-white">Innov Creaton</div>
          <div className="text-[11.5px] tracking-wide text-side-ink-2">Jaipur · Production</div>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:gap-0 md:overflow-y-auto md:px-4 md:pb-4">
        {groups.map((g) => (
          <div key={g.title || "home"} className="flex gap-1 md:mb-4 md:flex-col md:gap-0.5">
            {g.title && (
              <div className="hidden px-3 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-side-ink-2/80 md:block">{g.title}</div>
            )}
            {g.items.map((it) => {
              const active = isActive(it.href);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
                    active ? "bg-side-2 font-medium text-white" : "text-side-ink-2 hover:bg-side-2/60 hover:text-side-ink"
                  }`}
                >
                  {active && <span className="absolute inset-y-1.5 left-0 hidden w-[3px] rounded-full bg-gold md:block" aria-hidden />}
                  <Icon name={it.icon} className={active ? "text-gold" : "text-side-ink-2 group-hover:text-side-ink"} />
                  <span className="flex-1">{it.label}</span>
                  {it.live && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-good shadow-[0_0_0_3px_rgba(10,172,35,0.18)]" aria-label="live" />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {signOut && (
        <form action={logout} className="hidden border-t border-side-line px-4 py-3 md:block">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13.5px] text-side-ink-2 transition-colors hover:bg-side-2/60 hover:text-side-ink"
          >
            <Icon name="logout" />
            Sign out
          </button>
        </form>
      )}
      {signOut && (
        <form action={logout} className="px-3 pb-3 md:hidden">
          <button type="submit" className="rounded-lg px-3 py-1.5 text-[13px] text-side-ink-2 hover:text-side-ink">
            Sign out
          </button>
        </form>
      )}
    </aside>
  );
}
