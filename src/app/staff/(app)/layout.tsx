import { Suspense } from "react";
import { NavFallback } from "@/components/nav";
import { PageParts } from "@/components/page-parts";
import { StaffNav } from "@/components/side-nav";
import { currentStaff } from "@/lib/accounts";
import { staffAreas } from "@/lib/staff-access";

/** The signed-in person's menu. Without a sign-in the page itself sends them to the sign-in page. */
async function Menu() {
  const s = await currentStaff();
  return s ? <StaffNav me={s.me} areas={staffAreas(s.me)} sources={s.db.sources} /> : <NavFallback />;
}

/** Staff home and quick-entry screens, with the same menu as the dashboard tabs. */
export default function StaffAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Suspense fallback={<NavFallback />}>
        <Menu />
      </Suspense>
      <PageParts />
      <main className="min-w-0 flex-1 px-4 pb-16 pt-5 md:px-10 md:py-9">{children}</main>
    </div>
  );
}
