import { redirect } from "next/navigation";

// All CampusMart users share one wallet. Never show a fictitious seller balance.
export default function VendorWalletPage() {
  redirect("/wallet");
}
