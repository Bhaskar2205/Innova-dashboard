import { newPassword } from "@/lib/accounts";
import { MAIN_USERNAME, superReady, superUnlocked } from "@/lib/admins";
import { currentAddresses } from "@/lib/client-data";
import { getDb } from "@/lib/db";
import { requireOwner } from "@/lib/viewer";
import { Card, Empty, PageHeader, StatusPill } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { CredentialDialog } from "@/components/portal-forms";
import { SuperLock } from "@/components/super-lock";
import { addAdmin, deleteAdmin, lockSuper, resetAdminPassword, setAdminActive } from "@/app/super-admin-actions";

/**
 * Super admin (from the ⋮ menu): add admins who sign in to the full dashboard with
 * their own username and password. Opens only with SUPER_ADMIN_PASSWORD.
 */
export default async function SuperAdminPage() {
  await requireOwner();
  if (!superReady()) {
    return (
      <div className="mx-auto max-w-[560px]">
        <PageHeader eyebrow="Super admin" title="Set the super admin password first" />
        <Card>
          <ol className="list-decimal space-y-2 pl-5 text-[14px] leading-relaxed">
            <li>
              In Vercel, open this project&apos;s <strong>Settings → Environment Variables</strong>.
            </li>
            <li>
              Add <code className="rounded bg-surface-2 px-1">SUPER_ADMIN_PASSWORD</code> with a password only you know (different from the dashboard password).
            </li>
            <li>
              Go to <strong>Deployments</strong>, open the menu on the latest one and choose <strong>Redeploy</strong>.
            </li>
          </ol>
          <p className="mt-3 text-[13px] text-ink-2">On the office computer, add the same line to the file .env.local and start the dashboard again.</p>
        </Card>
      </div>
    );
  }
  if (!(await superUnlocked())) return <SuperLock />;

  const db = await getDb();
  const admins = db.admins ?? [];
  const addr = await currentAddresses();
  const shareLine = `Innov Creaton dashboard: ${addr.owner}/login`;
  const when = (iso?: string) =>
    iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "never";

  return (
    <>
      <PageHeader
        eyebrow="Super admin"
        title="Admins"
        subtitle="People who can open the full dashboard, each with their own username and password. Closes itself after 30 minutes."
        actions={
          <div className="flex flex-wrap gap-2">
            <CredentialDialog
              trigger="+ Add admin"
              triggerClassName="btn btn-primary"
              title="Add an admin"
              description="They sign in on the dashboard's sign-in page with this username and password, and can use the whole dashboard (not Super admin)."
              action={addAdmin}
              submitLabel="Add admin"
              shareTo="the new admin"
            >
              <input type="hidden" name="address" value={shareLine} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field">
                  Name
                  <input className="input" name="name" required maxLength={60} placeholder="e.g. Priya" />
                </label>
                <label className="field">
                  Username
                  <input className="input" name="username" required pattern="[a-zA-Z0-9._\-]{3,30}" maxLength={30} autoCapitalize="none" spellCheck={false} placeholder="e.g. priya" />
                  <span className="text-xs text-ink-3">3–30 letters or digits, no spaces.</span>
                </label>
              </div>
              <label className="field mt-3">
                Password
                <input className="input font-mono" name="password" required minLength={8} maxLength={200} defaultValue={newPassword()} />
                <span className="text-xs text-ink-3">Suggested; change it if you like (at least 8 characters).</span>
              </label>
            </CredentialDialog>
            <form action={lockSuper}>
              <button type="submit" className="btn">
                Lock
              </button>
            </form>
          </div>
        }
      />

      <Card title="Admin logins" subtitle={`Sign-in page: ${addr.owner}/login`} pad={false}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Username</th>
                <th>Access</th>
                <th>Last signed in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-medium">Owner (main sign-in)</td>
                <td className="font-mono text-[13px]">{MAIN_USERNAME}</td>
                <td>
                  <StatusPill tone="good">Active</StatusPill>
                </td>
                <td className="text-[13px] text-ink-2">Password: the dashboard password set in Vercel</td>
                <td />
              </tr>
              {admins.map((a) => (
                <tr key={a.id} className={a.active ? "" : "opacity-60"}>
                  <td className="font-medium">{a.name}</td>
                  <td className="font-mono text-[13px]">{a.username}</td>
                  <td>{a.active ? <StatusPill tone="good">Active</StatusPill> : <StatusPill tone="neutral">Turned off</StatusPill>}</td>
                  <td className="whitespace-nowrap text-[13px] text-ink-2">{when(a.lastSeenAt)}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <CredentialDialog
                        trigger="New password"
                        triggerClassName="btn btn-sm"
                        title={`New password for ${a.name}`}
                        description="The old password stops working and they are signed out."
                        action={resetAdminPassword.bind(null, a.id)}
                        submitLabel="Change password"
                        shareTo={a.name}
                      >
                        <input type="hidden" name="address" value={shareLine} />
                        <label className="field">
                          New password
                          <input className="input font-mono" name="password" required minLength={8} maxLength={200} defaultValue={newPassword()} />
                        </label>
                      </CredentialDialog>
                      {a.active ? (
                        <ActionButton action={setAdminActive.bind(null, a.id, false)} confirmText={`Turn off ${a.name}? They are signed out at once.`} className="btn btn-sm btn-ghost btn-danger">
                          Turn off
                        </ActionButton>
                      ) : (
                        <ActionButton action={setAdminActive.bind(null, a.id, true)} className="btn btn-sm">
                          Turn on
                        </ActionButton>
                      )}
                      <ActionButton action={deleteAdmin.bind(null, a.id)} confirmText={`Delete ${a.name} for good?`} className="btn btn-sm btn-ghost btn-danger">
                        Delete
                      </ActionButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!admins.length && (
          <div className="px-5 pb-5">
            <Empty>No other admins yet. Use “+ Add admin” above, then send them the details on WhatsApp.</Empty>
          </div>
        )}
      </Card>
    </>
  );
}
