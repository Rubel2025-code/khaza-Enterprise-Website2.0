/** Shown instead of the app when VITE_API_BASE_URL is missing or invalid (instead of a blank page). */
export default function ConfigError({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F5F2] px-4">
      <div className="max-w-lg rounded-3xl bg-white p-8 text-center shadow-xl">
        <h1 className="text-2xl font-bold text-[#8B1A3A]">Site configuration problem</h1>
        <p className="mt-3 text-sm text-gray-600">
          {import.meta.env.DEV ? message : "This site is temporarily unavailable. Please try again later."}
        </p>
      </div>
    </div>
  );
}
