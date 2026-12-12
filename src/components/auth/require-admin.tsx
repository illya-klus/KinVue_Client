"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { Notice } from "@/components/ui/states";
import { RequireAuth } from "./require-auth";

/** UI gate only; the Gateway and Movie service enforce the admin scope. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return (
    <RequireAuth>
      {isAdmin ? (
        children
      ) : (
        <div className="page">
          <Notice tone="err" icon="lock" title="Forbidden">
            Admin access is required for this page.
          </Notice>
        </div>
      )}
    </RequireAuth>
  );
}
