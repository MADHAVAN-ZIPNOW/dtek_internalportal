"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import type { SessionUser } from "@/lib/session";

const UserContext = React.createContext<SessionUser | null>(null);
export const useUser = () => {
  const u = React.useContext(UserContext);
  if (!u) throw new Error("useUser outside of the portal");
  return u;
};

export function UserProvider({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

export function Providers({ children, user }: { children: React.ReactNode; user?: SessionUser | null }) {
  const [client] = React.useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } }));
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <UserContext.Provider value={user ?? null}>{children}</UserContext.Provider>
        <Toaster position="top-right" richColors closeButton />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
