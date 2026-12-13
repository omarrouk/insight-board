"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useAuthStore } from "@/lib/store";

export default function Providers({ children }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: (count, error) => error.response?.status !== 401 && count < 1,
            staleTime: 5 * 60 * 1000, // 5 minutes
          },
        },
      })
  );

  useEffect(() => useAuthStore.subscribe((next, previous) => {
    if (previous.token && previous.token !== next.token) {
      queryClient.removeQueries({ queryKey: ["account", previous.user?.id] });
    }
  }), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
