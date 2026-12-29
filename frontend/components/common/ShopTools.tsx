"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { categories, serviceCategories } from "@/lib/products";
const paths = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0M15 10a3 3 0 11-6 0 3 3 0 116 0",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  share: "M12 15V3m-5 5 5-5 5 5M5 11H3v10h18V11h-2",
  gear: "M9 3h6l1 3 3 1 2 4-2 2v3l-4 4-3-1-3 1-4-4v-3l-2-2 2-4 3-1zM15.5 12a3.5 3.5 0 11-7 0 3.5 3.5 0 117 0",
  box: "M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10M7 5l10 5",
  heart: "M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5Z",
  wallet: "M21 8H5a2 2 0 010-4h13v4M3 6v13h18V8m0 4h-6v4h6",
  help: "M3 15v-3a9 9 0 0118 0v4M3 12h4v6H3zM21 12h-4v6h4l-3 3h-5",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  food: "M4 3v6q3 5 6 0V3M7 3v18M19 21V3q-6 4-5 11h5",
  fashion: "M9 4l-6 3 2 5 3-1v10h8V11l3 1 2-5-6-3q-3 6-6 0Z",
  tech: "M3 4h18v13H3zM1 20h22",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  home: "M2 11l10-9 10 9M5 9v12h14V9M10 21v-7h4v7",
  bag: "M4 8h16l1 13H3ZM8 10V6a4 4 0 018 0v4",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  pause: "M9 5v14m6-14v14",
  play: "M7 4v16l12-8Z",
};
export function Icon({
  name,
  size = 18,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill={name === "star" ? "currentColor" : "none"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Place({
  code,
  campus,
}: {
  code?: string | null;
  campus?: string | null;
}) {
  const v =
    code ||
    campus
      ?.replace(/university of port harcourt/i, "UNIPORT")
      .replace(/rivers state university/i, "RSU");
  return v ? (
    <span className="cm-place" title={campus || v}>
      <Icon name="pin" size={13} />
      {v.length > 12
        ? v
            .split(/\s+/)
            .filter((w) => !/^(of|the|and)$/i.test(w))
            .map((w) => w[0])
            .join("")
            .toUpperCase()
        : v}
    </span>
  ) : null;
}
export function Share() {
  const [msg, set] = useState("");
  return (
    <button
      className="cm-round"
      aria-label="Share"
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ url: location.href });
          else {
            await navigator.clipboard.writeText(location.href);
            set("Copied");
            setTimeout(() => set(""), 1600);
          }
        } catch {}
      }}
    >
      {msg || <Icon name="share" />}
    </button>
  );
}
type Banner = { slot: number; label: string; image: string; href: string };
export function ShopAds() {
  const [ads, set] = useState<Banner[]>([]),
    [index, go] = useState(0),
    [paused, pause] = useState(false);
  useEffect(() => {
    pause(matchMedia("(prefers-reduced-motion: reduce)").matches);
    fetch(
      (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
        "/api/sponsored/banners",
      { cache: "no-store" },
    )
      .then((r) => r.json())
      .then((d) => set(d.banners || []))
      .catch(() => {});
  }, []);
  const n = ads.length;
  useEffect(() => {
    if (!n || paused) return;
    const t = setInterval(() => go((i) => i + 1), 5500);
    return () => clearInterval(t);
  }, [n, paused]);
  if (!n) return null;
  const a = ads[index % n],
    pic = <img key={n === 1 ? 0 : index} src={a.image} alt={a.label} />;
  return (
    <section
      className={
        "cm-shop-ad " + (n === 1 ? "single " : "") + (paused ? "paused" : "")
      }
      aria-label="Sponsored banners"
    >
      {/^https:\/\//i.test(a.href) ? (
        <a href={a.href} target="_blank" rel="noopener noreferrer sponsored">
          {pic}
        </a>
      ) : /^\/(marketplace|seller)([/?]|$)/.test(a.href) ? (
        <Link href={a.href}>{pic}</Link>
      ) : (
        pic
      )}
      <small>Sponsored</small>
      <button
        aria-label={paused ? "Play" : "Pause"}
        onClick={() => pause(!paused)}
      >
        <Icon name={paused ? "play" : "pause"} size={15} />
      </button>
      {n > 1 && (
        <>
          <button aria-label="Next ad" onClick={() => go(index + 1)}>
            <Icon name="next" />
          </button>
          <div>
            {ads.map((b, i) => (
              <button
                key={b.slot}
                aria-label={b.label}
                aria-pressed={i === index % n}
                onClick={() => go(i)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
const groups = [
  ["All", "grid", "All"],
  ["Food", "food", "Food & Drink"],
  ["Fashion", "fashion", "Clothes & Accessories"],
  ["Electronics", "tech", "Technology"],
  ["Services", "help", "Services"],
  ["Shoes & bags", "bag", "Shoes & Bags"],
  ["Books", "book", "Books"],
  ["Hostel", "home", "Home & Hostel Essentials"],
] as const;
export const options = Array.from(
  new Set([...categories, ...serviceCategories, "Services"]),
);
export function CategoryBar({
  chosen,
  change,
}: {
  chosen: string[];
  change: (list: string[]) => void;
}) {
  const [open, set] = useState(false);
  function tap(c: string) {
    change(
      c === "All"
        ? []
        : chosen.includes(c)
          ? chosen.filter((s) => s !== c)
          : [...chosen, c],
    );
  }
  const extra = options.filter((c) => !groups.some((g) => g[2] === c));
  return (
    <section className="cm-choices" aria-label="Filter categories">
      <div>
        {groups.map(([label, icon, value]) => (
          <button
            key={value}
            aria-pressed={
              value === "All" ? !chosen.length : chosen.includes(value)
            }
            onClick={() => tap(value)}
          >
            <Icon name={icon} size={20} />
            {label}
          </button>
        ))}
      </div>
      <button aria-expanded={open} onClick={() => set(!open)}>
        {open ? "Fewer categories" : "More categories"}{" "}
        <Icon name="next" size={14} />
      </button>
      {extra
        .filter((v) => open || chosen.includes(v))
        .map((c) => (
          <button
            key={c}
            aria-pressed={chosen.includes(c)}
            onClick={() => tap(c)}
          >
            {c}
          </button>
        ))}
    </section>
  );
}
