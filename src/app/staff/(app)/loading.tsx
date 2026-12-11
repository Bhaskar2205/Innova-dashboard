export default function Loading() {
  return (
    <div className="mx-auto max-w-xl animate-pulse px-4 pt-20" aria-busy="true" aria-label="Loading">
      <div className="mb-3 h-8 w-48 rounded-md bg-surface-2" />
      <div className="mb-6 h-4 w-72 rounded-md bg-surface-2" />
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-32 rounded-2xl border border-border bg-surface" />
        ))}
      </div>
    </div>
  );
}
