"use client";

import { useEffect, useRef, useState } from "react";

type Google = {
  ready(run: () => void): void;
  render(box: HTMLElement, options: { sitekey: string; theme: "dark"; callback: () => void }): number;
  reset(id: number): void;
  getResponse(id: number): string;
};
declare global {
  interface Window {
    grecaptcha?: Google;
  }
}

let loading: Promise<Google> | null = null;

/** Google's script, loaded once, and only on pages that show the tick box. */
function loadGoogle() {
  loading ??= new Promise<Google>((done, fail) => {
    const script = document.createElement("script");
    const failed = () => {
      loading = null;
      script.remove();
      fail(new Error("reCAPTCHA did not load"));
    };
    script.src = "https://www.google.com/recaptcha/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.grecaptcha ? window.grecaptcha.ready(() => done(window.grecaptcha!)) : failed());
    script.onerror = failed;
    document.head.append(script);
  });
  return loading;
}

/**
 * Google's "I'm not a robot" tick box, inside a sign-in form. Google adds its answer to the
 * form itself, and the server checks it (lib/recaptcha). An answer works once, so every
 * refused sign-in (a new `attempt`) clears the tick. Shows nothing without a key.
 */
export function RobotCheck({ siteKey, attempt }: { siteKey: string; attempt: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<number | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const outer = box.current;
    if (!siteKey || !outer) return;
    let gone = false;
    const holder = document.createElement("div");
    outer.append(holder);
    loadGoogle()
      .then((google) => {
        if (gone) return;
        // Google's box is always 304 x 78px; on a narrow phone it is shrunk to fit.
        const fit = Math.min(1, outer.clientWidth / 304);
        holder.style.cssText = `width:304px;height:78px;flex:none;transform:scale(${fit});transform-origin:top center`;
        outer.style.minHeight = outer.style.height = `${78 * fit}px`;
        widget.current = google.render(holder, { sitekey: siteKey, theme: "dark", callback: () => setNote("") });
      })
      .catch(() => {
        if (!gone) setNote("Google's robot check could not load. Check your internet, turn off any ad blocker here, then refresh.");
      });
    // Say it here, before sending, so the typed password isn't cleared. Only once: if the
    // box itself is broken (a wrong key), the next press is sent and the server decides.
    let told = false;
    const form = outer.closest("form");
    const stopUnticked = (e: Event) => {
      if (told || widget.current === null || window.grecaptcha?.getResponse(widget.current)) return;
      e.preventDefault();
      e.stopPropagation();
      told = true;
      setNote("Please tick “I'm not a robot” first.");
    };
    form?.addEventListener("submit", stopUnticked, true);
    return () => {
      gone = true;
      widget.current = null;
      form?.removeEventListener("submit", stopUnticked, true);
      holder.remove();
    };
  }, [siteKey]);

  useEffect(() => {
    if (attempt && widget.current !== null) window.grecaptcha?.reset(widget.current);
  }, [attempt]);

  if (!siteKey) return null;
  return (
    <div>
      <div ref={box} className="flex min-h-[78px] justify-center" />
      {note && (
        <p className="mt-2 text-center text-[13px] text-[#f3d79c]" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
