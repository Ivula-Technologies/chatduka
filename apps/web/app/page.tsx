import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LIVE } from "@/lib/env";

export default function Home() {
  return (
    <main className="bg-primary text-primary-foreground min-h-screen">
      <div className="mx-auto max-w-5xl px-5 py-16">
        <p className="font-display text-2xl">ChatDuka</p>
        <h1 className="font-display mt-10 text-5xl leading-[1.05] sm:text-7xl">
          Your shop already lives in WhatsApp. Now it runs there too.
        </h1>
        <p className="mt-6 max-w-xl text-lg opacity-90">
          Paste a customer&apos;s chat and get an order. Paste the M-Pesa message and it marks the right order paid.
          Send confirmations, payment reminders and delivery updates in one tap. Share a catalog link customers order from.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild variant="secondary" size="lg"><Link href="/dashboard">Open the shop counter</Link></Button>
          {/* The sample shop only exists in demo mode. */}
          {!LIVE && <Button asChild variant="outline" size="lg" className="text-foreground"><Link href="/s/demo">See the customer catalog</Link></Button>}
        </div>
      </div>
    </main>
  );
}
