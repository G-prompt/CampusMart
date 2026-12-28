import Image from "next/image";
import Link from "next/link";
import ProductCard from "@/components/common/ProductCard";
import PersonalisedShelf from "@/components/common/PersonalisedShelf";
import type { Product } from "@/lib/products";

// The homepage reflects active, eligible listings from the backend. Do not use
// fixture arrays, cached mock products or invented popularity scores.
export const dynamic = "force-dynamic";

const configuredBackendOrigin = process.env.CAMPUSMART_BACKEND_ORIGIN?.trim();
const configuredPublicApi = process.env.NEXT_PUBLIC_API_URL?.trim();
const API_URL = (
  configuredBackendOrigin ||
  (configuredPublicApi && /^https?:\/\//i.test(configuredPublicApi)
    ? configuredPublicApi
    : "http://127.0.0.1:5000")
).replace(/\/+$/, "");

// Pre-launch editorial imagery is kept separate from customer listings and Supabase.
// At public launch: switch this to false, then delete public/campusmart-prelaunch/.
// Actual product cards ALWAYS come from the product API, never these preview assets.
const SHOW_PRELAUNCH_VISUALS = true;

const categories = [
  { name: "Fashion", subtitle: "Styles & more", value: "Clothes & Accessories", icon: "fashion", imageCategories: ["Clothes & Accessories"], preview: "fashion" },
  { name: "Technology", subtitle: "Smart student gear", value: "Technology", icon: "tech", imageCategories: ["Technology"], preview: "technology" },
  { name: "Food & drinks", subtitle: "Something good", value: "Food & Drink", icon: "food", imageCategories: ["Food & Drink"], preview: "food" },
  { name: "Books & study", subtitle: "Study essentials", value: "Books", icon: "book", imageCategories: ["Books", "Printing & Stationery"], preview: "study" },
  { name: "Hostel essentials", subtitle: "Make it your space", value: "Home & Hostel Essentials", icon: "home", imageCategories: ["Home & Hostel Essentials"], preview: "hostel" },
  { name: "Beauty & care", subtitle: "Everyday care", value: "Hair & Beauty", icon: "beauty", imageCategories: ["Hair & Beauty", "Cosmetics & Deodorants"], preview: "beauty" },
] as const;

