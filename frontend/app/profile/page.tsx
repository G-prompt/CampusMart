"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, Place } from "@/components/common/ShopTools";
import { useAuth } from "@/components/common/AuthContext";
import { formatNaira } from "@/lib/products";
import AccountPanel from "@/components/common/AccountPanel";
type Order = {
  id: string;
  status: string;
  total: number;
  items: { productTitle: string; product?: { images?: string[] } }[];
};
const links = [
  ["box", "My orders", "/buyer/orders"],
  ["heart", "Wishlist", "/marketplace/favourites"],
  ["wallet", "Wallet", "/wallet"],
  ["help", "Support", "/support"],
] as const;
export default function Profile() {
  const { user } = useAuth();
  const [history, set] = useState<{ id: string; orders: Order[] | null }>();
  useEffect(() => {
    if (!user) return;
    const ctrl = new AbortController();
    fetch(
      (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
        "/api/orders/mine",
      {
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + localStorage.getItem("campusmart-token"),
        },
        signal: ctrl.signal,
      },
    )
      .then((r) => r.json())
      .then((d) => {
        if (!ctrl.signal.aborted)
          set({ id: user.id, orders: d.success ? d.orders : null });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) set({ id: user.id, orders: null });
      });
    return () => ctrl.abort();
  }, [user?.id]);
  if (!user) return <AccountPanel />;
  const orders = history?.id === user.id ? history.orders : undefined;
  return (
    <main className="cm-sheet">
      <header className="cm-head">
        <div className="cm-avatar">
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt="" />
          ) : (
            user.name?.charAt(0)
          )}
        </div>
        <div className="cm-grow">
          <h1>{user.name}</h1>
          <small>{user.email}</small>
          <br />
          <Place code={user.university?.shortName} campus={user.campus} />
        </div>
        <Link
          href="/profile/settings"
          aria-label="Settings"
          className="cm-round"
        >
          <Icon name="gear" size={23} />
        </Link>
      </header>
      <Link href="/buyer/orders" className="cm-panel cm-head">
        <div>
          <small>Total orders</small>
          <h2>{orders?.length ?? "—"}</h2>
        </div>
        <b>
          View all <Icon name="next" size={14} />
        </b>
      </Link>
      <div className="cm-shortcuts">
        {links.map(([icon, title, path]) => (
          <Link key={path} href={path}>
            <Icon name={icon} size={24} />
            {title}
          </Link>
        ))}
      </div>
      <h2>Recent orders</h2>
      {orders?.slice(0, 3).map((o) => (
        <Link key={o.id} className="cm-line cm-panel" href="/buyer/orders">
          {o.items[0]?.product?.images?.[0] && (
            <img alt="" src={o.items[0].product.images[0]} />
          )}
          <div className="cm-grow">
            <strong>{o.items[0]?.productTitle || "Order"}</strong>
            <small>
              {formatNaira(o.total)}
              {o.items.length > 1 && " · " + o.items.length + " items"}
            </small>
          </div>
          <small className="cm-status">{o.status}</small>
        </Link>
      ))}
      {!orders?.length && (
        <p>
          {orders === undefined
            ? "Loading orders…"
            : orders === null
              ? "Order history unavailable."
              : "No orders yet."}
        </p>
      )}
      {user.role === "vendor" && (
        <Link className="cm-panel cm-head" href="/vendor/dashboard">
          Seller dashboard <Icon name="next" />
        </Link>
      )}
    </main>
  );
}
