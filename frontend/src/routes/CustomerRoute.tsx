import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageLoader from "../components/PageLoader";
import { useAuth } from "../context/useAuth";

/** Booking pages belong to customer accounts; administrators manage bookings from the admin area instead. */
export default function CustomerRoute({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return <PageLoader />;
  if (status === "anonymous") {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (user?.role !== "customer") {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-[#8B1A3A]">Customer accounts only</h1>
        <p className="mt-3 text-gray-600">Administrators manage bookings from the admin dashboard.</p>
        <Link to="/admin" className="mt-6 inline-block font-semibold text-[#8B1A3A] hover:underline">
          Go to the admin dashboard
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
