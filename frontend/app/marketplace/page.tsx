"use client";

import {createPortal} from "react-dom";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import {catalogue,mix,signal,guestOrder,observeCards} from "@/lib/discovery";
import { useRouter, useSearchParams } from "next/navigation";

import {
  Icon,
  CategoryBar,
  ShopAds,
  options,
} from "@/components/common/ShopTools";
import { isServiceCategory } from "@/lib/products";
import ProductCard from "@/components/common/ProductCard";

import { FilterIcon } from "@/components/common/icons";

import { useAuth } from "@/components/common/AuthContext";

import { categories, type Product } from "@/lib/products";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const PAGE_SIZE = 150;

import {rankFor} from "@/lib/marketSearch";
type MarketplaceProduct = Product & {
  shopName?: string;
  vendorId?: string;

  sellerCampus?: string | null;

  sellerUniversityId?: string | null;

  demandScore?: number;
};

function normalise(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function MarketplaceContent() {
  const router = useRouter();

  const searchParams = useSearchParams();

  const { user } = useAuth();

  const userUniversityId = user?.universityId?.trim() || "";

  const userCampus = user?.campus?.trim() || "";


  const [sortBy, setSortBy] = useState("recommended");

  const [local,setLocal]=useState(false);
  const [maxPrice, setMaxPrice] = useState("all");

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [campusIds,selectCampuses]=useState<string[]>([]);
  const [campusOptions,setCampusOptions]=useState<{id:string,name:string,shortName?:string}[]>([]);
  const [campusSearch,searchCampuses]=useState("");
  const [campusError,campusFailed]=useState(false);
  useEffect(()=>{
    if(!filtersOpen||campusOptions.length)return;
    const ctrl=new AbortController();
    campusFailed(false);
    fetch(API_URL+"/api/universities",{signal:ctrl.signal}).then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(d=>{if(!Array.isArray(d.universities)||!d.universities.length)throw Error();setCampusOptions(d.universities)})
      .catch(()=>{if(!ctrl.signal.aborted)campusFailed(true)});
    return ()=>ctrl.abort()
  },[filtersOpen,campusOptions.length]);

  const [products, setProducts] = useState<MarketplaceProduct[]>([]);

  const [loading, setLoading] = useState(true);

  const [reloadKey, setReloadKey] = useState(0);

  const [error, setError] = useState("");

  const [feed,choose]=useState(searchParams.get("feed")==="trending"?"Trending":"For You");
  useEffect(()=>{
    choose(searchParams.get("feed")==="trending"?"Trending":searchParams.get("feed")==="following"?"Following":"For You")
    const cat=(searchParams.get("category")||"").split("|").find(c=>c==="Services"||isServiceCategory(c))
    if(cat)router.replace("/marketplace/services?"+new URLSearchParams({q:searchParams.get("q")||"",category:cat}))
  },[searchParams,router]);
  const [shops,setShops]=useState<string[]|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    setShops(null);setFailed(false);
    if(feed!=="Following"||!user?.id)return;
    const ctrl=new AbortController();
    fetch(API_URL+"/api/wallet/community",{signal:ctrl.signal,cache:"no-store",headers:{Authorization:"Bearer "+localStorage.getItem("campusmart-token")}})
    .then(r=>{if(!r.ok)throw Error();return r.json()})
    .then(d=>{if(!ctrl.signal.aborted)setShops(d.following.map((x:{vendor:string})=>x.vendor))})
    .catch(()=>{if(!ctrl.signal.aborted)setFailed(true)});
    return ()=>ctrl.abort()
  },[feed,user?.id]);
  const [currentPage, setCurrentPage] = useState(1);

  const [personal,setPersonal]=useState<boolean|null>(null);
