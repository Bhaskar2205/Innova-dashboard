"use client";

/**
 * Voice for the owner's agent (agent-chat), using what the browser has built in: no key,
 * no cost. Listening turns speech into text (Chrome and Safari; Chrome sends the sound to
 * Google, Safari to Apple). Speaking reads the agent's replies aloud with the Mac's own
 * voices: an Indian English voice, or a Hindi one for Hindi text.
 */

export type ListenLang = "en-IN" | "hi-IN";

type Alternative = { transcript: string };
type Result = { isFinal: boolean; 0: Alternative; length: number };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = () => !!recognitionCtor();
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
export const canAlert = () => typeof window !== "undefined" && "Notification" in window;

/* ---------------- speaking ---------------- */

const HINDI = /[\u0900-\u097F]/;

function pickVoice(lang: ListenLang): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis.getVoices();
  const norm = (l: string) => l.replace("_", "-").toLowerCase();
  const exact = all.filter((v) => norm(v.lang) === lang.toLowerCase());
  const liked = lang === "hi-IN" ? /lekha|kiyara|google/i : /isha|veena|neel|rishi|google/i;
  if (exact.length) return exact.find((v) => liked.test(v.name)) ?? exact[0];
  if (lang === "hi-IN") return null;
  // No Indian English voice on this Mac: a British, then any English one.
  return all.find((v) => norm(v.lang) === "en-gb") ?? all.find((v) => norm(v.lang).startsWith("en")) ?? null;
}

/** The reply as it should sound: no stars, bullets or arrows; "₹5,000" read as rupees. */
export function forSpeech(text: string): string {
  const hindi = HINDI.test(text);
  return text
    .replace(/https?:\/\/\S+/g, hindi ? "लिंक" : "the link")
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*([-*•]|\d+[.)])\s+(.*)$/gm, (_m, _b, rest: string) => (/[.!?।:]$/.test(rest.trim()) ? rest : `${rest}.`))
    .replace(/₹\s?([\d,]+(?:\.\d+)?)/g, (_m, n: string) => `${n} ${hindi ? "रुपये" : "rupees"}`)
    .replace(/\s*(→|->)\s*/g, hindi ? " फिर " : " then ")
    .replace(/[|•·]/g, ", ")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Pieces short enough for Chrome, which stops a long sentence after about 15 seconds. */
function pieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?।])\s+/)) {
    let rest = sentence.trim();
    while (rest.length > 220) {
      const at = Math.max(rest.lastIndexOf(", ", 220), rest.lastIndexOf(" ", 220));
      const cutAt = at > 60 ? at + 1 : 220;
      out.push(rest.slice(0, cutAt).trim());
      rest = rest.slice(cutAt).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

// Chrome drops the end-of-speech signal of an utterance nothing refers to any more.
let queue: SpeechSynthesisUtterance[] = [];
let round = 0;

/**
 * Read text aloud. `onEnd` runs once when it has finished or could not play; not when
 * stopSpeaking() or a newer speak() cut it off.
 */
export function speak(text: string, hooks: { onStart?: () => void; onEnd?: () => void } = {}) {
  const said = forSpeech(text);
  const mine = ++round;
  let ended = false;
  const end = () => {
    if (ended || mine !== round) return;
    ended = true;
    queue = [];
    hooks.onEnd?.();
  };
  if (!canSpeak() || !said) return end();
  const synth = window.speechSynthesis;
  const parts = pieces(said);
  queue = parts.map((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    const lang: ListenLang = HINDI.test(p) ? "hi-IN" : "en-IN";
    u.lang = lang;
    const voice = pickVoice(lang);
    if (voice) u.voice = voice;
    u.rate = 1;
    if (i === 0) u.onstart = () => mine === round && hooks.onStart?.();
    if (i === parts.length - 1) u.onend = end;
    u.onerror = (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled") console.warn("Voice: could not speak", e.error);
      end();
    };
    return u;
  });
  const start = () => {
    if (mine !== round) return;
    for (const u of queue) synth.speak(u);
  };
  // Chrome may drop speech queued in the same moment as a cancel.
  if (synth.speaking || synth.pending) {
    synth.cancel();
    setTimeout(start, 80);
  } else start();
  // If the browser never says it finished, carry on once it has gone quiet.
  const check = () => {
    if (ended || mine !== round) return;
    if (synth.speaking) setTimeout(check, 1000);
    else end();
  };
  setTimeout(check, said.length * 70 + 3000);
}

export function stopSpeaking() {
  round++;
  queue = [];
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Safari plays speech later only if it was started once from a tap: call this inside the tap. */
export function primeSpeech() {
  if (!canSpeak()) return;
  window.speechSynthesis.getVoices();
  if (window.speechSynthesis.speaking) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  window.speechSynthesis.speak(u);
}

if (typeof window !== "undefined" && canSpeak()) {
  // The list of voices fills in a moment after the page opens.
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices());
}

/* ---------------- listening ---------------- */

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked for this site. Click the microphone or lock icon in the address bar, allow the microphone, and try again.",
  "service-not-allowed": "This browser won't listen here. In Safari, turn on Dictation (System Settings → Keyboard), or use Chrome.",
  "audio-capture": "No microphone was found. Check that one is connected and allowed in System Settings → Privacy & Security → Microphone.",
  network: "Listening needs the internet. Check the connection and try again.",
  "language-not-supported": "This browser can't listen in that language. Switch to English (EN) and try again.",
};

/**
 * Listen until the owner stops talking for two seconds (or says nothing for ten).
 * `onText` gets the words so far; `onEnd` the final words, and a problem in plain words
 * if listening failed ("" when nothing was heard). Returns a function that stops early.
 */
export function listen(opts: { lang: ListenLang; onText: (text: string) => void; onEnd: (text: string, problem?: string) => void }): { stop: () => void; cancel: () => void } {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    opts.onEnd("", "This browser can't listen. Please use Chrome or Safari on the Mac.");
    return { stop() {}, cancel() {} };
  }
  const rec = new Ctor();
  rec.lang = opts.lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let words = "";
  let problem: string | undefined;
  let cancelled = false;
  let finished = false;
  let quiet = setTimeout(() => rec.stop(), 10_000);

  rec.onresult = (e) => {
    let final = "";
    let draft = "";
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else draft += r[0].transcript;
    }
    words = `${final} ${draft}`.replace(/\s+/g, " ").trim();
    opts.onText(words);
    clearTimeout(quiet);
    quiet = setTimeout(() => rec.stop(), 2000);
  };
  rec.onerror = (e) => {
    if (e.error !== "no-speech" && e.error !== "aborted") problem = PROBLEMS[e.error] ?? `Listening stopped (${e.error}). Please try again.`;
  };
  rec.onend = () => {
    clearTimeout(quiet);
    if (finished) return;
    finished = true;
    if (!cancelled) opts.onEnd(words, problem);
  };
  try {
    rec.start();
  } catch {
    finished = true;
    clearTimeout(quiet);
    opts.onEnd("", "The microphone is busy. Please try again.");
  }
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {}
    },
    cancel: () => {
      cancelled = true;
      clearTimeout(quiet);
      try {
        rec.abort();
      } catch {}
    },
  };
}

/** "Stop", "bas", "thank you"… said on its own ends a spoken conversation. */
export const isGoodbye = (t: string) =>
  /^(ok(ay)?\s+)?(stop( listening)?|bas( karo)?|band karo|ruko|ruk jao|that'?s all|that is all|thank you|thanks|bye|goodbye|dhanyavaad|shukriya|बस|बस करो|बंद करो|रुको|धन्यवाद|शुक्रिया|थैंक यू)[.!।\s]*$/i.test(t.trim());
