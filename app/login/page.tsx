"use client";
import { useState } from "react";
import { supabase } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const sb = supabase();

  return (
    <main className="mx-auto grid min-h-screen max-w-md place-items-center p-6">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="font-display text-4xl">{sb ? "Sign in to ChatDuka" : "Demo mode"}</CardTitle>
          <CardDescription>
            {sb ? "We'll email you a sign-in link." : "No Supabase project is connected, so your shop is kept in this browser."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!sb ? (
            <Button asChild><a href="/dashboard">Open the shop counter</a></Button>
          ) : sent ? (
            <p>Check {email} for your sign-in link.</p>
          ) : (
            <form className="grid gap-3" onSubmit={async (e) => {
              e.preventDefault();
              setErr("");
              const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/dashboard` } });
              if (error) setErr(error.message); else setSent(true);
            }}>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="submit">Email me a link</Button>
              {err && <p className="text-destructive">{err}</p>}
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
