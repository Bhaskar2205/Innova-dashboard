import type { SheetPhotoStatus } from "@/lib/photos";

/** "230 photos · 10 Dec, 14:05" or what went wrong, in India time. */
export function SheetPhotoLine({ s }: { s: SheetPhotoStatus }) {
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
  const count = s.skus + s.lines + s.samples;
  if (s.error && !s.fetchedAt) return <span className="text-critical-ink">not fetched yet: {s.error}. Trying again within the hour.</span>;
  if (!s.fetchedAt && s.earlierSync) return <span>from the last sync, {when(s.earlierSync)}</span>;
  if (!s.fetchedAt) return <span>waiting to be fetched</span>;
  return (
    <span>
      {count.toLocaleString("en-IN")} photos · fetched {when(s.fetchedAt)}
      {s.note && ` · ${s.note}`}
      {s.error && <span className="text-critical-ink"> · last try failed, trying again within the hour</span>}
    </span>
  );
}
