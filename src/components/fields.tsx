import type { ReactNode } from "react";

export function Field({
  label,
  name,
  defaultValue,
  type = "text",
  required,
  placeholder,
  step,
  span2,
  hint,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  type?: string;
  required?: boolean;
  placeholder?: string;
  step?: string;
  span2?: boolean;
  hint?: ReactNode;
}) {
  return (
    <label className={`field ${span2 ? "col-span-2" : ""}`}>
      {label}
      <input
        className="input"
        name={name}
        type={type}
        defaultValue={defaultValue ?? ""}
        required={required}
        placeholder={placeholder}
        step={step ?? (type === "number" ? "any" : undefined)}
      />
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export function SelectField({
  label,
  name,
  defaultValue,
  options,
  span2,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  options: (string | { value: string | number; label: string })[];
  span2?: boolean;
}) {
  return (
    <label className={`field ${span2 ? "col-span-2" : ""}`}>
      {label}
      <select className="input" name={name} defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}>
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}

export function TextArea({ label, name, defaultValue, rows = 3 }: { label: string; name: string; defaultValue?: string; rows?: number }) {
  return (
    <label className="field col-span-2">
      {label}
      <textarea className="input" name={name} rows={rows} defaultValue={defaultValue ?? ""} />
    </label>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

/** Suggestions for free-text inputs, shared by id. */
export function DataList({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {[...new Set(values.filter(Boolean))].sort().map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