const [notice,setNotice]=useState("");
async function preference(clear:boolean){
 const result=await signal(clear?"clear":"settings",clear?undefined:!personal)
 if(!result){setNotice("Could not save. Please retry.");return}
 localStorage.removeItem("campusmart-search-history")
 setPersonal(result.enabled);setNotice(clear?"Recommendation history cleared.":"Preference saved.");setReloadKey(k=>k+1)
}

  const filterCloseRef = useRef<HTMLButtonElement>(null);

  const marketRef = useRef<HTMLElement>(null);

  const searchQuery = (searchParams.get("q") ?? "").trim();

  useEffect(() => {
    setSortBy(searchParams.get("sort") ?? "recommended");

    setMaxPrice(searchParams.get("maxPrice") ?? "all");
  }, [searchParams]);

useEffect(()=>{let live=true;void signal("status").then(p=>{if(live)setPersonal(p?.enabled??null)});return ()=>{live=false}},[user?.id])
useEffect(()=>{if(searchQuery)void signal("search",searchQuery)},[searchQuery,user?.id])
const categoryTerm=searchParams.get("category")
useEffect(()=>{if(categoryTerm)void signal("category",categoryTerm)},[categoryTerm,user?.id])
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const timeout = window.setTimeout(() => controller.abort(), 12000);

    const loadProducts = async () => {
      try {
        setLoading(true);

        setError("");

        const params = new URLSearchParams();

        if (userUniversityId) {
          params.set("universityId", userUniversityId);
        } else if (userCampus) {
          params.set("campus", userCampus);
        }

const response=await catalogue(API_URL+"/api/products?"+params.toString(),controller.signal,!!user?.id);
        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load marketplace listings.",
          );
        }

        const rows:MarketplaceProduct[]=Array.isArray(data.products)?data.products:[];
