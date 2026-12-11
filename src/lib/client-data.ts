import { headers } from "next/headers";
import { loadSampling } from "./live";
import { portalAddresses } from "./portals";
import type { Sample } from "./sheets/sampling";
import type { ClientAccount, DB, Order } from "./types";

/**
 * What belongs to a client: orders whose Client, and samples whose BRAND, matches
 * one of the names set for that client on the Clients page (ignoring case and spaces).
 */

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function matchesClient(client: Pick<ClientAccount, "matches">, name: string) {
  const k = key(name);
  return !!k && client.matches.some((m) => key(m) === k);
}

export function clientOrders(db: DB, client: ClientAccount): Order[] {
  return db.orders.filter((o) => matchesClient(client, o.client));
}

/** Every sample in the sampling sheet's tracker tab(s), or [] if none is linked. */
export async function allSamples(db: DB): Promise<Sample[]> {
  const sampling = await loadSampling(db).catch(() => null);
  return (sampling?.tabs ?? []).flatMap((t) => (t.ok && t.tab.kind === "tracker" ? t.tab.data.samples : []));
}

export const clientSamples = (samples: Sample[], client: ClientAccount) => samples.filter((s) => matchesClient(client, s.brand));

/** Names that could identify a client: brands in the sampling sheet and clients on orders. */
export function knownClientNames(db: DB, samples: Sample[]) {
  const names = new Map<string, string>();
  for (const n of [...samples.map((s) => s.brand), ...db.orders.map((o) => o.client)]) {
    if (n && n !== "No brand" && !names.has(key(n))) names.set(key(n), n.trim());
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

/** The portal addresses as seen from the address the owner is using now. */
export async function currentAddresses() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return portalAddresses(host, proto === "https");
}
