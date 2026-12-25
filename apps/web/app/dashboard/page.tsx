"use client";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import Dashboard from "@/components/Dashboard";
import { Button } from "@/components/ui/button";
import { LIVE } from "@/lib/env";
import { useEffect, useState } from "react";
import { useDemoShop, useLiveShop, type DemoSample } from "@/lib/shop-api";

export default function Page() {
  return LIVE ? <Live /> : <Demo />;
}

function Demo() {
  const [sample, setSample] = useState<DemoSample>("shop");
  useEffect(() => { if (new URLSearchParams(location.search).get("sample") === "services") setSample("services"); }, []);
  const api = useDemoShop(sample);
  return api ? <Dashboard api={api} /> : <main className="p-6">Loading your shop…</main>;
}

function Live() {
  return (
    <>
      <AuthLoading><main className="p-6">Loading…</main></AuthLoading>
      <Unauthenticated>
        <main className="bg-primary text-primary-foreground grid min-h-screen place-items-center p-6">
          <div className="max-w-md text-center">
            <p className="font-display text-2xl">ChatDuka</p>
            <h1 className="font-display mt-4 text-5xl leading-none">Sign in to your shop counter</h1>
            <SignInButton mode="modal"><Button variant="secondary" size="lg" className="mt-8">Sign in</Button></SignInButton>
          </div>
        </main>
      </Unauthenticated>
      <Authenticated><SignedInDashboard /></Authenticated>
    </>
  );
}

function SignedInDashboard() {
  const api = useLiveShop();
  return api ? <Dashboard api={api} account={<UserButton />} /> : <main className="p-6">Loading your shop…</main>;
}
