import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Innov Creaton · Staff",
  description: "Staff entry for Innov Creaton: stock, production, rejections and order stages.",
  appleWebApp: { capable: true, title: "Innov Staff", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#16120e" };

/** The staff portal: phone-first pages for quick entry. Signed in with name + PIN. */
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-page">{children}</div>;
}
