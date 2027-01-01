"use client";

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

const PAGE_SIZE = 15;

const RELATED_TERMS: Record<string, string[]> = {
  iphone: [
    "phone",
    "smartphone",
    "apple",
    "charger",
    "cable",
    "case",
    "pouch",
    "powerbank",
    "earphones",
    "headphones",
  ],

  phone: [
    "iphone",
    "android",
    "smartphone",
    "charger",
    "cable",
    "case",
    "pouch",
    "powerbank",
    "earphones",
  ],

  laptop: [
    "computer",
    "charger",
    "mouse",
    "keyboard",
    "stand",
    "bag",
    "ssd",
    "storage",
    "adapter",
  ],

  computer: ["laptop", "keyboard", "mouse", "monitor", "charger", "ssd"],

  shoe: ["shoes", "sneaker", "trainers", "bag", "clothes", "fashion"],

  shoes: ["shoe", "sneaker", "trainers", "bag", "clothes", "fashion"],

  book: ["books", "notes", "revision", "textbook", "academic", "stationery"],

  books: ["book", "notes", "revision", "textbook", "academic", "stationery"],

  food: ["drink", "snack", "meal", "breakfast", "lunch", "dinner"],
};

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

function tokens(value: string) {
  return normalise(value)
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function expandedTerms(query: string) {
  const base = tokens(query);

  const expanded = new Set<string>(base);

  for (const token of base) {
    for (const related of RELATED_TERMS[token] ?? []) {
      expanded.add(related);
    }
  }

  return Array.from(expanded);
}

function searchScore(product: MarketplaceProduct, query: string) {
  const cleanedQuery = normalise(query);

  if (!cleanedQuery) {
    return 0;
  }

  const title = normalise(product.title);

  const category = normalise(product.category);

  const description = normalise(product.description);

  const seller = normalise(
    [product.seller, product.shopName].filter(Boolean).join(" "),
  );

  let score = 0;

  if (title.includes(cleanedQuery)) {
    score += 100;
  }

  if (category.includes(cleanedQuery)) {
    score += 55;
  }

  if (description.includes(cleanedQuery)) {
    score += 30;
  }

  const directTerms = tokens(query);

  const allTerms = expandedTerms(query);

  for (const term of directTerms) {
    if (title.includes(term)) {
      score += 22;
    }

    if (category.includes(term)) {
      score += 14;
    }

    if (description.includes(term)) {
      score += 8;
    }

    if (seller.includes(term)) {
      score += 3;
    }
  }

  for (const term of allTerms) {
    if (directTerms.includes(term)) {
      continue;
    }

    if (title.includes(term)) {
      score += 7;
    }

    if (category.includes(term)) {
      score += 5;
    }

    if (description.includes(term)) {
      score += 2;
    }
  }

  return score;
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

  const [products, setProducts] = useState<MarketplaceProduct[]>([]);

  const [loading, setLoading] = useState(true);

  const [reloadKey, setReloadKey] = useState(0);

  const [error, setError] = useState("");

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

    setMaxPrice("all");setLocal(false);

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
  const candidates = eligibleProducts.filter(p=>!local||isLocalProduct(p))
    .filter(
      (p) =>
        !selected.length ||
        selected.some(
          (c) =>
            c === p.category ||
            (c === "Services" && isServiceCategory(p.category)),
        ),
    )
    .map((p) => ({ p, score: searchQuery ? searchScore(p, searchQuery) : 1 }))
    .filter((x) => x.score > 0)
    .sort(
      (a, b) =>
        sortBy==="recommended"?b.score-a.score:normalSort(a.p,b.p),
    )
    .map((x) => x.p);
  useEffect(() => setCurrentPage(1), [searchParams,local]);
  const rankedProducts=sortBy==="recommended"?mix(candidates):candidates;
useEffect(()=>{if(!loading&&marketRef.current)return observeCards(marketRef.current)},[loading,products,searchParams,currentPage,sortBy,maxPrice])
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
        change={(list) => replaceParams({ category: list.join("|") || null })}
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
        </header>{user&&<Link href="/community" className="inline-block mb-3 text-sm font-bold underline">Following & bookings</Link>}
        {error ? (
          <button onClick={() => setReloadKey((k) => k + 1)}>
            {error} · Retry
          </button>
        ) : loading ? (
          <div className="animate-pulse h-48 rounded-xl bg-slate-200" />
        ) : pageProducts.length ? (
          <div className="cm-three">
            {pageProducts.map((product) => (
              <div key={product.id} data-cm-id={product.id} className="min-w-0"><ProductCard product={product} /></div>
            ))}
          </div>
        ) : (
          <p className="py-8">
            No matches.{" "}
            <Link className="underline" href="/marketplace">
              Browse all listings
            </Link>
          </p>
        )}
        {totalPages > 1 && (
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
      {filtersOpen ? (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setFiltersOpen(false)}
            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]"
            aria-label="Close filters"
          />

          <section className="absolute inset-x-3 mx-auto max-w-lg bottom-3 rounded-[24px] border border-white/80 bg-white/95 p-5 shadow-2xl backdrop-blur-2xl">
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

            <div className="mt-5 space-y-3">{(userUniversityId||userCampus)&&<label className="block text-sm font-semibold"><input type="checkbox" checked={local} onChange={e=>setLocal(e.target.checked)}/> My campus only</label>}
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
        </div>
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
