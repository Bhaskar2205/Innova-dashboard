import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/accounts";
import { accessTarget, hasAccess } from "@/lib/staff-access";
import { StaffShell } from "@/components/portal-shell";
import { Icon } from "@/components/icons";
import { AskForAccess } from "@/components/ask-access";

/** A tab or sheet this person doesn't have: says so, and lets them ask the owner. Opens the tab once they have it. */
export default async function LockedPage({ params }: PageProps<"/staff/locked/[what]">) {
  const { what } = await params;
  const { db, me } = await requireStaff();
  const key = decodeURIComponent(what);
  const target = accessTarget(db, key);
  if (!target) redirect("/staff");
  if (hasAccess(me, target)) redirect(target.href);
  const asked = db.accessRequests?.find((r) => r.staffId === me.id && r.what === key);

  return (
    <StaffShell>
      <section className="mt-4 rounded-3xl border border-border bg-surface px-6 py-10 text-center shadow-card">
        <span className="onyx-panel mx-auto grid h-16 w-16 place-items-center rounded-full text-gold-1">
          <Icon name="lock" size={28} />
        </span>
        <h1 className="font-display mt-5 text-[30px] font-semibold leading-tight">{target.label} is locked</h1>
        <p className="mx-auto mt-2 max-w-sm text-[14.5px] text-ink-2">You don&apos;t have access to this {target.sheetId ? "sheet" : "tab"}. Ask the owner, and it opens once they allow it.</p>
        <p className="mx-auto mt-1 max-w-sm text-[13.5px] text-accent">आपके पास इसका एक्सेस नहीं है। मालिक से एक्सेस मांगें।</p>
        <div className="mx-auto mt-6 max-w-xs">
          <AskForAccess key={key} what={key} state={!asked ? "none" : asked.declined ? "declined" : "waiting"} />
        </div>
      </section>
    </StaffShell>
  );
}
