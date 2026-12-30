import { redirect } from "next/navigation";

export default function Page() {
  redirect("/profile/settings#seller-access");
}
