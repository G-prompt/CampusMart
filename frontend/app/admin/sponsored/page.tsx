"use client";
import Banners from "@/components/admin/Banners"
import { useState, useEffect } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { adminApi, btn, field, primary } from "@/components/admin/controls";
type Shop = {
  businessName: string;
  userId: string;
  campus: string;
  eligible: boolean;
  shopLogo?: string;
  adImage?: string;
  promotedAt?: string;
};
export default function Page() {
  const [shops, set] = useState<Shop[]>([]),
    [query, q] = useState(""),
    [active, show] = useState(""),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  async function load(search = "", notice = "") {
    lock(true);
    say("");
    try {
      const d = await adminApi("sponsored?q=" + encodeURIComponent(search));
      set(d.shops);
      show(search);
      say(notice);
    } catch (e) {
      say(String(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(s: Shop, data: FormData, remove = false) {
    if (remove && !confirm("Remove " + s.businessName + " from Sponsored?"))
      return;
    lock(true);
    data.set("action", remove ? "remove" : "promote");
    try {
      await adminApi("sponsored/" + s.userId, data);
      q("");
      await load(
        "",
        s.businessName + (remove ? " removed." : " moved to the front."),
      );
    } catch (e) {
      say(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <AdminShell title="Sponsored">
      <main className="mx-auto max-w-5xl p-5 space-y-4">
        <h1 className="text-2xl font-black">CampusMart Sponsored</h1>
        <Banners/>
        <p className="text-sm">
          Search an existing shop to promote it. Its logo is used automatically.
          For shops without a logo, add a JPG, PNG or WebP up to 5 MB.
        </p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(query.trim());
          }}
        >
          <input
            className={field + " flex-1"}
            value={query}
            onChange={(e) => q(e.target.value)}
            placeholder="Search shops, e.g. Bari Wears"
            aria-label="Shop name"
          />
          <button disabled={busy} className={primary}>
            Search
          </button>
          <button
            type="button"
            disabled={busy}
            className={btn}
            onClick={() => {
              q("");
              void load();
            }}
          >
            Current placements
          </button>
        </form>
        <p role="status" className="text-sm text-amber-900">
          {busy ? "Updating…" : msg}
        </p>
        <h2 className="font-bold">
          {active ? "Matches for “" + active + "”" : "Homepage order"}
        </h2>
        {!busy && !shops.length && !msg && (
          <p>{active ? "No shops found." : "No sponsored shops yet."}</p>
        )}
        {shops.map((s, i) => (
          <form
            key={s.userId}
            className="flex flex-wrap items-center gap-4 rounded-xl border bg-white p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save(s, new FormData(e.currentTarget));
            }}
          >
            {!active && <strong>{i + 1}</strong>}
            {(s.shopLogo || s.adImage) && (
              <img
                src={s.shopLogo || s.adImage}
                className="h-16 w-16 rounded-xl object-contain"
                alt=""
              />
            )}
            <div className="flex-1">
              <strong>{s.businessName}</strong>
              <p className="text-xs text-slate-600">
                {s.campus} {s.promotedAt ? "· Promoted" : ""}{" "}
                {!s.eligible ? "· Hidden – no eligible listing" : ""}
              </p>
            </div>
            {!s.shopLogo && (
              <input
                type="file"
                aria-label={"Image for " + s.businessName}
                className="w-52 text-xs"
                name="image"
                required={!s.adImage}
                accept="image/jpeg,image/png,image/webp"
              />
            )}
            <button disabled={busy || !s.eligible} className={primary}>
              Move to front
            </button>
            {s.promotedAt && (
              <button
                disabled={busy}
                type="button"
                className={btn + " text-red-700"}
                onClick={() => void save(s, new FormData(), true)}
              >
                Remove
              </button>
            )}
          </form>
        ))}
      </main>
    </AdminShell>
  );
}
