"use client";

import {Suspense, useCallback, useEffect, useMemo, useState} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import ProductCard from "@/components/common/ProductCard";
import {rankCatalogue} from "@/lib/productSearch";
import type {Product} from "@/lib/products";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const PAGE_SIZE = 15;
const SEARCH_HISTORY_KEY = "campusmart-search-history";

function SearchResults() {
  const searchParams = useSearchParams();
  const query = (searchParams.get("q") || "").trim();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
    if (!query) return;
    try {
      const old = JSON.parse(window.localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
      const existing: string[] = Array.isArray(old) ? old.filter((x): x is string => typeof x === "string") : [];
      window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify([query, ...existing.filter(x => x.toLowerCase() !== query.toLowerCase())].slice(0, 12)));
    } catch { /* Search continues when local storage is unavailable. */ }
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    const load = async () => {
      setLoading(true);setError("");
      try {
        const response = await fetch(`${API}/api/products`, {cache:"no-store",signal:controller.signal});
        const payload = await response.json();
        if (!response.ok || !payload.success || !Array.isArray(payload.products)) throw new Error(payload.message || "Unable to load listings.");
        setProducts(payload.products);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load listings.");
        else if (!controller.signal.reason || controller.signal.reason !== "route-change") setError("The marketplace took too long to respond. Please try again.");
      } finally {window.clearTimeout(timer);if (!controller.signal.aborted || controller.signal.reason !== "route-change") setLoading(false);}
    };
    void load();
    return () => {controller.abort("route-change");window.clearTimeout(timer);};
  }, [retry]);

  const {matches, more} = useMemo(() => rankCatalogue(products, query), [products, query]);
  const displayed = matches.length ? matches : more;
  const pageCount = Math.max(1, Math.ceil(displayed.length/PAGE_SIZE));
  const shown = displayed.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  const otherDiscoveries = matches.length ? more.slice(0,4) : [];
  const changePage = useCallback((next:number) => {setPage(next);window.scrollTo({top:0,behavior:"smooth"});},[]);

  return <main className="main-container pb-28 pt-6 lg:pb-32">
    <div className="flex items-center justify-between gap-4">
      <Link href="/marketplace" className="cmx-search-link text-sm font-semibold">← Back to shop</Link>
      <Link href="/marketplace" className="cmx-search-link text-sm font-semibold">Browse all listings</Link>
    </div>
    <div className="mt-7">
      <p className="cm20-eyebrow">CampusMart discovery</p>
      <h1 className="mt-2 text-2xl font-black sm:text-3xl">{query ? `Search results for “${query}”` : "Explore campus listings"}</h1>
      <p className="cm20-muted mt-2 text-sm">Use the search bar above to look for clothing, utilities, books, electronics and more.</p>
    </div>
    {loading && <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Loading listings" role="status">{Array.from({length:10},(_,i)=><div key={i} className="aspect-[.72] animate-pulse rounded-xl bg-slate-200/50"/>)}</div>}
    {!loading && error && <div role="alert" className="cmx-search-state mt-7 p-6"><h2 className="font-black">Couldn't load listings</h2><p className="cm20-muted mt-2 text-sm">{error}</p><button type="button" onClick={()=>setRetry(x=>x+1)} className="cmx-search-retry mt-4">Try again</button></div>}
    {!loading && !error && <>
      <p className="cm20-muted mt-5 text-sm">{query ? matches.length ? `${matches.length} relevant listing${matches.length === 1?"":"s"}` : "No exact matches yet — here are other available CampusMart listings." : `${products.length} available listing${products.length===1?"":"s"}`}</p>
      {shown.length ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{shown.map(product=><ProductCard key={product.id} product={product}/>)}</div> : <div className="cmx-search-state mt-6 p-8"><h2 className="text-lg font-black">No listings available right now</h2><p className="cm20-muted mt-2 text-sm">Try again later or browse the marketplace. We won't show made-up products.</p><Link href="/marketplace" className="cmx-search-retry mt-5 inline-flex">Go to Shop</Link></div>}
      {pageCount>1 && <nav className="mt-7 flex items-center justify-between gap-3 border-t pt-5" aria-label="Search result pages"><button className="cmx-search-page" type="button" disabled={page<=1} onClick={()=>changePage(page-1)}>Previous</button><span className="text-xs font-bold">Page {page} of {pageCount}</span><button className="cmx-search-page" type="button" disabled={page>=pageCount} onClick={()=>changePage(page+1)}>Next</button></nav>}
      {otherDiscoveries.length>0 && <section className="mt-12 border-t pt-7"><h2 className="text-xl font-black">Other finds you might like</h2><p className="cm20-muted mt-1 text-sm">A little variety beyond your search.</p><div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{otherDiscoveries.map(p=><ProductCard key={p.id} product={p}/>)}</div></section>}
    </>}
  </main>;
}

export default function SearchPage() {
  return <Suspense fallback={<main className="main-container py-12" role="status">Loading search…</main>}><SearchResults/></Suspense>;
}
