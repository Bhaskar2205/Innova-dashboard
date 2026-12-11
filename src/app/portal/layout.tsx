import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Innov Creaton · Client portal",
  description: "Follow your orders and samples with Innov Creaton, and send new requests.",
  appleWebApp: { capable: true, title: "Innov Creaton", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#16120e" };

/** The client portal: each client sees only their own orders, samples and requests. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-page">{children}</div>;
}
