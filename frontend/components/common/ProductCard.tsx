"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import type { Product } from "@/lib/products";
import { formatNaira, isServiceCategory } from "@/lib/products";
import { useSaved } from "./SavedContext";
import { useCart } from "./CartContext";
import { useAuth } from "./AuthContext";

export default function ProductCard({ product, compact = true }: { product: Product; compact?: boolean }) {
  const { isSaved, toggleSaved } = useSaved();
  const { addToCart } = useCart();
  const { user } = useAuth();
  const [imageFailed, setImageFailed] = useState(false);

  const saved = isSaved(product.id);
  const image = product.images?.[0];
  const sellerHref = product.vendorId ? `/seller/${product.vendorId}` : null;
  const ownListing = Boolean(user && product.vendorId && user.id === product.vendorId);
  const isService = isServiceCategory(product.category);
  const matchesUserCampus = Boolean(user && (
    (user.universityId && product.sellerUniversityId && user.universityId === product.sellerUniversityId) ||
    (user.campus && product.sellerCampus && user.campus.trim().toLowerCase() === product.sellerCampus.trim().toLowerCase())
  ));
  const sizes = product.sizes ?? [];
  const colors = product.colors ?? [];
  const needsOptions = sizes.length > 1 || colors.length > 1;
  const hasRating = typeof product.rating === "number" && product.rating > 0;

  function handleSave(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const nowSaved = toggleSaved(product.id);
    window.dispatchEvent(new CustomEvent("campusmart-toast", { detail: { message: nowSaved ? "Saved to your wishlist" : "Removed from saved listings" } }));
  }

  function handleAdd(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (ownListing || isService || needsOptions) return;
    addToCart(product, 1, {
      selectedSize: sizes.length === 1 ? sizes[0] : undefined,
      selectedColor: colors.length === 1 ? colors[0] : undefined,
    });
  }

  return (
    <article className={`cm20-card campusmart-product-card group flex flex-col ${compact ? "" : "h-full"}`}>
      <div className="cm20-card-image campusmart-product-image relative aspect-[4/3] overflow-hidden">
        <Link href={`/marketplace/products/${product.id}`} aria-label={`View ${product.title}`} className="relative block h-full w-full">
          {imageFailed || !image ? (
            <div className="flex h-full items-center justify-center p-5 text-center text-sm font-extrabold" style={{color:"var(--cm-primary)"}}>CampusMart find ✳</div>
          ) : (
            <Image src={image} alt={product.title} fill sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" onError={() => setImageFailed(true)} className="object-cover transition duration-500 group-hover:scale-105" />
          )}
        </Link>
        {matchesUserCampus && <span className="cm20-card-tag absolute left-3 top-3">On your campus</span>}
        <button type="button" onClick={handleSave} aria-pressed={saved} className="cm20-card-heart absolute right-3 top-3 transition hover:scale-105" aria-label={saved ? `Remove ${product.title} from saved listings` : `Save ${product.title}`}>
          <svg viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" className="h-[18px] w-[18px]" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/></svg>
        </button>
      </div>
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <p className="truncate text-[10px] font-extrabold uppercase tracking-[.12em]" style={{color:"var(--cm-primary)"}}>{product.category}</p>
        <Link href={`/marketplace/products/${product.id}`} className="mt-2 block"><h3 className="line-clamp-2 min-h-[2.7rem] text-[13px] font-extrabold leading-[1.4] sm:text-[15px]" style={{color:"var(--cm-ink)"}}>{product.title}</h3></Link>
        <div className="cm20-muted mt-2 flex min-w-0 items-center justify-between gap-2 text-[11px]">
          {sellerHref ? <Link href={sellerHref} className="min-w-0 truncate font-medium hover:underline">{product.seller}</Link> : <span className="min-w-0 truncate">{product.seller}</span>}
          <span className="shrink-0 font-bold">{hasRating ? `★ ${product.rating.toFixed(1)}` : "New"}</span>
        </div>
        <p className="mb-3 mt-3 text-[17px] font-black tracking-tight sm:text-xl" style={{color:"var(--cm-ink)"}}>{formatNaira(product.price)}</p>
        <div className="mt-auto grid grid-cols-2 gap-2">
          <Link href={`/marketplace/products/${product.id}`} className="cm20-card-action-secondary">View</Link>
          {(needsOptions || isService) && !ownListing ? (
            <Link href={`/marketplace/products/${product.id}`} className="cm20-card-action px-1 text-center">{isService ? "Enquire" : "Options"}</Link>
          ) : (
            <button type="button" onClick={handleAdd} disabled={ownListing} className="cm20-card-action disabled:cursor-not-allowed disabled:opacity-40">{ownListing ? "Yours" : "Add to bag"}</button>
          )}
        </div>
      </div>
    </article>
  );
}
