/**
 * Where each dashboard lives.
 *
 * All three run from this one app and share one database:
 * - Owner dashboard: the main address (pages at /).
 * - Staff portal: /staff, or its own address when STAFF_DOMAIN is set (e.g. staff.example.com).
 * - Client portal: /portal, or its own address when CLIENT_DOMAIN is set (e.g. clients.example.com).
 *
 * On a portal's own address, proxy.ts sends every other page to that portal, so
 * staff and clients never reach the owner's pages.
 */

export function hostOnly(v: string | undefined) {
  return (v ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "");
}

export const staffDomain = () => hostOnly(process.env.STAFF_DOMAIN);
export const clientDomain = () => hostOnly(process.env.CLIENT_DOMAIN);

/** Full addresses to give people, worked out from the address the owner is using now. */
export function portalAddresses(currentHost: string, secure: boolean) {
  const base = `${secure ? "https" : "http"}://${currentHost}`;
  return {
    owner: base,
    staff: staffDomain() ? `https://${staffDomain()}` : `${base}/staff`,
    client: clientDomain() ? `https://${clientDomain()}` : `${base}/portal`,
    staffOwnDomain: !!staffDomain(),
    clientOwnDomain: !!clientDomain(),
  };
}
