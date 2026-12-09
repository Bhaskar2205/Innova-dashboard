import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";
import { StatusIcon } from "@/components/ui";
import { passwordEnabled } from "@/lib/auth";
import { storageMode } from "@/lib/db";

export const metadata: Metadata = {
  title: "Innov Creation · Production dashboard",
  description: "Manage orders, production, job work, stones, quality and follow-up calls for Innov Creation.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <div className="flex min-h-screen flex-col md:flex-row">
          <Nav signOut={passwordEnabled()} />
          <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
            <div className="mx-auto max-w-[1280px]">
              {storageMode() === "temporary" && (
                <div role="status" className="mb-5 flex gap-2.5 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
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
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
