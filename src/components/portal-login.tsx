import type { ReactNode } from "react";
import { BrandMark } from "./icons";
import { Lozenge } from "./jewel";

/** Sign-in screen shared by the staff and client portals: onyx and gold, like the owner's. */
export function PortalLogin({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="onyx-panel fixed inset-0 z-50 overflow-y-auto">
      <div className="jaali pointer-events-none absolute inset-0 opacity-[0.1]" aria-hidden />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(216,174,99,0.35), transparent 65%)" }}
        aria-hidden
      />
      <main className="relative grid min-h-full place-items-center px-4 py-10">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex flex-col items-center text-center">
            <BrandMark size={60} />
            <h1 className="font-display text-gold-leaf mt-5 whitespace-nowrap text-[30px] font-semibold uppercase leading-none tracking-[0.16em] sm:text-[34px]">Innov Creaton</h1>
            <div className="mt-3.5 flex items-center gap-2.5 text-[10.5px] font-medium uppercase tracking-[0.32em] text-[#f7e8c4]">
              <Lozenge size={5} className="text-gold-2" />
              {label}
              <Lozenge size={5} className="text-gold-2" />
            </div>
            <p className="mt-2 text-[12.5px] text-onyx-ink-2">{hint}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
