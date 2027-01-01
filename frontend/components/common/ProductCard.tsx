"use client";

import {signal} from "@/lib/discovery";
import { Icon, Place } from "./ShopTools";
import Image from "next/image";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { useRef,useEffect,useState, type MouseEvent } from "react";
import type { Product } from "@/lib/products";
import { formatNaira, isServiceCategory } from "@/lib/products";
import { useSaved } from "./SavedContext";
import { useCart } from "./CartContext";
import { useAuth } from "./AuthContext";

export default function ProductCard({
  product,
  compact = true,
}: {
  product: Product;
  compact?: boolean;
}) {
  const { isSaved, toggleSaved } = useSaved();
  const { addToCart } = useCart();
  const { user } = useAuth();
  const [imageFailed, setImageFailed] = useState(false);

  const router=useRouter();
  const pending=useRef<number|null>(null);
  const heart=useRef<HTMLButtonElement>(null);
  useEffect(()=>()=>{if(pending.current!==null)window.clearTimeout(pending.current);pending.current=null},[product.id]);
  const sale=product as Product & {originalPrice?:number,saleEnds?:string};
  const [clock,tick]=useState(0);
  useEffect(()=>{if(!sale.saleEnds)return;tick(Date.now());const t=setInterval(()=>tick(Date.now()),15000);return ()=>clearInterval(t)},[sale.saleEnds]);
  const mins=clock&&sale.saleEnds?Math.ceil((Date.parse(sale.saleEnds)-clock)/60000):0;
  const saved = isSaved(product.id);
  const image = product.images?.[0];
  const sellerHref = product.vendorId ? `/seller/${product.vendorId}` : null;
  const ownListing = Boolean(
    user && product.vendorId && user.id === product.vendorId,
  );
  const isService = isServiceCategory(product.category);
  const matchesUserCampus = Boolean(
    user &&
    ((user.universityId &&
      product.sellerUniversityId &&
      user.universityId === product.sellerUniversityId) ||
      (user.campus &&
        product.sellerCampus &&
        user.campus.trim().toLowerCase() ===
          product.sellerCampus.trim().toLowerCase())),
  );
  const sizes = product.sizes ?? [];
  const colors = product.colors ?? [];
  const needsOptions = sizes.length > 1 || colors.length > 1;
  const hasRating = typeof product.rating === "number" && product.rating > 0;

  function handleSave(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const nowSaved = toggleSaved(product.id);if(nowSaved)void signal("save",product.id);
    if(user&&!isService)void fetch((process.env.NEXT_PUBLIC_API_URL||"http://localhost:5000")+"/api/wallet/community",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+localStorage.getItem("campusmart-token")},body:JSON.stringify({action:nowSaved?"watch":"unwatch",product:product.id})}).catch(()=>{});
    window.dispatchEvent(
      new CustomEvent("campusmart-toast", {
        detail: {
          message: nowSaved
            ? "Saved to your wishlist"
            : "Removed from saved listings",
        },
      }),
    );
  }

  function handleAdd(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (ownListing || isService || needsOptions) return;
    void signal("cart",product.id);addToCart(product, 1, {
      selectedSize: sizes.length === 1 ? sizes[0] : undefined,
      selectedColor: colors.length === 1 ? colors[0] : undefined,
    });
  }

  return (
    <article
      className={`cm20-card campusmart-product-card group flex flex-col ${compact ? "" : "h-full"}`}
    >
      <div className="cm20-card-image campusmart-product-image relative aspect-[4/3] overflow-hidden">
        <Link
          href={`/marketplace/products/${product.id}`}
          style={{touchAction:"manipulation"}}
          onClick={(e:MouseEvent<HTMLAnchorElement>)=>{
            if(!e.detail||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.button!==0)return;
            e.preventDefault();
            if(pending.current!==null){window.clearTimeout(pending.current);pending.current=null;if(!saved)heart.current?.click();return}
            pending.current=window.setTimeout(()=>{pending.current=null;router.push("/marketplace/products/"+product.id)},280)
          }}
          aria-label={`View ${product.title}`}
          className="relative block h-full w-full"
        >
          {imageFailed || !image ? (
            <div
              className="flex h-full items-center justify-center p-5 text-center text-sm font-extrabold"
              style={{ color: "var(--cm-primary)" }}
            >
              CampusMart find ✳
            </div>
          ) : (
            <Image
              src={image}
              alt={product.title}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              onError={() => setImageFailed(true)}
              className="object-cover transition duration-500 group-hover:scale-105"
            />
          )}
        </Link>
        {mins>0&&!!sale.originalPrice&&<small className="cm-sale-stamp"><s>{formatNaira(sale.originalPrice)}</s><span>{Math.round(100*(1-product.price/sale.originalPrice))}% off · {Math.floor(mins/60)}h {mins%60}m</span></small>}
        <button
          type="button"
          ref={heart} onClick={handleSave}
          aria-pressed={saved}
          className="cm20-card-heart absolute right-3 top-3 transition hover:scale-105"
          aria-label={
            saved
              ? `Remove ${product.title} from saved listings`
              : `Save ${product.title}`
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill={saved ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-[18px] w-[18px]"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"
            />
          </svg>
        </button>
      </div>
      <div className="cm-info">
        <Link href={`/marketplace/products/${product.id}`}>
          <h3>{product.title}</h3>
        </Link>
        {sellerHref ? (
          <Link href={sellerHref} className="cm-by">
            {product.shopName || product.seller}
          </Link>
        ) : (
          <span className="cm-by">{product.shopName || product.seller}</span>
        )}
        <div className={"cm-meta " + (matchesUserCampus ? "local" : "")}>
          <Place code={product.campusCode} campus={product.sellerCampus} />
          {hasRating && (
            <span>
              <Icon name="star" size={11} />
              {product.rating.toFixed(1)}
            </span>
          )}
        </div>
        <div className="cm-price">
          <div className="min-w-0"><strong>{formatNaira(clock&&sale.saleEnds&&mins<=0&&sale.originalPrice?sale.originalPrice:product.price)}</strong></div>
          {!ownListing &&
            (needsOptions || isService ? (
              <Link
                href={`/marketplace/products/${product.id}`}
                aria-label={isService ? "Enquire" : "Choose options"}
              >
                <Icon name="next" size={16} />
                <span>{isService ? "Enquire" : "Options"}</span>
              </Link>
            ) : (
              <button
                onClick={handleAdd}
                aria-label={"Add " + product.title + " to cart"}
              >
                <Icon name="plus" size={16} />
                <span>Add to cart</span>
              </button>
            ))}
        </div>
      </div>
    </article>
  );
}
