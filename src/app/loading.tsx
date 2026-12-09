export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-2 h-7 w-56 rounded-md bg-surface-2" />
      <div className="mb-6 h-4 w-96 max-w-full rounded-md bg-surface-2" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[92px] rounded-xl border border-border bg-surface" />
        ))}
      </div>
      <div className="mt-5 h-72 rounded-xl border border-border bg-surface" />
    </div>
  );
}
