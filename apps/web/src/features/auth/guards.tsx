import { Navigate, Outlet, useLocation } from "react-router";
import { useSession } from "./session";

function FullPageSpinner() {
  return (
    <div className="grid min-h-svh place-items-center" role="status" aria-label="Loading">
      <span className="size-6 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
    </div>
  );
}

/** Pages for logged-in users. Anyone else is sent to /login, then brought back. */
export function RequireAuth() {
  const { data: me, isPending } = useSession();
  const location = useLocation();
  if (isPending) return <FullPageSpinner />;
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Login and register: a logged-in user goes straight to the dashboard. */
export function GuestOnly() {
  const { data: me, isPending } = useSession();
  if (isPending) return <FullPageSpinner />;
  if (me) return <Navigate to="/" replace />;
  return <Outlet />;
}
