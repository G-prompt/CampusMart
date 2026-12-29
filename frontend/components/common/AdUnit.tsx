"use client";
import Script from "next/script";
import { useRef } from "react";
export default function AdUnit() {
  const ref = useRef<HTMLModElement>(null);
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
    slot = process.env.NEXT_PUBLIC_ADSENSE_HOME_SLOT;
  if (
    !client ||
    !slot ||
    !/^ca-pub-\d{16}$/.test(client) ||
    !/^\d+$/.test(slot)
  )
    return null;
  return (
    <aside
      aria-label="Advertisement"
      className="main-container py-6 text-center"
    >
      <small>Advertisement</small>
      <ins
        className="adsbygoogle"
        ref={ref}
        style={{ display: "block" }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
      <Script
        strategy="afterInteractive"
        crossOrigin="anonymous"
        src={
          "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" +
          client
        }
        onReady={() => {
          const el = ref.current;
          if (!el || el.dataset.loaded) return;
          el.dataset.loaded = "1";
          const w = window as Window & { adsbygoogle?: object[] };
          (w.adsbygoogle = w.adsbygoogle || []).push({});
        }}
      />
    </aside>
  );
}