function Arrow({ className = "h-4 w-4" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
}

function CategoryIcon({ type }: { type: string }) {
  let paths: React.ReactNode;
  switch (type) {
    case "fashion": paths = <><path d="m9 4 3-2 3 2 4 3-2 4-2-1v11H9V10l-2 1-2-4 4-3Z"/><path d="M9 4c0 2 6 2 6 0"/></>; break;
    case "tech": paths = <><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M10 17h4"/></>; break;
    case "food": paths = <><path d="M4 3v8a3 3 0 0 0 6 0V3M7 3v18M16 21V4c3 2 4 5 4 9h-4"/></>; break;
    case "book": paths = <><path d="M12 6a9 9 0 0 0-9-2v15a9 9 0 0 1 9 2 9 9 0 0 1 9-2V4a9 9 0 0 0-9 2ZM12 6v15"/></>; break;
    case "home": paths = <><path d="m3 11 9-8 9 8v10H3V11Z"/><path d="M9 21v-7h6v7"/></>; break;
    default: paths = <><path d="M12 3c-3 4-7 7-7 11a7 7 0 0 0 14 0c0-4-4-7-7-11Z"/><path d="M9 16c0 2 1 3 3 3"/></>; break;
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-10 w-10 sm:h-12 sm:w-12" aria-hidden="true">{paths}</svg>;
}

async function getAvailableListings(): Promise<Product[]> {
  try {
    const response = await fetch(`${API_URL}/api/products`, {
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) return [];
    const data: { success?: boolean; products?: Product[] } = await response.json();
    return data.success && Array.isArray(data.products) ? data.products : [];
  } catch {
    return [];
  }
}

function SectionHeading({ eyebrow, title, description, href, linkText }: {
  eyebrow: string; title: string; description: string; href: string; linkText: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <span className="cm20-eyebrow">{eyebrow}</span>
        <h2 className="cm20-section-title mt-3">{title}</h2>
        <p className="cm20-muted mt-2 max-w-xl text-sm sm:text-base">{description}</p>
      </div>
      <Link href={href} className="cm20-section-link inline-flex items-center gap-2 text-sm font-extrabold">{linkText} <Arrow /></Link>
    </div>
  );
}

function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
      {products.map(product => <ProductCard key={product.id} product={product} compact={false} />)}
    </div>
  );
}

export default async function HomePage() {
  const listings = await getAvailableListings();
  const trending = [...listings]
    .filter(product => Number(product.demandScore ?? 0) > 0)
    .sort((a, b) => Number(b.demandScore ?? 0) - Number(a.demandScore ?? 0) || b.id - a.id)
    .slice(0, 8);
  const prelaunchPicks = listings.slice(8, 16).length ? listings.slice(8, 16) : listings.slice(0, 8);
  const hasDemandData = trending.length > 0;

  return (
    <main className="cm20-home">
      {/* Original student hero photo, branding, navbar and floating dock are preserved. */}
      <section className="cm20-hero cm20-hero-photo" aria-label="Students together on campus">
        <div className="main-container flex min-h-[510px] items-center py-16 sm:min-h-[580px] lg:min-h-[650px]">
          <div className="relative z-10 max-w-[730px]">
            <span className="cm20-eyebrow cm20-eyebrow-on-photo">Your campus, your community</span>
            <h1 className="cm20-title mt-6">Campus life,<br/><em>sorted.</em></h1>
            <p className="mt-7 max-w-[540px] text-base leading-[1.8] text-white/85 sm:text-lg">Find the things you love, discover student-owned businesses and make everyday campus life a little easier.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/marketplace" className="cm20-primary">Explore the marketplace</Link>
              <Link href="/sell" className="cm20-secondary cm20-hero-secondary">Start selling</Link>
            </div>
          </div>
        </div>
        <p className="absolute bottom-3 right-4 rounded bg-black/45 px-2 py-1 text-[10px] text-white backdrop-blur-sm">
          Photo by <a href="https://unsplash.com/@leiadakrozjhen" target="_blank" rel="noreferrer" className="underline">Leiada Krözjhen</a> on Unsplash
        </p>
      </section>

      {/* Circular photo-led categories inspired by marketplace category discovery. */}
      <section className="main-container py-12 sm:py-16 lg:py-20">
        <SectionHeading eyebrow="Start exploring" title="Shop by category" description="A little bit of everything, right here on campus." href="/marketplace" linkText="See all listings" />
        <div className="mt-7 grid grid-cols-3 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-6">
          {categories.map((category, index) => {
            const preview = listings.find(product =>
              (category.imageCategories as readonly string[]).includes(product.category) &&
              Boolean(product.images?.[0])
            );
            return (
              <Link key={category.name} href={`/marketplace?category=${encodeURIComponent(category.value)}`} className="cm20-category-round group">
                <span className={`cm20-category-photo cm20-category-photo-${index + 1}`}>
                  {SHOW_PRELAUNCH_VISUALS ? (
                    <Image src={`/campusmart-prelaunch/categories/${category.preview}.webp`} alt="" fill sizes="(max-width: 640px) 29vw, (max-width: 1024px) 22vw, 160px" className="object-cover transition-transform duration-300 group-hover:scale-110" />
                  ) : preview?.images?.[0] ? (
                    <Image src={preview.images[0]} alt="" fill unoptimized sizes="(max-width: 640px) 29vw, (max-width: 1024px) 22vw, 160px" className="object-cover transition-transform duration-300 group-hover:scale-110" />
                  ) : (
                    <CategoryIcon type={category.icon} />
                  )}
                </span>
                <span className="mt-3 block text-center text-[12px] font-extrabold leading-snug sm:text-[15px]">{category.name}</span>
                <span className="cm20-muted mt-1 hidden text-center text-xs sm:block">{category.subtitle}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* The approved grid replaces the old horizontal Just In carousel. */}
      {/* Pre-launch visual layout only. No actual paid placements or monetisation claims. */}
      {SHOW_PRELAUNCH_VISUALS && (
        <section className="cm20-sponsored-preview py-12 sm:py-16" aria-label="CampusMart Sponsored preview">
          <div className="main-container">
            <div className="cm20-sponsored-inner rounded-[26px] p-5 sm:p-8">
              <span className="cm20-eyebrow">Preview · sponsored placements not live</span>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="cm20-section-title">CampusMart Sponsored</h2>
                  <p className="cm20-muted mt-2 max-w-xl text-sm">Here's where verified, Admin-approved promoted listings will appear. The cards below are category previews, not paid advertisements.</p>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  { title: "Campus fashion", image: "fashion", category: "Clothes & Accessories" },
                  { title: "Everyday tech", image: "technology", category: "Technology" },
                  { title: "Hostel essentials", image: "hostel", category: "Home & Hostel Essentials" },
                ].map(item => (
                  <Link key={item.image} href={`/marketplace?category=${encodeURIComponent(item.category)}`} className="cm20-sponsored-demo group overflow-hidden rounded-2xl">
                    <span className="relative block aspect-[8/5] overflow-hidden">
                      <Image src={`/campusmart-prelaunch/categories/${item.image}.webp`} alt="" fill sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 380px" className="object-cover transition-transform group-hover:scale-105" />
                    </span>
                    <span className="block px-4 pb-4 pt-3">
                      <span className="text-sm font-extrabold">{item.title}</span>
                      <span className="cm20-muted mt-1 block text-xs">Illustrative category preview · explore listings</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="cm20-surface py-12 sm:py-16 lg:py-20">
        <div className="main-container">
          <SectionHeading eyebrow="Fresh on campus" title="Just landed" description="New finds from students and campus sellers." href="/marketplace" linkText="View marketplace" />
          {listings.length ? <ProductGrid products={listings.slice(0, 8)} /> : (
            <div className="cm20-empty mt-7 rounded-2xl border border-dashed p-10 text-center">
              <h3 className="text-lg font-extrabold">The good stuff is coming.</h3>
              <p className="cm20-muted mt-2 text-sm">There aren't any available listings yet.</p>
            </div>
          )}
        </div>
      </section>

      {/* The same confirmed/completed-order demand signal used by the marketplace. */}
      <section className="cm20-merch-section py-12 sm:py-16 lg:py-20">
        <div className="main-container">
          <SectionHeading
            eyebrow={hasDemandData ? "Based on campus demand" : "Pre-launch discovery"}
            title={hasDemandData ? "Trending on Campus" : "Campus picks"}
            description={hasDemandData
              ? "Popular finds based on confirmed and completed order activity, not paid placement."
              : "Explore more real CampusMart listings while organic trending data builds up."}
            href="/marketplace" linkText="Explore more"
          />
          {(hasDemandData ? trending : prelaunchPicks).length ? (
            <ProductGrid products={hasDemandData ? trending : prelaunchPicks} />
          ) : (
            <div className="cm20-empty mt-7 rounded-2xl border border-dashed p-8 text-sm">
              <p className="font-extrabold">Campus trends are taking shape.</p>
              <p className="cm20-muted mt-1">Real listings will appear when CampusMart has eligible active sellers.</p>
            </div>
          )}
        </div>
      </section>

      <PersonalisedShelf products={listings} />

      <section className="main-container py-12 sm:py-16 lg:py-20">
        <div className="cm20-feature-card p-8 sm:p-12 lg:p-14">
          <div className="max-w-3xl">
            <span className="cm20-feature-eyebrow text-[11px] font-bold uppercase tracking-[.18em]">More than a marketplace</span>
            <h2 className="mt-4 text-[2.2rem] font-black leading-[1.06] tracking-[-.055em] sm:text-5xl">Your next opportunity could be right on campus.</h2>
            <p className="mt-5 max-w-lg text-sm leading-7 sm:text-base">Discover creative services, connect with student businesses and find the people who can help you get things done.</p>
            <Link href="/marketplace/services" className="mt-7 inline-flex items-center gap-2 px-5 py-3 text-sm font-extrabold">Explore services <Arrow /></Link>
          </div>
        </div>
      </section>

    </main>
  );
}
