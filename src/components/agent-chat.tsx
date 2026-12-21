"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { SAVED_ANSWERS, STARTERS, type SavedAnswer } from "@/lib/agent-answers";
import { canAlert, canListen, canSpeak, isGoodbye, listen, primeSpeech, speak, stopSpeaking, type ListenLang } from "./agent-voice";
import { BrandMark, Icon } from "./icons";

/**
 * The agent button in the bottom right corner of the owner's dashboard. Drawn by
 * AgentForOwner, for the owner only. With the Claude key set (`ready`) it is a chat
 * that looks up and does everything on the dashboard (/api/agent): tasks run straight
 * away and show as done; deleting or removing access waits for the owner's Yes. Without
 * the key it says so and offers saved answers.
 *
 * Voice (./agent-voice): the owner can talk instead of typing (the mic button, or Talk for
 * a spoken back-and-forth), and replies are read aloud. When a task is done while the
 * panel is closed or the tab is in the background, a gold dot and (if allowed) a Mac
 * notification say so; the server also emails it when emails are set up.
 */
export function AgentChat({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  // The chat starts on the first tap and then stays, so a reply carries on while it is closed.
  const [started, setStarted] = useState(false);
  const [unread, setUnread] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 md:bottom-6 md:right-6 print:hidden">
      <section
        id="agent-chat"
        aria-label="Innov Creaton Agent"
        hidden={!open}
        className={`w-[min(380px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-border bg-surface shadow-lift ${ready ? "flex h-[min(620px,calc(100dvh-112px))] flex-col" : "max-h-[calc(100dvh-112px)] overflow-y-auto"}`}
      >
        {ready ? (
          started && (
            <Chat
              open={open}
              onUnread={() => setUnread(true)}
              onReveal={() => {
                setOpen(true);
                setUnread(false);
              }}
            />
          )
        ) : (
          <NotLinked onClose={() => setOpen(false)} />
        )}
      </section>
      <button
        ref={button}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setStarted(true);
          setUnread(false);
        }}
        aria-expanded={open}
        aria-controls="agent-chat"
        aria-label={open ? "Close Innov Creaton Agent" : unread ? "Open Innov Creaton Agent (a task is done)" : "Open Innov Creaton Agent"}
        className="btn-gold relative grid h-14 w-14 cursor-pointer place-items-center rounded-full shadow-lift"
      >
        {unread && !open && <span className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-good" aria-hidden />}
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {open ? (
            <path d="M6 6l12 12M18 6 6 18" />
          ) : (
            <>
              <path d="M12 3.2v2.6" />
              <circle cx="12" cy="2.8" r="0.9" fill="currentColor" stroke="none" />
              <rect x="4.5" y="5.8" width="15" height="11" rx="3.6" />
              <path d="M9 16.8v3.4l4-3.4M2.4 10v3M21.6 10v3M9.6 13.6c1.4 1 3.4 1 4.8 0" />
              <circle cx="9.2" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
              <circle cx="14.8" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

function Header({ connected, onNew }: { connected: boolean; onNew?: () => void }) {
  return (
    <header className="onyx-panel flex shrink-0 items-center gap-3 px-4 py-3.5">
      <BrandMark size={32} />
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px] font-semibold text-[#f7e8c4]">Innov Creaton Agent</div>
        <div className="flex items-center gap-1.5 text-[12px] text-[rgba(247,232,196,0.7)]">
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-[#5fcf6a]" : "bg-[#e0685c]"}`} aria-hidden />
          {connected ? "Connected to Claude" : "Not connected"}
        </div>
      </div>
      {onNew && (
        <button type="button" onClick={onNew} className="cursor-pointer rounded-lg border border-[rgba(247,232,196,0.25)] px-2.5 py-1.5 text-[12px] font-medium text-[#f7e8c4] hover:bg-[rgba(247,232,196,0.1)]">
          New chat
        </button>
      )}
    </header>
  );
}

/* ---------------- not linked: saved answers ---------------- */

function NotLinked({ onClose }: { onClose: () => void }) {
  const [shown, setShown] = useState<SavedAnswer | null>(null);
  return (
    <>
      <Header connected={false} />
      {shown ? (
        <div className="px-4 pb-5 pt-3">
          <button type="button" onClick={() => setShown(null)} className="-ml-1 flex cursor-pointer items-center gap-1 rounded-md px-1 py-1 text-[12.5px] text-ink-2 hover:text-ink">
            <Chevron back /> All questions
          </button>
          <h3 className="mt-2 font-display text-[20px] font-semibold leading-tight">{shown.q}</h3>
          <div className="mt-2.5 space-y-2 text-[14px] leading-relaxed text-ink-2">
            {shown.a.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <Link href={shown.link.href} onClick={onClose} className="btn btn-gold mt-4 w-full justify-center">
            Open {shown.link.label}
          </Link>
        </div>
      ) : (
        <>
          <div className="px-4 pb-3 pt-4">
            <h3 className="font-display text-[20px] font-semibold leading-tight">Welcome to Innov Creaton Agent</h3>
            <p className="mt-1 text-[12.5px] leading-snug text-critical-ink">Claude connection is not linked. Please re-link.</p>
          </div>
          <Rows items={SAVED_ANSWERS.map((x) => ({ key: x.q, icon: x.icon, label: x.q, onClick: () => setShown(x) }))} />
        </>
      )}
    </>
  );
}

function Rows({ items }: { items: { key: string; icon: string; label: string; onClick: () => void }[] }) {
  return (
    <ul className="border-t border-line pb-1.5">
      {items.map((x) => (
        <li key={x.key} className="border-b border-line last:border-b-0">
          <button type="button" onClick={x.onClick} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-[14px] transition-colors hover:bg-surface-2">
            <span className="text-gold">
              <Icon name={x.icon} size={17} />
            </span>
            <span className="min-w-0 flex-1">{x.label}</span>
            <span className="text-ink-3">
              <Chevron />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- the chat ---------------- */

type ConfirmItem = { id: string; title: string; danger: boolean };
type Line =
  | { kind: "me"; text: string }
  | { kind: "bot"; text: string }
  | { kind: "share"; text: string }
  | { kind: "did"; text: string }
  | { kind: "note"; text: string; tone?: "good" | "bad" }
  | { kind: "error"; text: string };
type Event =
  | { type: "text"; text: string }
  | { type: "status"; text: string }
  | { type: "share"; text: string }
  | { type: "did"; text: string }
  | { type: "confirm"; items: ConfirmItem[] }
  | { type: "error"; text: string }
  | { type: "note"; text: string; tone?: "good" | "bad" }
  | { type: "done"; messages: unknown[] };
/** What one reply did, for speaking it and for the "task done" alert. */
type Reply = { text: string; did: string[]; confirm: ConfirmItem[] | null; errors: string[] };

const SAVED = "innov-agent-chat";
const PREFS = "innov-agent-voice";
type Prefs = { speak: boolean; alerts: boolean; lang: ListenLang };

/** The chat kept in this tab, if any. Chat first draws after the owner taps the button, so this runs in the browser only. */
function restore(): { lines: Line[]; convo: unknown[]; confirm: ConfirmItem[] | null } {
  try {
    const got = JSON.parse(sessionStorage.getItem(SAVED) ?? "null") as { lines?: Line[]; convo?: unknown[]; confirm?: ConfirmItem[] | null } | null;
    if (got && Array.isArray(got.lines) && Array.isArray(got.convo) && got.convo.length) return { lines: got.lines, convo: got.convo, confirm: got.confirm ?? null };
  } catch {}
  return { lines: [], convo: [], confirm: null };
}

/** Voice settings, kept on this Mac. Replies are read aloud unless the owner turns it off. */
function readPrefs(): Prefs {
  try {
    const got = JSON.parse(localStorage.getItem(PREFS) ?? "null") as Partial<Prefs> | null;
    return { speak: got?.speak ?? true, alerts: got?.alerts === true && canAlert() && Notification.permission === "granted", lang: got?.lang === "hi-IN" ? "hi-IN" : "en-IN" };
  } catch {
    return { speak: true, alerts: false, lang: "en-IN" };
  }
}

/** Fixed things the agent says in a spoken conversation, in the language it listens in. */
const SAY = {
  "en-IN": {
    hello: "Hello! I'm listening. Tell me what work to do, or say: brief me.",
    more: "Anything else?",
    tap: "Please check the screen, and tap Yes to go ahead, or No.",
    done: "Done.",
    bye: "Okay. Tap Talk whenever you need me.",
    quiet: "I didn't hear anything, so I've stopped listening. Tap Talk when you need me.",
  },
  "hi-IN": {
    hello: "नमस्ते! बोलिए, क्या काम करना है? आज का हाल सुनना हो तो बोलिए: आज का हाल बताओ।",
    more: "और कुछ?",
    tap: "स्क्रीन पर देखकर हाँ या ना दबाइए।",
    done: "हो गया।",
    bye: "ठीक है। जब ज़रूरत हो, Talk दबाइए।",
    quiet: "कुछ सुनाई नहीं दिया, इसलिए सुनना बंद कर दिया है। ज़रूरत हो तो Talk दबाइए।",
  },
} as const;

function Chat({ open, onUnread, onReveal }: { open: boolean; onUnread: () => void; onReveal: () => void }) {
  const router = useRouter();
  const [saved] = useState(restore);
  const [lines, setLines] = useState<Line[]>(saved.lines);
  const [convo, setConvoState] = useState<unknown[]>(saved.convo);
  const [confirm, setConfirmState] = useState<ConfirmItem[] | null>(saved.confirm);
  const [status, setStatus] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [prefs, setPrefsState] = useState(readPrefs);
  const [can] = useState(() => ({ listen: canListen(), speak: canSpeak(), alert: canAlert() }));
  // A spoken back-and-forth (Talk), listening now, speaking now.
  const [talking, setTalking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ear = useRef<{ stop: () => void; cancel: () => void } | null>(null);
  // Read from refs in code that runs after a reply or a pause, when this render is old.
  const now = useRef({ convo: saved.convo, confirm: saved.confirm, busy: false, talking: false, open, prefs, misses: 0 });
  now.current.open = open;
  now.current.prefs = prefs;

  const setConvo = (m: unknown[]) => {
    now.current.convo = m;
    setConvoState(m);
  };
  const setConfirm = (c: ConfirmItem[] | null) => {
    now.current.confirm = c;
    setConfirmState(c);
  };
  const setPrefs = (p: Partial<Prefs>) => {
    const next = { ...now.current.prefs, ...p };
    now.current.prefs = next;
    setPrefsState(next);
    try {
      localStorage.setItem(PREFS, JSON.stringify(next));
    } catch {}
  };

  // The chat survives a page reload in this tab (PINs and passwords are not kept).
  useEffect(() => {
    try {
      if (!convo.length) sessionStorage.removeItem(SAVED);
      else sessionStorage.setItem(SAVED, JSON.stringify({ lines: lines.filter((l) => l.kind !== "share"), convo, confirm }));
    } catch {}
  }, [lines, convo, confirm]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines, status, confirm]);

  // Closing the panel stops listening: the microphone is never on with the chat hidden.
  useEffect(() => {
    if (!open && now.current.talking) endTalk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Leaving the page stops the microphone and the voice.
  useEffect(
    () => () => {
      ear.current?.cancel();
      stopSpeaking();
    },
    [],
  );

  const busy = status !== null;
  const add = (l: Line) => setLines((v) => [...v, l]);

  async function talk(body: { messages: unknown[]; approvals?: Record<string, boolean> }): Promise<Reply> {
    const ctrl = new AbortController();
    stop.current = ctrl;
    now.current.busy = true;
    setStatus("Thinking…");
    const reply: Reply = { text: "", did: [], confirm: null, errors: [] };
    let changed = false;
    let gap = false; // text after a tool call starts a new paragraph
    let botOpen = false; // the last line is this reply's text
    const say = (text: string) => {
      // Read now: React runs the update later, after more events may have arrived.
      const join = botOpen;
      const sep = gap;
      reply.text += (sep && reply.text.trim() ? "\n\n" : "") + text;
      setLines((v) => {
        const last = v.at(-1);
        if (join && last?.kind === "bot") return [...v.slice(0, -1), { kind: "bot", text: last.text + (sep && last.text.trim() ? "\n\n" : "") + text }];
        return [...v, { kind: "bot", text: text.replace(/^\s+/, "") }];
      });
      botOpen = true;
      gap = false;
    };
    const fail = (text: string) => {
      reply.errors.push(text);
      add({ kind: "error", text });
    };
    try {
      const res = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal });
      if (!res.ok || !res.body || !res.headers.get("content-type")?.includes("ndjson")) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        fail(j?.error ?? (res.status === 401 || res.redirected ? "Please sign in again." : "Couldn't reach the agent. Please try again."));
        return reply;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          if (!part.trim()) continue;
          const e = JSON.parse(part) as Event;
          if (e.type === "text") say(e.text);
          else if (e.type === "status") {
            setStatus(e.text);
            if (e.text === "Saving…") changed = true;
            gap = true;
          } else if (e.type === "did") {
            reply.did.push(e.text);
            add({ kind: "did", text: e.text });
            botOpen = false;
          } else if (e.type === "share") {
            add({ kind: "share", text: e.text });
            botOpen = false;
          } else if (e.type === "confirm") {
            reply.confirm = e.items;
            setConfirm(e.items);
          } else if (e.type === "error") fail(e.text);
          else if (e.type === "note") {
            add({ kind: "note", text: e.text, tone: e.tone });
            botOpen = false;
          } else if (e.type === "done") setConvo(e.messages);
        }
      }
    } catch (err) {
      fail((err as Error)?.name === "AbortError" ? "Stopped." : "The connection dropped. Please try again.");
    } finally {
      stop.current = null;
      now.current.busy = false;
      setStatus(null);
      // Pages behind the chat show the change straight away.
      if (changed) router.refresh();
    }
    return reply;
  }

  /** After a reply: tell the owner (dot, Mac notification), read it aloud, and in Talk listen again. */
  function finished(r: Reply) {
    const { open: isOpen, prefs: p, talking: inTalk } = now.current;
    const away = !isOpen || document.hidden;
    if (away) onUnread();
    if (away && r.did.length && p.alerts && can.alert && Notification.permission === "granted") {
      try {
        const n = new Notification(r.did.length === 1 ? "Task done" : `${r.did.length} tasks done`, {
          body: r.did.slice(0, 4).join("\n") + (r.did.length > 4 ? `\n…and ${r.did.length - 4} more` : ""),
          tag: "innov-agent",
        });
        n.onclick = () => {
          window.focus();
          onReveal();
          n.close();
        };
      } catch {}
    }
    if (r.errors.at(-1) === "Stopped.") return;
    if (!(p.speak || inTalk) || !can.speak) {
      if (inTalk && !r.confirm) listenNow();
      return;
    }
    const say = SAY[p.lang];
    const parts = [r.text.trim() || (r.did.length ? `${say.done} ${r.did.join(". ")}` : ""), ...r.errors];
    if (r.confirm) parts.push(`${r.confirm.map((c) => c.title).join(". ")}.`, say.tap);
    else if (inTalk && !r.errors.length) parts.push(say.more);
    voice(parts.filter(Boolean).join(" "), () => {
      // A change waiting for Yes or No needs a tap; listening starts again after it.
      if (now.current.talking && !now.current.confirm) listenNow();
    });
  }

  function voice(text: string, then?: () => void) {
    speak(text, {
      onStart: () => setSpeaking(true),
      onEnd: () => {
        setSpeaking(false);
        then?.();
      },
    });
  }

  function hush() {
    stopSpeaking();
    setSpeaking(false);
  }

  function listenNow() {
    if (!can.listen || now.current.busy) return;
    ear.current?.cancel();
    hush();
    setListening(true);
    setDraft("");
    ear.current = listen({
      lang: now.current.prefs.lang,
      onText: (t) => setDraft(t),
      onEnd: (t, problem) => {
        ear.current = null;
        setListening(false);
        if (problem) {
          add({ kind: "error", text: problem });
          endTalk();
          return;
        }
        if (t) {
          now.current.misses = 0;
          if (now.current.talking && isGoodbye(t)) {
            setDraft("");
            endTalk(true);
            return;
          }
          send(t);
          return;
        }
        // Nothing heard: in Talk listen once more, then stop.
        if (now.current.talking) {
          if (++now.current.misses < 2) return listenNow();
          endTalk();
          add({ kind: "note", text: "Stopped listening: I didn't hear anything." });
          if (now.current.prefs.speak) voice(SAY[now.current.prefs.lang].quiet);
        }
      },
    });
  }

  function startTalk() {
    primeSpeech();
    now.current.talking = true;
    now.current.misses = 0;
    setTalking(true);
    if (now.current.busy || now.current.confirm) return; // listening starts after the reply / the tap
    if (can.speak) voice(SAY[now.current.prefs.lang].hello, listenNow);
    else listenNow();
  }

  function endTalk(sayBye = false) {
    now.current.talking = false;
    setTalking(false);
    ear.current?.cancel();
    ear.current = null;
    setListening(false);
    hush();
    if (sayBye && can.speak) voice(SAY[now.current.prefs.lang].bye);
  }

  function send(text: string) {
    const t = text.trim();
    if (!t || now.current.busy) return;
    primeSpeech();
    hush();
    if (now.current.confirm) add({ kind: "note", text: "Not confirmed" });
    setConfirm(null);
    setDraft("");
    add({ kind: "me", text: t });
    talk({ messages: [...now.current.convo, { role: "user", content: t }] }).then(finished);
  }

  function answer(yes: boolean) {
    const waiting = now.current.confirm;
    if (!waiting || now.current.busy) return;
    primeSpeech();
    hush();
    const approvals = Object.fromEntries(waiting.map((c) => [c.id, yes]));
    add({ kind: "note", text: yes ? "You said yes" : "You said no", tone: yes ? "good" : "bad" });
    setConfirm(null);
    talk({ messages: now.current.convo, approvals }).then(finished);
  }

  function fresh() {
    stop.current?.abort();
    endTalk();
    setLines([]);
    setConvo([]);
    setConfirm(null);
    setDraft("");
    input.current?.focus();
  }

  async function toggleAlerts() {
    if (prefs.alerts) return setPrefs({ alerts: false });
    if (Notification.permission === "denied") {
      add({ kind: "note", text: "Notifications are blocked for this site. Allow them in the browser's site settings (the icon left of the address), then tap Alerts again.", tone: "bad" });
      return;
    }
    const answer = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    setPrefs({ alerts: answer === "granted" });
    if (answer === "granted") add({ kind: "note", text: "Alerts on: when a task is done while this tab is in the background, your Mac shows a notification.", tone: "good" });
  }

  const phase = listening ? "Listening… speak now" : busy ? "Working on it…" : speaking ? "Speaking…" : confirm ? "Tap Yes or No" : talking ? "Ready" : null;

  return (
    <>
      <Header connected onNew={lines.length ? fresh : undefined} />
      {(can.listen || can.speak) && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-line bg-surface-2 px-3 py-2" role="toolbar" aria-label="Voice">
          {can.listen && (
            <Chip on={talking} danger={talking} onClick={() => (talking ? endTalk() : startTalk())} label={talking ? "End talk" : "Talk"} icon={talking ? "end" : "mic"} />
          )}
          {talking ? (
            <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[12px] text-ink-2" role="status">
              {listening && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-critical" aria-hidden />}
              {phase}
            </span>
          ) : (
            <>
              {can.speak && (
                <Chip
                  on={prefs.speak}
                  onClick={() => {
                    if (prefs.speak) hush();
                    setPrefs({ speak: !prefs.speak });
                  }}
                  label="Speak"
                  icon={prefs.speak ? "sound" : "mute"}
                  title={prefs.speak ? "Replies are read aloud. Tap to turn off." : "Tap to have replies read aloud."}
                />
              )}
              {can.alert && <Chip on={prefs.alerts} onClick={toggleAlerts} label="Alerts" icon="bell" title="A Mac notification when a task is done while this tab is in the background." />}
              <span className="flex-1" />
            </>
          )}
          {can.listen && (
            <div className="flex shrink-0 overflow-hidden rounded-full border border-border text-[11.5px]" role="group" aria-label="Listen in">
              {(
                [
                  ["en-IN", "EN", "Listen in English"],
                  ["hi-IN", "हिं", "Listen in Hindi"],
                ] as const
              ).map(([code, short, name]) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={prefs.lang === code}
                  aria-label={name}
                  title={name}
                  onClick={() => setPrefs({ lang: code })}
                  className={`cursor-pointer px-2 py-1 font-medium ${prefs.lang === code ? "bg-gold text-white" : "text-ink-2 hover:bg-surface"}`}
                >
                  {short}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        {!lines.length ? (
          <>
            <div className="px-4 pb-3 pt-4">
              <h3 className="font-display text-[20px] font-semibold leading-tight">Welcome to Innov Creaton Agent</h3>
              <p className="mt-1 text-[13px] leading-snug text-ink-2">
                Type or talk: ask anything, or give me a task (add, change or assign). I do it straight away{can.speak ? ", tell you what I did" : " and show you what I did"}.
              </p>
              {can.listen && !talking && (
                <button type="button" onClick={startTalk} className="btn btn-gold mt-3 w-full justify-center gap-2">
                  <VoiceIcon name="mic" size={17} /> Talk to me
                </button>
              )}
            </div>
            <Rows
              items={STARTERS.map((x) => ({
                key: x.label,
                icon: x.icon,
                label: x.label,
                onClick: () => {
                  if (x.send) return send(x.text);
                  setDraft(x.text);
                  input.current?.focus();
                },
              }))}
            />
          </>
        ) : (
          <div className="space-y-3 px-4 py-4">
            {lines.map((l, i) => (
              <Bubble key={i} line={l} />
            ))}
            {confirm && (
              <div className={`rounded-xl border p-3 ${confirm.some((c) => c.danger) ? "border-critical/50 bg-critical/5" : "border-gold/50 bg-gold/5"}`}>
                <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-2">Please confirm</div>
                <ul className="mt-1.5 space-y-1.5">
                  {confirm.map((c) => (
                    <li key={c.id} className={`text-[13.5px] leading-snug ${c.danger ? "text-critical-ink" : ""}`}>
                      {c.title}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={busy} onClick={() => answer(true)} className={`btn btn-sm flex-1 justify-center ${confirm.some((c) => c.danger) ? "border-transparent! bg-critical! font-semibold text-white!" : "btn-gold"}`}>
                    Yes, do it
                  </button>
                  <button type="button" disabled={busy} onClick={() => answer(false)} className="btn btn-sm flex-1 justify-center">
                    No
                  </button>
                </div>
              </div>
            )}
            {status && (
              <div className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <span className="flex gap-0.5" aria-hidden>
                  {[0, 1, 2].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" style={{ animationDelay: `${d * 160}ms` }} />
                  ))}
                </span>
                {status}
              </div>
            )}
          </div>
        )}
      </div>
      <form
        className="flex shrink-0 items-end gap-2 border-t border-line p-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={input}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
          rows={1}
          maxLength={4000}
          readOnly={listening}
          placeholder={listening ? "Listening… speak now" : confirm ? "Or type something else…" : "Type a message…"}
          aria-label="Message"
          className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-border bg-surface-2 px-3 py-2 text-[16px] leading-snug outline-none md:text-[14px] [field-sizing:content] focus:border-gold"
        />
        {busy ? (
          <button type="button" onClick={() => stop.current?.abort()} className="btn h-10 shrink-0 px-3" aria-label="Stop">
            Stop
          </button>
        ) : (
          <>
            {can.listen && (
              <button
                type="button"
                onClick={() => {
                  if (listening) return ear.current?.stop();
                  primeSpeech();
                  listenNow();
                }}
                className={`btn grid h-10 w-10 shrink-0 place-items-center p-0 ${listening ? "animate-pulse border-transparent! bg-critical! text-white!" : ""}`}
                aria-label={listening ? "Stop listening and send" : "Speak a message"}
                aria-pressed={listening}
                title={listening ? "Stop listening and send" : "Speak a message"}
              >
                <VoiceIcon name={listening ? "end" : "mic"} size={18} />
              </button>
            )}
            <button type="submit" disabled={!draft.trim() || listening} className="btn btn-gold grid h-10 w-10 shrink-0 place-items-center p-0" aria-label="Send">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12h13M13 6l6 6-6 6" />
              </svg>
            </button>
          </>
        )}
      </form>
    </>
  );
}

function Chip({ on, onClick, label, icon, title, danger = false }: { on: boolean; onClick: () => void; label: string; icon: VoiceIconName; title?: string; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors ${
        danger ? "border-critical bg-critical text-white" : on ? "border-gold bg-gold/15 text-ink" : "border-border text-ink-2 hover:bg-surface"
      }`}
    >
      <VoiceIcon name={icon} size={14} />
      {label}
    </button>
  );
}

type VoiceIconName = "mic" | "end" | "sound" | "mute" | "bell";
function VoiceIcon({ name, size }: { name: VoiceIconName; size: number }) {
  const d = {
    mic: "M12 3.5a2.8 2.8 0 0 1 2.8 2.8v5.4a2.8 2.8 0 0 1-5.6 0V6.3A2.8 2.8 0 0 1 12 3.5zM6.5 11.2a5.5 5.5 0 0 0 11 0M12 16.8v3.7M9 20.5h6",
    end: "M7.5 7.5h9v9h-9z",
    sound: "M4.5 9.5h3l4-3.5v12l-4-3.5h-3zM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11",
    mute: "M4.5 9.5h3l4-3.5v12l-4-3.5h-3zM15.5 9.5l5 5M20.5 9.5l-5 5",
    bell: "M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 1.5H5zM10 20a2 2 0 0 0 4 0",
  }[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Bubble({ line }: { line: Line }) {
  if (line.kind === "me")
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-gold/15 px-3.5 py-2 text-[14px] leading-relaxed">{line.text}</div>
      </div>
    );
  if (line.kind === "note")
    return <div className={`text-center text-[12px] ${line.tone === "good" ? "text-good-ink" : line.tone === "bad" ? "text-critical-ink" : "text-ink-3"}`}>{line.text}</div>;
  if (line.kind === "did")
    return (
      <div className="flex items-start gap-2 rounded-xl border border-good/30 bg-good/5 px-3 py-2 text-[13px] leading-snug text-good-ink">
        <svg className="mt-0.5 shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        <span className="min-w-0 flex-1">
          <span className="sr-only">Done: </span>
          {line.text}
        </span>
      </div>
    );
  if (line.kind === "error") return <div className="rounded-xl border border-critical/40 bg-critical/5 px-3 py-2 text-[13px] text-critical-ink">{line.text}</div>;
  if (line.kind === "share") return <Share text={line.text} />;
  return <div className="text-[14px] leading-relaxed text-ink">{rich(line.text)}</div>;
}

function Share({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-gold/50 bg-surface-2 p-3">
      <div className="text-[12.5px] font-semibold">Send these details now</div>
      <p className="mt-0.5 text-[12px] text-ink-2">This is the only time the PIN or password is shown.</p>
      <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-border bg-surface px-3 py-2 font-sans text-[13px] leading-relaxed">{text}</pre>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          className="btn btn-sm flex-1 justify-center"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <a className="btn btn-sm btn-gold flex-1 justify-center" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      </div>
    </div>
  );
}

/** Claude's text with its simple formatting: paragraphs, "- " lists and **bold**. */
function rich(text: string): ReactNode {
  const blocks = text.trim().split(/\n{2,}/);
  return blocks.map((block, b) => {
    const rows = block.split("\n").map((r) => r.replace(/^#{1,6}\s+/, ""));
    const bullets = rows.every((r) => /^\s*([-*•]|\d+[.)])\s+/.test(r));
    if (bullets)
      return (
        <ul key={b} className="mt-2 space-y-1 first:mt-0">
          {rows.map((r, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-gold" aria-hidden>
                {/^\s*\d/.test(r) ? r.match(/\d+/)![0] + "." : "•"}
              </span>
              <span className="min-w-0 flex-1">{bold(r.replace(/^\s*([-*•]|\d+[.)])\s+/, ""))}</span>
            </li>
          ))}
        </ul>
      );
    return (
      <p key={b} className="mt-2 first:mt-0">
        {rows.map((r, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {bold(r)}
          </Fragment>
        ))}
      </p>
    );
  });
}

const bold = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

function Chevron({ back = false }: { back?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
