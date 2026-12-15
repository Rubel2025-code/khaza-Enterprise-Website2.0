import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import PageLoader from "../components/PageLoader";
import { useAuth } from "../context/useAuth";

/** Any signed-in user. Visitors are sent to /login and returned here afterwards. */
export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <PageLoader />;
  if (status === "anonymous") {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <>{children}</>;
}
