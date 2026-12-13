import { viewer } from "@/lib/viewer";
import { AgentChat } from "./agent-chat";

/** The agent button, for the owner only. Staff share these pages, so this is decided on the server. */
export async function AgentForOwner() {
  return (await viewer())?.role === "owner" ? <AgentChat /> : null;
}
