"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSaved } from "@/components/common/SavedContext";
import { useCampusMartConfirm } from "@/components/common/CampusMartConfirm";
import { Icon } from "@/components/common/ShopTools";
import { formatNaira, type Product } from "@/lib/products";

export default function Page() {
  const { savedIds, removeSaved, clearSaved, saveProduct } = useSaved();
  const confirm = useCampusMartConfirm();
  const [removed, setRemoved] = useState<Product | null>(null);
  const [list, setList] = useState<Map<number, Product> | null>(null);
  const [error, setError] = useState(false);
  const [retry, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    fetch(
      (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
        "/api/products",
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok || !data.success || !Array.isArray(data.products))
          throw Error();
        if (!controller.signal.aborted)
          setList(new Map(data.products.map((p: Product) => [p.id, p])));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 7000);
    return () => clearTimeout(timer);
  }, [removed]);
  const unavailable = savedIds.filter((id) => !list?.has(id));
  return (
    <main className="cm-studio cm-wishes">
      <div className="cm-title">
        <h1>
          Wishlist <small>{savedIds.length}</small>
        </h1>
        {savedIds.length > 0 && (
          <button
            onClick={async () => {
              if (
                await confirm({
                  title: "Clear wishlist?",
                  description: "Remove all saved listings from this wishlist?",
                  danger: true,
                })
              ) {
                clearSaved();
                setRemoved(null);
              }
            }}
          >
            Clear all
          </button>
        )}
      </div>
      {removed && !savedIds.includes(removed.id) && (
        <div className="cm-undo" role="status">
          <span>Removed {removed.title}</span>
          <button
            onClick={() => {
              saveProduct(removed.id);
              setRemoved(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
      {!savedIds.length ? (
        <div className="cm-wish-empty">
          <Icon name="heart" size={32} />
          <strong>Your wishlist is empty</strong>
          <p>Tap the heart on a listing to save it here.</p>
          <Link href="/marketplace">Explore shop</Link>
        </div>
      ) : error ? (
        <p role="alert">
          Couldn’t load your wishlist.{" "}
          <button onClick={() => reload((n) => n + 1)}>Try again</button>
        </p>
      ) : !list ? (
        <p role="status">Loading wishlist…</p>
      ) : (
        <>
          <ul>
            {savedIds.map((id) => {
              const p = list.get(id);
              if (!p) return null;
              return (
                <li key={id}>
                  <Link
                    className="cm-wish-product"
                    href={"/marketplace/products/" + id}
                  >
                    <img
                      src={p.images?.[0] || "/campusmart-logo.webp"}
                      alt=""
                      onError={(e) => {
                        if (
                          !e.currentTarget.src.endsWith("/campusmart-logo.webp")
                        )
                          e.currentTarget.src = "/campusmart-logo.webp";
                      }}
                    />
                    <div>
                      <h2>{p.title}</h2>
                      <small>
                        {[
                          p.shopName || p.seller,
                          p.campusCode || p.sellerCampus,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      <strong>{formatNaira(p.price)}</strong>
                    </div>
                  </Link>
                  <button
                    aria-label={"Remove " + p.title + " from wishlist"}
                    onClick={() => {
                      removeSaved(id);
                      setRemoved(p);
                    }}
                  >
                    <Icon name="heart" size={21} />
                  </button>
                </li>
              );
            })}
          </ul>
          {unavailable.length > 0 && (
            <div className="cm-undo">
              <span>{unavailable.length} currently unavailable</span>
              <button
                onClick={async () => {
                  if (
                    await confirm({
                      title: "Remove unavailable items?",
                      description:
                        "These items could return to the shop later.",
                      danger: true,
                    })
                  )
                    unavailable.forEach((id) => removeSaved(id));
                }}
              >
                Remove
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
