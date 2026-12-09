"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

export type ActionResult = { error?: string; message?: string } | void;

/** A button that opens a modal form. The form posts to a server action and closes on success. */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  children,
  submitLabel = "Save",
  triggerClassName = "btn",
  wide = false,
  defaultOpen = false,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  action: (fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  submitLabel?: string;
  triggerClassName?: string;
  wide?: boolean;
  defaultOpen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (defaultOpen && ref.current && !ref.current.open) ref.current.showModal();
  }, [defaultOpen]);

  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog ref={ref} className="modal" style={wide ? { width: "min(760px, calc(100vw - 32px))" } : undefined}>
        <form
          action={(fd) =>
            startTransition(async () => {
              setError(null);
              try {
                const res = await action(fd);
                if (res && res.error) {
                  setError(res.error);
                  return;
                }
                ref.current?.close();
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
            })
          }
        >
          <div className="border-b border-line px-5 py-4">
            <h3 className="text-base font-semibold">{title}</h3>
            {description && <p className="mt-1 text-[13px] text-ink-2">{description}</p>}
          </div>
          <div className="max-h-[65vh] overflow-y-auto px-5 py-4">{children}</div>
          {error && <p className="px-5 pb-2 text-sm text-critical-ink">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <button type="button" className="btn" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? "Saving…" : submitLabel}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** A single button that runs a server action, optionally after a confirm prompt. */
export function ActionButton({
  action,
  children,
  confirmText,
  className = "btn btn-sm",
  title,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  confirmText?: string;
  className?: string;
  title?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={pending}
        title={title}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          startTransition(async () => {
            const res = await action();
            setMsg(res && (res.error || res.message) ? (res.error ?? res.message ?? null) : null);
          });
        }}
      >
        {pending ? "…" : children}
      </button>
      {msg && <span className="text-xs text-ink-2">{msg}</span>}
    </>
  );
}

/** Upload a CSV to a server action. */
export function UploadForm({
  action,
  label,
  hint,
  children,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  label: string;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="space-y-2"
      action={(fd) =>
        startTransition(async () => {
          const res = await action(fd);
          if (res && res.error) setMsg({ ok: false, text: res.error });
          else setMsg({ ok: true, text: (res && res.message) || "Done." });
        })
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
        {children}
        <button type="submit" className="btn btn-sm" disabled={pending}>
          {pending ? "Uploading…" : label}
        </button>
      </div>
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
      {msg && <p className={`text-sm ${msg.ok ? "text-good-ink" : "text-critical-ink"}`}>{msg.text}</p>}
    </form>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}
