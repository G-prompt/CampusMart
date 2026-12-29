"use client";
import { useState } from "react";
export default function ShortRef({ value }: { value?: string | null }) {
  const [copied, set] = useState(false);
  if (!value) return null;
  return (
    <button
      type="button"
      title={value + " · Copy reference"}
      aria-label={"Copy reference " + value}
      className="font-mono underline decoration-dotted underline-offset-4"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set(true);
          setTimeout(() => set(false), 1600);
        } catch {
          window.prompt("Copy reference", value);
        }
      }}
    >
      {copied
        ? "Copied"
        : value.length > 16
          ? value.slice(0, 5) + "…" + value.slice(-8)
          : value}
    </button>
  );
}
