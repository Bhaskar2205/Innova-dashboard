"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";

type Res = { error?: string; message?: string; share?: string } | void;

/**
 * A dialog for giving someone access (or a new PIN/password). After saving it does
 * not close: it shows the sign-in details ready to copy or send on WhatsApp, since
 * the PIN or password can't be shown again later.
 */
export function CredentialDialog({
  trigger,
  triggerClassName = "btn",
  title,
  description,
  action,
  children,
  submitLabel = "Save",
  shareTo,
}: {
  trigger: ReactNode;
  triggerClassName?: string;
  title: string;
  description?: ReactNode;
  action: (fd: FormData) => Promise<Res>;
  children: ReactNode;
  submitLabel?: string;
  /** Who the details are for, e.g. "the staff member". */
  shareTo: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const close = () => {
    ref.current?.close();
    setShare(null);
    setError(null);
    setCopied(false);
  };

  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog ref={ref} className="modal" onClose={() => setShare(null)}>
        {share ? (
          <div>
            <div className="border-b border-line px-5 py-4">
              <h3 className="text-base font-semibold">Saved. Send these details to {shareTo}</h3>
              <p className="mt-1 text-[13px] text-ink-2">The PIN or password is stored scrambled, so this is the only time it can be shown. Copy it or send it now.</p>
            </div>
            <div className="px-5 py-4">
              <pre className="whitespace-pre-wrap rounded-xl border border-border bg-surface-2 px-4 py-3 font-sans text-[14px] leading-relaxed">{share}</pre>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  await navigator.clipboard.writeText(share);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">
                Send on WhatsApp
              </a>
              <button type="button" className="btn btn-primary" onClick={close}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                setError(null);
                try {
                  const res = await action(fd);
                  if (res?.error) return setError(res.error);
                  if (res?.share) setShare(res.share);
                  else close();
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              });
            }}
          >
            <div className="border-b border-line px-5 py-4">
              <h3 className="text-base font-semibold">{title}</h3>
              {description && <p className="mt-1 text-[13px] text-ink-2">{description}</p>}
            </div>
            <div className="max-h-[65vh] overflow-y-auto px-5 py-4">{children}</div>
            {error && <p className="px-5 pb-2 text-sm text-critical-ink">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={pending}>
                {pending ? "Saving…" : submitLabel}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

/**
 * A full-width form for the staff and client portals. Shows the result above the
 * button; clears the form after a successful save, keeps what was typed after an error.
 */
export function EntryForm({
  action,
  children,
  submitLabel = "Save",
  compact = false,
  onDone,
}: {
  action: (fd: FormData) => Promise<Res>;
  children: ReactNode;
  submitLabel?: string;
  compact?: boolean;
  onDone?: "reset" | "keep";
}) {
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className={compact ? "flex flex-wrap items-end gap-2" : "space-y-4"}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          try {
            const res = await action(fd);
            if (res?.error) return setState({ ok: false, text: res.error });
            setState({ ok: true, text: res?.message ?? "Saved." });
            if (onDone !== "keep") form.reset();
          } catch (err) {
            setState({ ok: false, text: err instanceof Error ? err.message : String(err) });
          }
        });
      }}
    >
      {children}
      {state && !compact && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-[14px] ${state.ok ? "border-[rgba(10,172,35,0.3)] bg-[rgba(10,172,35,0.07)] text-good-ink" : "border-[rgba(208,59,59,0.3)] bg-[rgba(208,59,59,0.06)] text-critical-ink"}`}
        >
          {state.ok ? "✓ " : ""}
          {state.text}
        </div>
      )}
      <button type="submit" className={compact ? "btn btn-sm btn-primary" : "btn btn-gold h-12 w-full justify-center text-[15px]"} disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </button>
      {state && compact && <span className={`text-[12.5px] ${state.ok ? "text-good-ink" : "text-critical-ink"}`}>{state.text}</span>}
    </form>
  );
}
