"use client";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { CLERK_KEY, CONVEX_URL, LIVE } from "@/lib/env";

const convex = LIVE ? new ConvexReactClient(CONVEX_URL!) : null;

export function Providers({ children }: { children: React.ReactNode }) {
  if (!convex) return <>{children}</>;
  return (
    <ClerkProvider publishableKey={CLERK_KEY}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
