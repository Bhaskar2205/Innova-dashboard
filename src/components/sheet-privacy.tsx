import type { ReactNode } from "react";
import { sheetUrl, type SheetPrivacy } from "@/lib/sheets/fetch";
import type { Source } from "@/lib/types";
import { CopyButton } from "./client";
import { Card, StatusPill } from "./ui";

const ACCOUNT_PROBLEM: Partial<Record<SheetPrivacy["account"], string>> = {
  "api-off": "Google Sheets API is still off in your Google Cloud project (step 2)",
  key: "Google did not accept the key (step 4)",
  other: "Google could not be reached just now; press Refresh sheets to try again",
};

/** One sheet's status, worded as what to do next. Sharing is only ever turned off once the dashboard has its own way in. */
function nextStep({ open, account }: SheetPrivacy): { tone: "good" | "warning" | "critical"; text: ReactNode } {
  if (open === false && account === "ok") return { tone: "good", text: "Private. Only people you choose and this dashboard can open it." };
  if (open === false) return { tone: "critical", text: <>The dashboard can&apos;t read this sheet: {ACCOUNT_PROBLEM[account] ?? "share it with the address above as Viewer"}.</> };
  if (open === null) return { tone: "warning", text: "Google could not be asked just now. Press Refresh sheets to check again." };
  if (account === "ok") return { tone: "warning", text: <>Ready. In the sheet, open Share and change General access to <strong>Restricted</strong>.</> };
  if (account === "not-shared") return { tone: "warning", text: <>Open to anyone with the link. Share it with the address above as <strong>Viewer</strong>; don&apos;t turn off the link yet.</> };
  if (account === "none") return { tone: "warning", text: "Open to anyone with the link." };
  return { tone: "warning", text: <>Open to anyone with the link. {ACCOUNT_PROBLEM[account]}.</> };
}

/** Data & setup: who can open each linked Google Sheet, and how to make them private. */
export function SheetPrivacyCard({ sheets, account }: { sheets: { source: Source; privacy: SheetPrivacy }[]; account: { email: string } | { problem: "missing" | "unreadable" } }) {
  if (!sheets.length) return null;
  const done = sheets.every((s) => s.privacy.open === false && s.privacy.account === "ok");
  const openCount = sheets.filter((s) => s.privacy.open).length;
  return (
    <Card
      id="privacy"
      className="mt-5 scroll-mt-6"
      title="Keep your sheets private"
      subtitle={
        done
          ? "All your linked sheets are private."
          : `${openCount} of ${sheets.length} linked sheets can be opened by anyone who has the link, including job workers' phone numbers and payments.`
      }
    >
      {"email" in account && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-3 text-[13.5px]">
          <span className="text-ink-2">Share each sheet with:</span>
          <code className="break-all text-[13px]">{account.email}</code>
          <CopyButton text={account.email} />
        </div>
      )}
      {"problem" in account && account.problem === "unreadable" && (
        <p className="mb-4">
          <StatusPill tone="critical">GOOGLE_SERVICE_ACCOUNT_KEY is set but can&apos;t be read. Paste the whole key file again, from {"{"} to {"}"}.</StatusPill>
        </p>
      )}
      <ul className="divide-y divide-line">
        {sheets.map(({ source, privacy }) => {
          const s = nextStep(privacy);
          return (
            <li key={source.spreadsheetId} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5 text-[13.5px] first:pt-0">
              <a className="w-full font-medium hover:underline md:w-[310px]" href={sheetUrl(source.spreadsheetId)} target="_blank" rel="noreferrer">
                {source.label} ↗
              </a>
              <span className="flex min-w-0 flex-1 items-start gap-3 text-ink-2">
                <StatusPill tone={s.tone}>{s.tone === "good" ? "Private" : s.tone === "critical" ? "Not working" : "To do"}</StatusPill>
                <span>{s.text}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {!done && (
        <details className="mt-4 border-t border-line pt-4 text-[13.5px]" open={"problem" in account}>
          <summary className="cursor-pointer font-medium text-accent">How to make them private (about 10 minutes, free)</summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink-2">
            <li>
              Open{" "}
              <a className="underline" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                Google Cloud ↗
              </a>
              , sign in with the Google account that owns the sheets, and create a project (for example “Innov dashboard”).
            </li>
            <li>
              In that project, open{" "}
              <a className="underline" href="https://console.cloud.google.com/apis/library/sheets.googleapis.com" target="_blank" rel="noreferrer">
                Google Sheets API ↗
              </a>{" "}
              and press <strong>Enable</strong>.
            </li>
            <li>
              Open{" "}
              <a className="underline" href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noreferrer">
                Service accounts ↗
              </a>{" "}
              and press <strong>Create service account</strong>. Give it a name and press Done; it needs no roles.
            </li>
            <li>
              Open that account, then <strong>Keys → Add key → Create new key → JSON</strong>. A file downloads. In Vercel, open <strong>Settings → Environment Variables</strong>, add{" "}
              <code className="rounded bg-surface-2 px-1">GOOGLE_SERVICE_ACCOUNT_KEY</code>, paste everything in the file as its value, save, and <strong>Redeploy</strong>.
            </li>
            <li>
              Come back here. The dashboard&apos;s address appears above: in each sheet press <strong>Share</strong>, add that address as <strong>Viewer</strong>, or as <strong>Editor</strong> if you or
              your staff change that sheet from the dashboard. Then press <strong>Refresh sheets</strong>.
            </li>
            <li>
              When a sheet says “Ready”, change its General access to <strong>Restricted</strong>. Do one sheet first, and check its page and photos here the next day before doing the rest.
            </li>
          </ol>
          <p className="mt-3 text-ink-2">
            The key file works like a password: never send it by WhatsApp, email or chat, and delete the downloaded copy once it is in Vercel. Staff who use the sheets keep their access only if you
            share with them by name.
          </p>
        </details>
      )}
    </Card>
  );
}
