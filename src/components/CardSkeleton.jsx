export default function CardSkeleton({ count = 6 }) {
  return (
    <div aria-busy="true" aria-label="Loading content" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-2xl border border-gold-400/25 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.25)]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="h-6 w-24 rounded-full bg-cream" />
            <div className="h-6 w-20 rounded-full bg-ivory" />
          </div>
          <div className="mt-4 h-6 w-3/4 rounded-lg bg-cream" />
          <div className="mt-3 space-y-2">
            <div className="h-4 w-full rounded bg-ivory" />
            <div className="h-4 w-5/6 rounded bg-ivory" />
          </div>
          <div className="mt-5 flex gap-2 border-t border-gold-400/15 pt-4">
            <div className="h-8 w-24 rounded-xl bg-cream" />
            <div className="h-8 w-20 rounded-xl bg-ivory" />
          </div>
        </div>
      ))}
    </div>
  )
}