setProducts(user?.id?rows:guestOrder(rows));
      } catch (loadError) {
        if (cancelled) return;

        console.error("Marketplace products error:", loadError);

        setError(
          "Shop could not load the listings. Check that the backend is running, then try again.",
        );
      } finally {
        window.clearTimeout(timeout);
        if (!cancelled) setLoading(false);
      }
    };

    void loadProducts();

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [userUniversityId, userCampus, reloadKey,user?.id]);

  useEffect(() => {
    if (!filtersOpen) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFiltersOpen(false);
      }
    };

    document.body.style.overflow = "hidden";

    window.addEventListener("keydown", closeOnEscape);

    filterCloseRef.current?.focus();

    return () => {
      document.body.style.overflow = "";

      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [filtersOpen]);

  const replaceParams = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());

    Object.entries(updates).forEach(([key, value]) => {
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    });

    router.replace(
      `/marketplace${params.toString() ? `?${params.toString()}` : ""}`,
      {
        scroll: false,
      },
    );
  };

  const resetFilters = () => {
    setSortBy("recommended");

    setMaxPrice("all");setLocal(false);selectCampuses([]);searchCampuses("");

    setCurrentPage(1);

    replaceParams({
      sort: null,

      maxPrice: null,
    });
  };

  const eligibleProducts = useMemo(
    () =>
      products.filter(
        (product) => maxPrice === "all" || product.price < Number(maxPrice),
      ),
    [products, maxPrice],
  );

  const isLocalProduct = (product: MarketplaceProduct) => {
    if (userUniversityId && product.sellerUniversityId) {
      return userUniversityId === product.sellerUniversityId;
    }

    if (userCampus && product.sellerCampus) {
      return normalise(userCampus) === normalise(product.sellerCampus);
    }

    return false;
  };

  const normalSort = (
    first: MarketplaceProduct,
    second: MarketplaceProduct,
  ) => {
    if (sortBy === "price-low") {
      return first.price - second.price;
    }

    if (sortBy === "price-high") {
      return second.price - first.price;
    }

    if (sortBy === "rating") {
      return second.rating - first.rating;
    }

    return second.id - first.id;
  };

  const selected = (searchParams.get("category") || "")
    .split("|")
    .filter((s) => options.includes(s) && s !== "All");
  const pool=eligibleProducts.filter(p=>!!searchQuery||!isServiceCategory(p.category))
    .filter(p=>campusIds.length?campusIds.includes(p.sellerUniversityId||""):!local||isLocalProduct(p))
    .filter(p=>!selected.length||selected.includes(p.category))
    .filter(p=>feed==="Following"?user&&shops?.includes(p.vendorId||""):feed!=="Trending"||Number(p.demandScore)>0)
  const baseRank=rankFor(searchQuery)
  const rank=(item:MarketplaceProduct)=>/^services?$/i.test(searchQuery)&&isServiceCategory(item.category)?Math.max(1,baseRank(item)):baseRank(item)
  const hits=pool.map(p=>({p,score:rank(p)})).filter(x=>x.score>0)
  const best=hits.reduce((n,x)=>Math.max(n,x.score),0)
  const suggestions=!!searchQuery&&!hits.length
  const matching=suggestions?pool:hits.map(x=>x.p)
  const compareTrending=(a:MarketplaceProduct,b:MarketplaceProduct)=>Number(b.demandScore)-Number(a.demandScore)||b.id-a.id
  const sorted=sortBy!=="recommended"?[...matching].sort(normalSort):
    feed==="Following"?[...matching].sort((a,b)=>b.id-a.id):
    feed==="Trending"?[...matching].sort(compareTrending):mix(matching)
  const [round,rotate]=useState(0)
  const [shown,extend]=useState(30)
  const marker=useRef<HTMLButtonElement>(null)
  useEffect(()=>{window.dispatchEvent(new Event("cm:search-term"))},[searchQuery])
  useEffect(()=>{extend(30)},[searchQuery,currentPage,feed,sortBy,local,campusIds,maxPrice,searchParams])
  useEffect(()=>{
    if(filtersOpen)return
    let start=-1
    const down=(e:TouchEvent)=>{start=window.scrollY<=0&&e.touches.length===1?e.touches[0].clientY:-1}
    const up=(e:TouchEvent)=>{if(start>=0&&window.scrollY<=0&&e.changedTouches[0]?.clientY-start>85){extend(30);setCurrentPage(1);rotate(n=>n+1);setReloadKey(n=>n+1)}start=-1}
    window.addEventListener("touchstart",down,{passive:true});window.addEventListener("touchend",up)
    return ()=>{window.removeEventListener("touchstart",down);window.removeEventListener("touchend",up)}
  },[filtersOpen])
  if(round&&feed==="For You"&&!searchQuery&&sortBy==="recommended"){
    for(let i=0;i<sorted.length;i+=9){
      const group=sorted.slice(i,i+9),n=round%group.length
      sorted.splice(i,group.length,...group.slice(n),...group.slice(0,n))
    }
  }
  const rankedProducts=searchQuery&&best&&sortBy==="recommended"?[...sorted].sort((a,b)=>rank(b)-rank(a)):sorted
  useEffect(()=>setCurrentPage(1),[searchParams,local,campusIds])
