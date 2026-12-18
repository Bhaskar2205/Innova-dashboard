"use client";

import { useEffect, useRef } from "react";

/**
 * The date and time on every printed page: "18-12-2026, TIME: 15-37-05" (day-month-year,
 * then hours-minutes-seconds on a 24-hour clock), small, at the bottom.
 *
 * Chrome and Edge (from version 131) print it in the page's bottom margin on every page, so
 * it never sits on top of anything. Other browsers can't write in the margin, so it is
 * printed once, as a line after everything else on the last page.
 */

const two = (n: number) => String(n).padStart(2, "0");

export function printStamp(d = new Date()) {
  return `${two(d.getDate())}-${two(d.getMonth() + 1)}-${d.getFullYear()}, TIME: ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;
}

/** Chromium 131 or later prints into the page margins (@page margin boxes). */
function marginBoxes() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return false;
  const m = /(?:Chrome|Chromium|CriOS|Edg)\/(\d+)/.exec(ua);
  return !!m && Number(m[1]) >= 131 && !/CriOS/.test(ua);
}

export function PrintStamp() {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const inMargin = marginBoxes();
    const style = document.createElement("style");
    style.id = "print-stamp";
    // Written straight into the page when printing starts, so it shows the time of printing.
    const onBefore = () => {
      const text = printStamp();
      if (inMargin) {
        style.textContent = `@page { margin-bottom: 11mm; @bottom-right { content: ${JSON.stringify(text)}; font: 7.5pt system-ui, sans-serif; color: #555; vertical-align: middle; } }`;
        // Last in the page, so it wins over a page's own @page margins.
        document.head.appendChild(style);
      } else if (line.current) {
        line.current.textContent = text;
      }
    };
    window.addEventListener("beforeprint", onBefore);
    return () => {
      window.removeEventListener("beforeprint", onBefore);
      style.remove();
    };
  }, []);
  // Shown on paper only, and only where the margin can't hold the time.
  return <div ref={line} className="print-stamp-line" aria-hidden />;
}
