"use client";

import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";
import { staffLogout } from "@/app/staff/actions";
import { lockedPath } from "@/lib/staff-access";
import { STAFF_AREAS } from "@/lib/types";
import { BrandMark, Icon } from "./icons";
import { Lozenge } from "./jewel";
import { QuickLink } from "./quick-link";
import { AdminMenu } from "./admin-menu";

type Item = { href: string; label: string; icon: string; live?: boolean; locked?: boolean };
type SheetLink = { href: string; label: string; locked?: boolean };

const groups: { title: string; items: Item[] }[] = [
  {
    title: "",
    items: [
      { href: "/", label: "Overview", icon: "overview" },
      { href: "/find", label: "Find SKU, brand…", icon: "search" },
    ],
  },
  {
    title: "Live from Google Sheets",
    items: [
      { href: "/sampling", label: "Sampling", icon: "sampling", live: true },
      { href: "/silver", label: "Silver batches", icon: "silver", live: true },
      { href: "/brass", label: "Brass batches", icon: "brass", live: true },
      { href: "/job-workers", label: "Job workers", icon: "workers", live: true },
      { href: "/product-photos", label: "Product photos", icon: "photos", live: true },
      { href: "/job-card", label: "Job cards", icon: "jobcard", live: true },
      { href: "/attendance", label: "Attendance", icon: "attendance", live: true },
    ],
  },
  {
    title: "Manage",
    items: [
      { href: "/orders", label: "Orders", icon: "orders" },
      { href: "/inventory", label: "Inventory", icon: "box" },
      { href: "/production", label: "Production", icon: "production" },
      { href: "/stones", label: "Stones", icon: "stones" },
      { href: "/quality", label: "Quality", icon: "quality" },
      { href: "/tasks", label: "Follow-up calls", icon: "calls" },
      { href: "/shipments", label: "Shipments", icon: "shipments" },
    ],
  },
  {
    title: "Portals",
    items: [
      { href: "/clients", label: "Clients & requests", icon: "clients" },
      { href: "/access", label: "Staff access", icon: "key" },
      { href: "/team", label: "Staff & entries", icon: "team" },
      { href: "/portals", label: "How portals work", icon: "portal" },
    ],
  },
  { title: "Setup", items: [{ href: "/setup", label: "Data & setup", icon: "setup" }] },
];

/** Gold-edged sign-out button: full width at the foot of the sidebar, small in the phone's top bar. */
function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <button
      type="submit"
      className={`flex items-center justify-center gap-2 rounded-lg border border-[rgba(216,174,99,0.5)] font-medium text-gold-1 transition-colors hover:border-gold hover:bg-[rgba(216,174,99,0.14)] ${
        compact ? "px-3 py-1.5 text-[12.5px]" : "w-full px-3 py-2.5 text-[13.5px]"
      }`}
    >
      <Icon name="logout" size={compact ? 15 : 17} />
      Sign out
    </button>
  );
}

/**
 * The empty sidebar shown for a moment while the menu for the signed-in person loads.
 * It reads nothing from the address, so pages with an id in it (/sheets/…) can be prepared ahead.
 */
export function NavFallback() {
  return (
    <aside className="relative overflow-hidden bg-side text-side-ink md:sticky md:top-0 md:flex md:h-screen md:w-[264px] md:shrink-0 md:flex-col md:border-r md:border-side-line">
      <div className="relative flex items-center gap-3 px-5 py-4 md:px-6 md:pb-5 md:pt-7">
        <BrandMark size={36} />
        <div className="min-w-0 leading-tight">
          <div className="font-display text-gold-leaf whitespace-nowrap text-[16px] font-semibold uppercase tracking-[0.1em]">Innov Creaton</div>
          <div className="mt-0.5 whitespace-nowrap text-[8.5px] font-medium uppercase tracking-[0.2em] text-side-ink-2">Fine jewellery · Jaipur</div>
        </div>
      </div>
    </aside>
  );
}

/** A menu line for staff: as it is if they have it, with a lock if they don't, left out if it is never for staff. */
function staffItem(it: Item, hrefs: string[]): Item[] {
  const area = STAFF_AREAS.find((a) => a.href === it.href);
  if (!area) return [];
  const item = { ...it, label: area.label };
  return [hrefs.includes(it.href) ? item : { ...item, href: lockedPath(area.key), live: false, locked: true }];
}

/**
 * The sidebar. For a staff member (staff set) the tabs and sheets they don't have are shown
 * with a lock and lead to a page where they can ask for them; the owner's own pages (logins,
 * access, setup) are left out. It starts with their home page, and signs them out of the staff portal.
 */
