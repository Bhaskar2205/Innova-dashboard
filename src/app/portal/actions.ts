"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentClient, endSession, hashSecret, logActivity, startSession, verifySecret } from "@/lib/accounts";
import { getDb, newId, updateDb } from "@/lib/db";
import { todayIso } from "@/lib/format";
import { clearTries, takeTry } from "@/lib/limits";
import { robotProblem } from "@/lib/recaptcha";
import { REQUEST_KINDS, type ClientRequest, type RequestKind } from "@/lib/types";

/**
 * What the client portal can do: sign in and out, and send a request. A client
 * can only ever add requests; everything else on the portal is read-only.
 */

const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").trim().slice(0, max);

/** Most new requests one client can send in a day (stops runaway double-clicks or misuse). */
const DAILY_LIMIT = 25;

export async function clientLogin(_prev: { error?: string; loginId?: string } | undefined, fd: FormData): Promise<{ error?: string; loginId?: string }> {
  const loginId = str(fd, "loginId", 40).toLowerCase();
  const password = str(fd, "password", 100);
  if (!loginId || !password) return { error: "Enter your login ID and password.", loginId };
  const robot = await robotProblem(fd);
  if (robot) return { error: robot, loginId };
  const lockKey = `client:${loginId}`;
  const until = await takeTry(lockKey);
  if (until) return { error: `Too many wrong tries. Please try again after ${until}.`, loginId };
  const db = await getDb();
  const client = db.clients.find((c) => c.active && c.loginId === loginId);
  const ok = client ? await verifySecret(password, client.passHash) : (await hashSecret(password), false);
  if (!client || !ok) {
    return { error: "Login ID or password is not right.", loginId };
  }
  await updateDb((d) => {
    const c = d.clients.find((x) => x.id === client.id);
    if (c) c.lastSeenAt = new Date().toISOString();
  });
  await clearTries(lockKey);
  await startSession("client", client, db);
  redirect("/portal");
}

export async function clientLogout() {
  await endSession("client");
  redirect("/portal/login");
}

export async function clientRequest(fd: FormData): Promise<{ error?: string; message?: string }> {
  const s = await currentClient();
  if (!s) return { error: "Please sign in again." };
  const { me } = s;
  const kind = str(fd, "kind") as RequestKind;
  if (!REQUEST_KINDS.includes(kind)) return { error: "Choose what the request is about." };
  const title = str(fd, "title", 120);
  if (!title) return { error: "Add a short title." };
  const qtyRaw = str(fd, "qty", 10);
  const qty = qtyRaw ? Math.round(Number(qtyRaw)) : 0;
  if (!Number.isFinite(qty) || qty < 0) return { error: "Quantity must be a number." };
  const targetDate = str(fd, "targetDate", 10);
  if (targetDate && (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) || targetDate < todayIso())) return { error: "The date needed should be today or later." };

  const res = await updateDb((db) => {
    const dayAgo = Date.now() - 24 * 3600_000;
    const sentToday = db.requests.filter((r) => r.clientId === me.id && Date.parse(r.createdAt) > dayAgo).length;
    if (sentToday >= DAILY_LIMIT) return { error: "You have sent many requests today. Please write to us directly, or try tomorrow." };
    const now = new Date().toISOString();
    const req: ClientRequest = {
      id: newId("r"),
      clientId: me.id,
      clientName: me.name,
      kind,
      title,
      details: str(fd, "details", 2000),
      qty,
      targetDate,
      sku: str(fd, "sku", 60),
      status: "New",
      reply: "",
      createdAt: now,
      updatedAt: now,
    };
    db.requests.push(req);
    logActivity(db, { by: me.name, role: "client", text: `sent a request: ${kind} · ${title}` });
    return { message: "Sent. We will reply on your Overview page." };
  });
  revalidatePath("/", "layout");
  return res;
}
