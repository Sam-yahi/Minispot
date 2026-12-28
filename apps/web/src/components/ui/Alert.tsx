import type { ReactNode } from "react";

/** A form-level error. role="alert" makes screen readers announce it. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2.5 text-sm text-danger"
    >
      {children}
    </div>
  );
}
