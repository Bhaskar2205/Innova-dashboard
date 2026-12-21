import Anthropic from "@anthropic-ai/sdk";
import { headers } from "next/headers";
import { connection } from "next/server";
import { agentReady, conversationProblem, runAgent, type AgentEvent } from "@/lib/agent/run";
import { emailStatus, emailTaskDone, hideEmail, logAgentWork, notifyAddresses } from "@/lib/notify";
import { viewer } from "@/lib/viewer";

/** A reply can take a few model calls and sheet reads. */
export const maxDuration = 300;

/**
 * The owner's agent (components/agent-chat). Owner only, same site only. Streams one
 * JSON event per line: text as Claude writes it, what it is doing, cards to confirm
 * changes, and at the end the conversation for the browser to send back next time.
 * When something was changed, the task goes into the agent's work log and, if emails
 * are set up (lib/notify), the owner gets a "Task done" email.
 */
export async function POST(request: Request) {
  await connection();
  const v = await viewer();
  if (v?.role !== "owner") return Response.json({ error: "Please sign in again." }, { status: 401 });

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = h.get("origin");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "Not allowed." }, { status: 403 });
  if (!agentReady()) return Response.json({ error: "Claude connection is not linked yet." }, { status: 503 });

  const raw = await request.text();
  if (raw.length > 3_000_000) return Response.json({ error: "This chat is very long. Tap New chat to start fresh." }, { status: 413 });
  const body = (() => {
    try {
      return JSON.parse(raw) as { messages?: unknown; approvals?: unknown };
    } catch {
      return null;
    }
  })();
  const problem = conversationProblem(body?.messages);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const approvals: Record<string, boolean> = {};
  if (body?.approvals && typeof body.approvals === "object") {
    for (const [k, v] of Object.entries(body.approvals)) if (typeof v === "boolean") approvals[k] = v;
  }

  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  const encoder = new TextEncoder();
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const did: string[] = [];
      let reply = "";
      const emit = (e: AgentEvent) => {
        if (e.type === "did") did.push(e.text);
        else if (e.type === "text") reply += e.text;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          // The owner closed the panel; nothing to send to.
        }
      };
      try {
        await runAgent({ messages: body!.messages as Anthropic.Beta.BetaMessageParam[], approvals, host, secure: proto === "https", emit, signal: stop.signal });
      } catch (e) {
        emit({ type: "error", text: friendly(e) });
      }
      if (did.length) {
        try {
          const work = await logAgentWork(v.name, lastAsk(body!.messages as unknown[]), did);
          if (emailStatus() === "on") {
            const sent = await emailTaskDone(work, reply, `${proto}://${host}/`);
            emit(sent.ok ? { type: "note", text: `Emailed you what was done (${notifyAddresses().map(hideEmail).join(", ")})`, tone: "good" } : { type: "note", text: sent.error, tone: "bad" });
          }
        } catch (e) {
          console.error("Agent: could not log or email the task:", e);
        }
      }
      try {
        controller.close();
      } catch {}
    },
    cancel() {
      stop.abort();
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

/** The owner's newest request in the conversation, for the work log and the email. */
function lastAsk(messages: unknown[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as { role?: string; content?: unknown };
    if (m?.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    if (!Array.isArray(m.content)) continue;
    const words = m.content
      .filter((b): b is { type: "text"; text: string } => b?.type === "text" && typeof b.text === "string" && !/^\(Today is /.test(b.text))
      .map((b) => b.text)
      .join(" ");
    if (words.trim()) return words;
  }
  return "";
}

/** What the owner sees when Claude can't be reached. */
function friendly(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "Claude connection is not linked. Please re-link (the Claude key in Vercel is missing or wrong).";
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy right now. Please try again in a minute.";
  if (e instanceof Anthropic.APIUserAbortError) return "Stopped.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Check the internet and try again.";
  if (e instanceof Anthropic.APIError) {
    console.error("Agent: Claude error", e.status, e.message);
    if (e.status === 402) return "The Claude account has run out of credit. Add credit in the Claude Console and try again.";
    if ((e.status ?? 0) >= 500) return "Claude is having trouble right now. Please try again in a minute.";
    return "Claude couldn't answer that. Tap New chat and try again.";
  }
  console.error("Agent failed:", e);
  return "Something went wrong. Please try again.";
}
