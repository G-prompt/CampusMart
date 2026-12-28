"use client";

import ProductCard from "@/components/common/ProductCard";
import type { Product } from "@/lib/products";

/** Swipeable only when there is enough content. Never animates a two-item strip. */
export default function AutoScrollProducts({products, size="default"}:{products:Product[];size?:"default"|"small"}) {
  if (!products.length) return null;
  return <div className={`cmx-product-strip ${products.length < 4 ? "cmx-strip-short" : ""}`} aria-label="Recommended products">
    {products.map(product => <div key={product.id} className={size === "small" ? "cmx-product-small" : "cmx-product-default"}><ProductCard product={product} /></div>)}
  </div>;
}
