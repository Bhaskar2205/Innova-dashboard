import type { Metadata } from "next";
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PrintStamp } from "@/components/print-stamp";

export const metadata: Metadata = {
  title: "Innov Creaton · Production dashboard",
  description: "Manage sampling, orders, production, job work, stones, quality and follow-up calls for Innov Creaton.",
};

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap" });

/**
 * Shared by all three dashboards: the owner's (app/(owner)), the staff portal
 * (app/staff) and the client portal (app/portal). Each adds its own frame.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${jakarta.variable} ${cormorant.variable}`}>
      <body className="min-h-full">
        {children}
        <PrintStamp />
      </body>
    </html>
  );
}
