import type { Metadata } from "next";
import TryChat from "./TryChat";

export const metadata: Metadata = {
  title: "Try ChatDuka: chat with a sample shop",
  description: "Write to a sample bakery as a customer and watch ChatDuka answer, take the order and ask for M-Pesa.",
};

export default function Page() {
  return <TryChat />;
}
