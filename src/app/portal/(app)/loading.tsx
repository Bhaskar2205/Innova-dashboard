export default function Loading() {
  return (
    <div className="mx-auto max-w-[1120px] animate-pulse px-4 pt-24 md:px-8" aria-busy="true" aria-label="Loading">
      <div className="mb-3 h-9 w-64 rounded-md bg-surface-2" />
      <div className="mb-6 h-4 w-80 rounded-md bg-surface-2" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-2xl border border-border bg-surface" />
        ))}
      </div>
      <div className="mt-5 h-72 rounded-2xl border border-border bg-surface" />
    </div>
  );
}
