export default function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-[#8B1A3A]">
      <span className="h-10 w-10 animate-spin rounded-full border-4 border-[#8B1A3A]/20 border-t-[#8B1A3A]" />
      <span className="text-sm font-semibold">{label}</span>
    </div>
  );
}
