import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageLoader from "../components/PageLoader";
import { useAuth } from "../context/useAuth";

function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-3xl font-bold text-[#8B1A3A]">Access denied</h1>
      <p className="mt-3 text-gray-600">You don't have permission to view this page.</p>
      <Link to="/" className="mt-6 inline-block font-semibold text-[#8B1A3A] hover:underline">
        Back to home
      </Link>
    </div>
  );
}

/**
 * Administrators only. This is a courtesy for the UI: the real protection is on the server,
 * which rejects every admin API call from a non-admin regardless of what the browser shows.
 */
export default function AdminRoute({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return <PageLoader />;
  if (status === "anonymous") {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (user?.role !== "admin") return <AccessDenied />;
  return <>{children}</>;
}
