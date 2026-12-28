import { redirect } from "next/navigation";

// Retired duplicate route; keep old URLs working without exposing unused UI.
export default function RetiredPage() { redirect("/marketplace"); }
