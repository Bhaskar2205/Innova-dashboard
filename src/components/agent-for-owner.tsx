import { agentReady } from "@/lib/agent/run";
import { passwordEnabled } from "@/lib/auth";
import { viewer } from "@/lib/viewer";
import { AdminMenu } from "./admin-menu";
import { AgentChat } from "./agent-chat";

/** The agent button, for the owner and admins only. Staff share these pages, so this is decided on the server. */
export async function AgentForOwner() {
  return (await viewer())?.role === "owner" ? <AgentChat ready={agentReady()} /> : null;
}

/** The ⋮ menu at the top right on a computer (on a phone it is in the top bar), for the owner and admins only. */
export async function AdminMenuForOwner() {
  const v = await viewer();
  if (v?.role !== "owner") return null;
  return (
    <div className="absolute right-4 top-1 z-30 hidden md:block">
      <AdminMenu name={v.name} signOut={passwordEnabled()} />
    </div>
  );
}