export function Nav({
  signOut,
  staff,
  sheets = [],
  waiting = 0,
  admin,
}: {
  signOut: boolean;
  /** Owner or admin: their name, for the ⋮ menu in the phone's top bar. */
  admin?: { name: string };
  staff?: { name: string; hrefs: string[] };
  /** Each linked Google Sheet's page. */
  sheets?: SheetLink[];
  /** Owner: staff requests for access waiting for an answer. */
  waiting?: number;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => {
    if (href === "/" || (href === "/staff" && pathname.startsWith("/staff/locked/"))) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const sheetGroup = sheets.length ? [{ title: "Sheets", items: sheets.map((s) => ({ ...s, icon: "grid" })) }] : [];
  const withSheets = [groups[0], groups[1], ...sheetGroup, ...groups.slice(2)];
  const shown: { title: string; items: Item[] }[] = staff
    ? withSheets
        .map((g, i) => ({
          ...g,
          items: [...(i === 0 ? [{ href: "/staff", label: "Home", icon: "pen" }] : []), ...(g.title === "Sheets" ? g.items : g.items.flatMap((it) => staffItem(it, staff.hrefs)))],
        }))
        .filter((g) => g.items.length)
    : withSheets;
  const signOutAction = staff ? staffLogout : logout;

  return (
    <aside className="relative overflow-hidden bg-side text-side-ink md:sticky md:top-0 md:flex md:h-screen md:w-[264px] md:shrink-0 md:flex-col md:border-r md:border-side-line">
      <div
        className="jaali pointer-events-none absolute inset-x-0 bottom-0 hidden h-64 opacity-[0.22] md:block"
        style={{ maskImage: "linear-gradient(to top, black, transparent)", WebkitMaskImage: "linear-gradient(to top, black, transparent)" }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -left-16 -top-24 hidden h-64 w-80 rounded-full opacity-60 blur-3xl md:block"
        style={{ background: "radial-gradient(circle, rgba(216,174,99,0.22), transparent 70%)" }}
        aria-hidden
      />
      <div className="relative flex items-center gap-3 px-5 py-4 md:px-6 md:pb-5 md:pt-7">
        <BrandMark size={36} />
        <div className="min-w-0 leading-tight">
          <div className="font-display text-gold-leaf whitespace-nowrap text-[16px] font-semibold uppercase tracking-[0.1em]">Innov Creaton</div>
          <div className="mt-0.5 whitespace-nowrap text-[8.5px] font-medium uppercase tracking-[0.2em] text-side-ink-2">Fine jewellery · Jaipur</div>
        </div>
        {(signOut || admin) && (
          <div className="ml-auto flex items-center gap-2 md:hidden">
            {signOut && (
              <form action={signOutAction}>
                <SignOutButton compact />
              </form>
            )}
            {admin && <AdminMenu name={admin.name} dark signOut={false} />}
          </div>
        )}
      </div>
      <div className="hairline-gold relative mx-6 mb-4 hidden h-px opacity-40 md:block" aria-hidden />
      <nav className="relative flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:gap-0 md:overflow-y-auto md:px-4 md:pb-4">
        {staff?.name && (
          <div className="hidden px-3 pb-3 text-[12px] text-side-ink-2 md:block">
            Signed in as <span className="font-medium text-side-ink">{staff.name}</span>
          </div>
        )}
        {shown.map((g) => (
          <div key={g.title || "home"} className="flex gap-1 md:mb-4 md:flex-col md:gap-0.5">
            {g.title && (
              <div className="hidden items-center gap-2 px-3 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-side-ink-2/80 md:flex">
                <Lozenge size={5} className="text-gold/70" />
                {g.title}
              </div>
            )}
            {g.items.map((it) => {
              const active = isActive(it.href);
              return (
                <QuickLink
                  key={it.href}
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-[13.5px] transition-colors ${
                    active
                      ? "bg-[linear-gradient(90deg,rgba(216,174,99,0.2),rgba(216,174,99,0.03))] font-medium text-gold-1 shadow-[inset_0_0_0_1px_rgba(216,174,99,0.14),0_6px_18px_-10px_rgba(216,174,99,0.45)]"
                      : `text-side-ink-2 hover:bg-side-2/70 hover:text-side-ink ${it.locked ? "opacity-60 hover:opacity-100" : ""}`
                  }`}
                >
                  {active && <span className="absolute inset-y-1.5 left-0 hidden w-[3px] rounded-full bg-gold md:block" aria-hidden />}
                  <Icon name={it.icon} className={active ? "text-gold" : "text-side-ink-2 group-hover:text-side-ink"} />
                  <span className="min-w-0 flex-1 truncate" title={it.label}>
                    {it.label}
                  </span>
                  {it.locked && (
                    <span className="shrink-0 text-side-ink-2" title="Locked. Tap to ask the owner.">
                      <Icon name="lock" size={14} />
                      <span className="sr-only">(locked)</span>
                    </span>
                  )}
                  {it.href === "/access" && waiting > 0 && (
                    <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-semibold leading-[18px] text-onyx" title={`${waiting} waiting for your answer`}>
                      {waiting}
                    </span>
                  )}
                  {it.live && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-good shadow-[0_0_0_3px_rgba(10,172,35,0.18)]" aria-label="live" />}
                </QuickLink>
              );
            })}
          </div>
        ))}
      </nav>
      {signOut && (
        <form action={signOutAction} className="relative hidden border-t border-side-line px-4 py-4 md:block">
          <SignOutButton />
        </form>
      )}
    </aside>
  );
}
