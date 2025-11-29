"use client";

import { SessionProvider } from "next-auth/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { VendorProvider } from "./providers/vendor-context";
import { ThemeProvider } from "./providers/theme-provider";
import { NotificationProvider } from "./providers/notification-context";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            gcTime: 5 * 60 * 1000, // 5 minutes
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ThemeProvider>
          <NotificationProvider>
            <VendorProvider>{children}</VendorProvider>
          </NotificationProvider>
        </ThemeProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}
