import { errorText } from "../utils/formErrors";

/** Failed request: a plain message and a way to retry (instead of an empty page). */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-xl px-6 py-16 text-center">
      <p className="text-base font-semibold text-gray-800">{errorText(error)}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-full bg-[#8B1A3A] px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#6B1229]"
      >
        Try again
      </button>
    </div>
  );
}

export function EmptyState({ message, actionLabel, onAction }: { message: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="py-20 text-center text-base text-gray-400">
      <p>{message}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="mt-3 font-semibold text-[#8B1A3A] hover:underline">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** Placeholder cards with the real card's proportions, shown while the fleet loads. */
export function VehicleGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading vehicles"
      className="mx-auto grid max-w-7xl grid-cols-1 gap-7 px-6 pb-16 pt-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse overflow-hidden rounded-[26px] bg-[#5A1028]/10">
          <div className="h-[200px] bg-[#5A1028]/10" />
          <div className="space-y-3 p-6">
            <div className="h-3 w-1/3 rounded bg-[#5A1028]/15" />
            <div className="h-6 w-2/3 rounded bg-[#5A1028]/15" />
            <div className="h-3 w-full rounded bg-[#5A1028]/10" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-2xl bg-gray-200" />
      ))}
    </div>
  );
}
