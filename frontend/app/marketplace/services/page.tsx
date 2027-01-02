"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import Link from "next/link";

import {useRef} from "react";
import {useAuth} from "@/components/common/AuthContext";
import {signal,catalogue,mix,guestOrder,observeCards} from "@/lib/discovery";
import {rankFor} from "@/lib/marketSearch";
import PageShell from "@/components/common/PageShell";
import ProductCard from "@/components/common/ProductCard";

import {
  isServiceCategory,
  serviceCategories,
  type Product,
} from "@/lib/products";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

export default function Page() {
 const {user}=useAuth()
 const cards=useRef<HTMLElement>(null)
  const [priceOrder,setPriceOrder]=useState("default"),[under,setUnder]=useState(0);
  const [products, setProducts] =
    useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState("All services");
  const [search, setSearch] =
    useState("");
  const [loading, setLoading] =
    useState(true);
  const [error, setError] =
    useState("");
  useEffect(()=>{
    const read=()=>{
      const params=new URLSearchParams(window.location.search)
      setSearch(params.get("q")||"")
      const c=params.get("category")||""
      setSelectedCategory(isServiceCategory(c)?c:"All services")
    }
    read();window.addEventListener("popstate",read)
    return ()=>window.removeEventListener("popstate",read)
  },[])
  const [retry, setRetry] =
    useState(0);

  useEffect(() => {
    const controller = new AbortController();

    const loadServices = async () => {
      try {
        setLoading(true);
        setError("");

const response=await catalogue(API_URL+"/api/products",controller.signal,!!user?.id);
        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load services."
          );
        }

        setProducts(
          Array.isArray(data.products)
            ? data.products.filter(
                (product: Product) =>
                  isServiceCategory(product.category)
              )
            : []
        );
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load services."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadServices();

    return () => controller.abort();
  }, [retry,user?.id]);
useEffect(()=>{if(!search.trim())return;const t=setTimeout(()=>void signal("search",search.trim()),900);return ()=>clearTimeout(t)},[search])
useEffect(()=>{if(selectedCategory!=="All services")void signal("category",selectedCategory)},[selectedCategory])

  const {visibleServices,score}=useMemo(()=>{
    const rank=rankFor(search)
    const pool=products.filter(p=>(selectedCategory==="All services"||p.category===selectedCategory)&&(!under||p.price<under))
    const hits=pool.filter(p=>rank(p)>0)
    const score=hits.reduce((n,p)=>Math.max(n,rank(p)),0)
    const rows=hits.length?hits:pool
    const visibleServices=priceOrder!=="default"?rows.sort((a,b)=>(a.price-b.price)*(priceOrder==="asc"?1:-1)):
      search.trim()?rows.sort((a,b)=>rank(b)-rank(a)):user?.id?mix(rows):typeof window==="undefined"?rows:guestOrder(rows)
    return {visibleServices,score}
  },[products,search,selectedCategory,user?.id,under,priceOrder])
useEffect(()=>{if(cards.current&&!loading)return observeCards(cards.current)},[visibleServices,loading])

  return (
    <PageShell
      title="Services"
      description="Find campus services offered by local sellers. Contact a provider to confirm availability and arrange a booking."
    >
      <section className="site-card p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor="service-search">
            Search services
          </label>
          <input
            id="service-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search barbering, tutoring, repairs..."
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-slate-500"
          />
          <Link
            href="/vendor/add-listing"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent-400 px-5 text-sm font-black text-black transition hover:bg-accent-500"
          >
            Offer a service
          </Link>
        </div>

<div className="my-3 flex flex-wrap gap-2 text-sm font-bold"><select className="rounded-xl border bg-transparent p-2" aria-label="Sort" value={priceOrder} onChange={e=>setPriceOrder(e.target.value)}><option value="default">Recommended</option><option value="asc">Price low to high</option><option value="desc">Price high to low</option></select><select aria-label="Price range" className="rounded-xl border bg-transparent p-2" value={under} onChange={e=>setUnder(Number(e.target.value))}><option value={0}>All prices</option>{[5000,10000,20000,50000].map(n=><option key={n} value={n}>Under ₦{n.toLocaleString()}</option>)}</select></div><div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {["All services", ...serviceCategories].map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              aria-pressed={selectedCategory === category}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                selectedCategory === category
                  ? "border-accent-400 bg-accent-400 text-black"
                  : "border-[#30333A] bg-[#15171B] text-slate-300 hover:border-accent-400/60 hover:text-white"
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <section
          role="alert"
          className="site-card mt-5 border border-red-200 p-6"
        >
          <h2 className="font-black text-slate-950">
            Services are unavailable right now
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => setRetry((current) => current + 1)}
            className="mt-4 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white"
          >
            Try again
          </button>
        </section>
      ) : loading ? (
        <div
          aria-label="Loading services" className="mt-5 cm-three"
        >
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="aspect-[3/4] animate-pulse rounded-xl bg-slate-200"
            />
          ))}
        </div>
      ) : visibleServices.length > 0 ? (<>
        {search.trim()&&score<3&&<div role="status" className="mt-5 rounded-xl border border-current/10 p-4 text-sm">
          <p className="break-words">{score?"No exact matches":"No results"} for “{search.trim()}”</p>
          <strong className="mt-2 block">{score?"Related services":"You may like"}</strong>
        </div>}
        <section
          ref={cards} aria-label="Available services" className="mt-5 cm-three"
        >
          {visibleServices.map((service) => (
            <div key={service.id} data-cm-id={service.id}><ProductCard product={service}/></div>
          ))}
        </section></>
      ) : (
        <section className="site-card mt-5 p-7 text-center">
          <h2 className="text-lg font-black text-slate-950">
            {products.length === 0
              ? "No services have been listed yet"
              : "No services match your search"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {products.length === 0
              ? "Check back later, or publish a service if you are a seller."
              : "Try another search or choose a different service category."}
          </p>
          {products.length === 0 ? (
            <Link
              href="/vendor/add-listing"
              className="mt-4 inline-flex rounded-xl bg-accent-400 px-4 py-2.5 text-sm font-black text-black"
            >
              List a service
            </Link>
          ) : null}
        </section>
      )}
    </PageShell>
  );
}
