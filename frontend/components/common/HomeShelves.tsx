"use client";
import {mix} from "@/lib/discovery";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import ProductCard from "./ProductCard";
import type { Product } from "@/lib/products";
const url =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
  "/api/sponsored";
export function ProductGrid({ products }: { products: Product[] }) {
  const { user } = useAuth();
  const local = (p: Product) =>
    Number(
      user?.universityId && p.sellerUniversityId
        ? user.universityId === p.sellerUniversityId
        : !!user?.campus &&
            user.campus.trim().toLowerCase() ===
              p.sellerCampus?.trim().toLowerCase(),
    );
  return (
    <div className="mt-7 grid grid-cols-3 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 lg:gap-5">
      {mix([...products].sort((a,b)=>local(b)-local(a))).slice(0,15)
        .map((product) => (
          <ProductCard key={product.id} product={product} compact={false} />
        ))}
    </div>
  );
}
type Shop = {
  userId: string;
  businessName: string;
  shopLogo: string;
  campus?: string;
};
export function SponsoredShops() {
  const [shops, set] = useState<Shop[]>([]);
  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => set(d.shops || []))
      .catch(() => {});
  }, []);
  if (!shops.length) return null;
  return (
    <section className="main-container py-6">
      <h2 className="text-xl font-black">Sponsored shops</h2>
      <div className="flex gap-5 overflow-x-auto py-4">
        {shops.map((s) => (
          <Link
            key={s.userId}
            href={"/seller/" + encodeURIComponent(s.userId)}
            className="w-24 shrink-0 text-center text-xs"
          >
            <div
              style={{ border: "2px solid var(--cm-action)" }}
              className="mx-auto mb-2 h-20 w-20 rounded-full p-1"
            >
              {s.shopLogo ? (
                <img
                  className="h-full w-full rounded-full object-contain bg-white"
                  src={s.shopLogo}
                  onError={(e) => {
                    if (!e.currentTarget.src.endsWith("/campusmart-logo.webp"))
                      e.currentTarget.src = "/campusmart-logo.webp";
                  }}
                  alt=""
                />
              ) : (
                <img
                  src="/campusmart-logo.webp"
                  alt=""
                  className="h-full w-full rounded-full object-contain bg-white"
                />
              )}
            </div>
            <strong>{s.businessName}</strong>
            <span className="block">{s.campus}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
export function ShopLogo() {
  const [logo, set] = useState(""),
    [msg, say] = useState("");
  const headers = () => ({
    Authorization: "Bearer " + localStorage.getItem("campusmart-token"),
  });
  useEffect(() => {
    fetch(url + "/logo", { headers: headers() })
      .then((r) => r.json())
      .then((d) => set(d.shop?.shopLogo || ""))
      .catch(() => {});
  }, []);
  return (
    <form
      className="my-5 flex items-center gap-3 flex-wrap rounded-xl border p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        say("Saving…");
        try {
          const r = await fetch(url + "/logo", {
            method: "POST",
            headers: headers(),
            body: new FormData(e.currentTarget),
          });
          const d = await r.json();
          if (!d.success) throw Error();
          set(d.shopLogo);
          say("Logo saved");
        } catch {
          say("Could not save logo. Check image and seller access.");
        }
      }}
    >
      {logo && (
        <img
          alt="Shop logo"
          src={logo}
          className="h-16 w-16 rounded-xl object-contain"
        />
      )}
      <label>
        Shop logo · JPG, PNG or WebP up to 5 MB
        <input
          type="file"
          className="block max-w-full text-sm"
          name="image"
          required
          accept="image/jpeg,image/png,image/webp"
        />
      </label>
      <button className="rounded-xl bg-slate-900 text-white px-4 py-2">
        Save logo
      </button>
      <span role="status">{msg}</span>
    </form>
  );
}