useEffect(()=>{if(!loading&&marketRef.current)return observeCards(marketRef.current)},[loading,products,searchParams,currentPage,sortBy,maxPrice,feed,shops,shown,round])
const totalPages = Math.max(1, Math.ceil(rankedProducts.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pageProducts = rankedProducts.slice(
    (currentPage - 1) * PAGE_SIZE,

    currentPage * PAGE_SIZE,
  );

  useEffect(()=>{
    const button=marker.current
    if(!button||!("IntersectionObserver" in window))return
    const ob=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){ob.disconnect();extend(n=>Math.min(n+30,PAGE_SIZE))}},{rootMargin:"650px"})
    ob.observe(button);return ()=>ob.disconnect()
  },[shown,pageProducts.length,loading,currentPage])
  const changePage = (nextPage: number) => {
    setCurrentPage(nextPage);

    window.requestAnimationFrame(() => {
      marketRef.current?.scrollIntoView({
        behavior: "smooth",

        block: "start",
      });
    });
  };

  return (
    <main className="cm-shop main-container">
      {!searchQuery && <ShopAds />}
      <CategoryBar
        chosen={selected}
        change={(list:string[])=>{
          const cat=list.find(c=>c==="Services"||isServiceCategory(c))
          if(cat)router.push("/marketplace/services?"+new URLSearchParams({q:searchQuery,category:cat}))
          else replaceParams({category:list.join("|")||null})
        }}
      />
      <section ref={marketRef} className="cm-results">
        <header className="cm-head">
          <div>
            <h1>
              {searchQuery
                ? "Results for “" + searchQuery + "”"
                : selected.length
                  ? "Your picks"
                  : "Shop"}
            </h1>
          </div>
          <button
            className="cm-round"
            aria-label="Filter and sort"
            onClick={() => setFiltersOpen(true)}
          >
            <FilterIcon />
          </button>
        </header>
        <nav aria-label="Shop feeds" className="mb-4 flex items-center gap-1 border-b border-current/10">
        {["For You","Following","Trending"].map(t=><button key={t} aria-pressed={t===feed} onClick={()=>{choose(t);replaceParams({feed:t==="Trending"?"trending":t==="Following"?"following":null});setCurrentPage(1)}} className={"min-h-11 flex-1 border-b-[3px] text-[13px] font-bold "+(feed===t?"border-[#ffcf42]":"border-transparent opacity-70")}>{t}</button>)}
        <Link href="/community" className="grid h-11 w-10 place-items-center" title="Service bookings" aria-label="Service bookings"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/></svg></Link>
        </nav>
          {!loading&&!error&&pageProducts.length>0&&searchQuery&&best<3&&<div role="status" className="mb-4 rounded-xl border border-current/10 p-4">
            <p className="break-words text-sm">{suggestions?"No results":"No exact matches"} for “{searchQuery}”</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <strong>{suggestions?"You may like":"Related products"}</strong>
              <Link className="text-xs font-bold underline" href={"/marketplace/services?q="+encodeURIComponent(searchQuery)}>Search services</Link>
            </div>
          </div>}

        {feed==="Following"&&(!user||!shops?.length)?<div className="rounded-3xl border p-7 text-center"><h2 className="font-bold">{!user?"Sign in to see shops you follow":failed?"Couldn’t load shops":shops?"Your favourite shops go here":"Finding your shops…"}</h2><p className="my-3 text-sm">{shops&&"Tap Follow shop on a storefront to see its latest listings here."}</p><button className="rounded-xl bg-[#ffcf42] px-5 py-3 text-sm font-bold text-black" onClick={()=>choose("For You")}>Browse shops</button></div> : null}

        {feed==="Following"&&(!user||!shops?.length)?null:error ? (
          <button onClick={() => setReloadKey((k) => k + 1)}>
            {error} · Retry
          </button>
        ) : loading ? (
          <div className="animate-pulse h-48 rounded-xl bg-slate-200" />
        ) : pageProducts.length ? (
          <div className="cm-three">
            {pageProducts.slice(0,shown).map((product) => (
              <div key={product.id} data-cm-id={product.id} className="min-w-0"><ProductCard product={product} /></div>
            ))}
            {shown<pageProducts.length&&<button className="col-span-full rounded-xl py-3 font-semibold" ref={marker} onClick={()=>extend(n=>n+30)}>Load more</button>}
          </div>
        ) : (
          <p className="py-8">
            No matches.{" "}
            <Link className="underline" href="/marketplace">
              Browse all listings
            </Link>
          </p>
        )}
        {shown>=pageProducts.length&&totalPages > 1 && (
          <div className="cm-pages">
            <button
              className="cm-round"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => changePage(currentPage - 1)}
            >
              <Icon name="back" />
            </button>
            {currentPage} / {totalPages}
            <button
              className="cm-round"
              aria-label="Next page"
              disabled={currentPage === totalPages}
              onClick={() => changePage(currentPage + 1)}
            >
              <Icon name="next" />
            </button>
          </div>
        )}
      </section>
      {filtersOpen ? createPortal(
        <div className="fixed inset-0 z-[2147483646]" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setFiltersOpen(false)}
            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]"
            aria-label="Close filters"
          />

          <section className="absolute inset-x-3 mx-auto max-w-lg max-h-[85vh] overflow-y-auto overscroll-contain bottom-[max(12px,env(safe-area-inset-bottom))] rounded-[24px] border border-white/80 bg-white p-5 text-[#291e25] shadow-2xl backdrop-blur-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">Filters</h2>

              <button
                ref={filterCloseRef}
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="text-sm font-black text-slate-500"
              >
                Done
              </button>
            </div>

            <div className="mt-5 space-y-3">{(userUniversityId||userCampus)&&<label className="block text-sm font-semibold"><input type="checkbox" checked={local} onChange={e=>{setLocal(e.target.checked);selectCampuses([])}}/> My campus only</label>}
              <details className="rounded-xl border p-3 text-sm">
                <summary className="cursor-pointer font-bold">{local?"My campus":campusIds.length?campusIds.length+" campuses selected":"All campuses"} · Choose campuses</summary>
                <input className="mt-3 w-full rounded-lg border bg-transparent p-2" type="search" aria-label="Search campuses" placeholder="Search campuses" value={campusSearch} onChange={e=>searchCampuses(e.target.value)}/>
                <button type="button" className="my-2 font-bold" onClick={()=>{selectCampuses([]);setLocal(false);searchCampuses("")}}>All campuses</button>
                <div className="max-h-48 overflow-y-auto">
                  {!campusOptions.length&&(campusError?"Couldn’t load campuses. Reopen filters to retry.":"Loading campuses…")}
                  {campusOptions.filter(u=>(u.name+" "+(u.shortName||"")).toLowerCase().includes(campusSearch.trim().toLowerCase())).map(u=><label key={u.id} className="flex items-center gap-2 py-2"><input type="checkbox" checked={campusIds.includes(u.id)} onChange={()=>{setLocal(false);selectCampuses(ids=>ids.includes(u.id)?ids.filter(id=>id!==u.id):[...ids,u.id])}}/>{u.name}</label>)}
                </div>
              </details>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">
                Price range
                <select
                  value={maxPrice}
                  onChange={(event) => {
                    setMaxPrice(event.target.value);

                    replaceParams({
                      maxPrice:
                        event.target.value === "all"
                          ? null
                          : event.target.value,
                    });
                  }}
                  className="bg-transparent font-black outline-none"
                >
                  <option value="all">Any</option>

                  <option value="5000">Under ₦5k</option><option value="10000">Under ₦10k</option>

                  <option value="20000">Under ₦20k</option>

                  <option value="30000">Under ₦30k</option><option value="50000">Under ₦50k</option>
                </select>
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">
                Sort
                <select
                  value={sortBy}
                  onChange={(event) => {
                    setSortBy(event.target.value);

                    replaceParams({
                      sort:
                        event.target.value === "recommended"
                          ? null
                          : event.target.value,
                    });
                  }}
                  className="bg-transparent font-black outline-none"
                >
                  <option value="recommended">Recommended</option><option value="newest">Newest</option>

                  <option value="rating">Top rated</option>

                  <option value="price-low">Price low to high</option>

                  <option value="price-high">Price high to low</option>
                </select>
              </label>
<div className="space-y-3 rounded-xl border p-3 text-sm"><strong>Recommendations</strong>
<p>Use searches and shopping activity to suggest listings. Turning this off clears your recommendation history.</p>
<button type="button" className="font-bold underline" disabled={personal===null} onClick={()=>void preference(false)}>{personal===null?"Checking preference…":personal?"Turn off personalisation":"Turn on personalisation"}</button>
<button type="button" className="block underline" onClick={()=>void preference(true)}>Clear recommendation history</button><p role="status">{notice}</p></div>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 text-sm font-black text-slate-500 underline underline-offset-4"
            >
              Reset
            </button>
          </section>
        </div>,document.body
      ) : null}
    </main>
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <main className="main-container py-10">
          <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
        </main>
      }
    >
      <MarketplaceContent />
    </Suspense>
  );
}

/* CampusMart 084 */

/* CampusMart 086 */
