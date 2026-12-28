"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

export default function GlobalLoader() {
  const [phase, setPhase] = useState<"running" | "done" | "idle">("running");

  // This is a brief branding transition, not a network/data readiness gate.
  useEffect(() => {
    const finish = window.setTimeout(() => setPhase("done"), 450);
    const hide = window.setTimeout(() => setPhase("idle"), 650);
    return () => { window.clearTimeout(finish); window.clearTimeout(hide); };
  }, []);

  if (phase === "idle") return null;

  return (
    <div
      className={`cm20-loader pointer-events-none fixed inset-0 z-[999] flex items-center justify-center transition-opacity duration-300 ${phase === "done" ? "opacity-0" : "opacity-100"}`}
      role="status"
      aria-live="polite"
      aria-label="Loading CampusMart"
    >
      <div className="flex flex-col items-center">
        <div className="cm20-loader-mark flex h-[84px] w-[84px] items-center justify-center overflow-hidden rounded-[25px] shadow-xl">
          <Image src="/campusmart-logo.webp" width={84} height={84} alt="" priority className="h-full w-full object-cover" />
        </div>
        <p className="cm20-original-brand mt-5 text-[25px] font-black">Campus<span className="cm20-original-brand-accent">Mart</span></p>
        <p className="cm20-muted mt-1 text-xs">Your campus. Your marketplace.</p>
        <div className="mt-6 h-1 w-36 overflow-hidden rounded-full" style={{background:"var(--cm-border)"}}>
          <span className="cm20-loader-progress block h-full w-1/3 rounded-full bg-[#2d957d]" />
        </div>
      </div>
    </div>
  );
}
