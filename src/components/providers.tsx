"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "@/lib/auth/auth-context";
import { NotificationsProvider } from "@/lib/notifications/notifications-context";
import { PeopleProvider } from "@/lib/people/people-context";
import { ToastProvider } from "@/components/ui/toast";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>
        <PeopleProvider>
          <NotificationsProvider>{children}</NotificationsProvider>
        </PeopleProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
