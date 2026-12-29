"use client";
import { useState, useEffect } from "react";

import Link from "next/link";
import { useCart } from "@/components/common/CartContext";
import { Icon } from "@/components/common/ShopTools";
import { formatNaira } from "@/lib/products";
function Thumbnail({
  image,
  id,
  title,
}: {
  image?: string;
  id: number;
  title: string;
}) {
  const [failed, bad] = useState("");
  const [fresh, set] = useState("");
  useEffect(() => {
    if (image && image !== failed) return;
    const ctrl = new AbortController();
    fetch(
      (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
        "/api/products/" +
        id,
      { signal: ctrl.signal },
    )
      .then((r) => r.json())
      .then((d) => set(d.product?.images?.[0] || ""))
      .catch(() => {});
    return () => ctrl.abort();
  }, [image, failed, id]);
  const src = fresh || image;
  return src && failed !== src ? (
    <img src={src} onError={() => bad(src)} alt={title} />
  ) : (
    <span className="grid h-20 w-20 place-items-center rounded-xl bg-slate-100 text-slate-600">
      <Icon name="bag" />
    </span>
  );
}
export default function Cart() {
  const {
    items,
    itemCount,
    subtotal,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();
  return (
    <main className="cm-sheet">
      <header className="cm-head">
        <h1>Your cart</h1>
        {!!itemCount && (
          <button
            onClick={() => {
              if (confirm("Clear all items from your cart?")) clearCart();
            }}
          >
            Clear all
          </button>
        )}
      </header>
      {items.map((i) => (
        <article key={i.cartKey} className="cm-line cm-panel">
          <Link href={"/marketplace/products/" + i.id}>
            <Thumbnail key={i.id} image={i.image} id={i.id} title={i.title} />
          </Link>
          <div className="cm-grow">
            <strong>{i.title}</strong>
            <small>
              {[i.seller, i.selectedSize, i.selectedColor]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <b>{formatNaira(i.price * i.quantity)}</b>
            <div className="cm-qty">
              <button
                aria-label={"Reduce " + i.title}
                disabled={i.quantity === 1}
                onClick={() => updateQuantity(i.cartKey, i.quantity - 1)}
              >
                <Icon name="minus" size={15} />
              </button>
              {i.quantity}
              <button
                aria-label={"Increase " + i.title}
                onClick={() => updateQuantity(i.cartKey, i.quantity + 1)}
              >
                <Icon name="plus" size={15} />
              </button>
              <button
                aria-label={"Remove " + i.title}
                onClick={() => removeFromCart(i.cartKey)}
              >
                <Icon name="trash" />
              </button>
            </div>
          </div>
        </article>
      ))}
      {items.length ? (
        <>
          <section className="cm-panel cm-totals">
            <h2>Order summary</h2>
            <div>
              Subtotal ({itemCount})<b>{formatNaira(subtotal)}</b>
            </div>
            <div>
              Service fee<b>{formatNaira(100)}</b>
            </div>
            <div>
              Total<b>{formatNaira(subtotal + 100)}</b>
            </div>
          </section>
          <Link className="cm-cta" href="/checkout">
            Proceed to checkout <Icon name="next" />
          </Link>
        </>
      ) : (
        <p>Your cart is empty.</p>
      )}
      <Link href="/marketplace" className="cm-back">
        <Icon name="back" size={15} /> Continue shopping
      </Link>
    </main>
  );
}
