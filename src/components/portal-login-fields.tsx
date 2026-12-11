const ICONS = {
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
};

/** A dark, gold-edged input with an icon, for the portal sign-in screens. */
export function LoginField({
  icon,
  name,
  label,
  type = "text",
  ...rest
}: { icon: keyof typeof ICONS; name: string; label: string; type?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "type">) {
  return (
    <div className="relative">
      <label className="sr-only" htmlFor={`f-${name}`}>
        {label}
      </label>
      <svg
        className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-gold-2"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {ICONS[icon]}
      </svg>
      <input
        id={`f-${name}`}
        name={name}
        type={type}
        required
        className="h-[52px] w-full rounded-xl border border-[rgba(216,174,99,0.35)] bg-[rgba(255,248,235,0.05)] pl-12 pr-4 text-[15px] tracking-wide text-[#f7e8c4] outline-none backdrop-blur transition-[border-color,box-shadow] placeholder:text-[rgba(247,232,196,0.4)] focus:border-[#d8ae63] focus:shadow-[0_0_0_4px_rgba(216,174,99,0.15)]"
        {...rest}
      />
    </div>
  );
}

export function LoginButton({ pending, label = "Enter" }: { pending: boolean; label?: string }) {
  return (
    <button type="submit" className="btn btn-gold h-[50px] w-full justify-center text-[14px] uppercase tracking-[0.12em]" disabled={pending}>
      {pending ? "Opening…" : label}
    </button>
  );
}
