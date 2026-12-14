"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";

/** Signed-out visitors go to Sign in and come back to the same page afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { accessToken, isReady, signedOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isReady && !accessToken && signedOut) {
      router.replace("/");
      return;
    }
    if (isReady && !accessToken) {
      const here = pathname + window.location.search + window.location.hash;
      router.replace(`/login?returnTo=${encodeURIComponent(here)}`);
    }
  }, [accessToken, isReady, signedOut, router, pathname]);

  if (!isReady || !accessToken) {
    return (
      <div className="page" role="status" aria-label={isReady ? "Redirecting to sign in" : "Loading session"}>
        <div className="sk" style={{ height: 44, width: 240 }} />
      </div>
    );
  }
  return <>{children}</>;
}
