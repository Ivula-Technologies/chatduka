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
          When customers write on your WhatsApp, ChatDuka answers for you in English or Swahili: prices, what&apos;s in stock,
          delivery fees. It takes the order, sends your M-Pesa details and puts the order on your board. You only step in when it asks.
        </p>
        <p className="mt-4 text-lg font-semibold">
          <Link href="/try" className="underline underline-offset-4">Chat with a sample shop and see it work →</Link>
        </p>
        <p className="mt-2 max-w-xl opacity-90">
          Sell services instead, like classes, websites or hair? ChatDuka answers what each costs, asks your questions and takes the booking.{" "}
          <Link href="/try?sample=services" className="underline underline-offset-4">Try a sample salon</Link>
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
