"use client";
import { useState, useEffect } from "react";
import { adminApi, btn, primary, field } from "./controls";
type Banner = { slot: number; image: string; label: string; href: string };
function FilePreview({ a, slot }: { a?: Banner; slot: number }) {
  const [file, select] = useState<File>();
  const [url, show] = useState("");
  useEffect(() => {
    if (!file) {
      show("");
      return;
    }
    const u = URL.createObjectURL(file);
    show(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <>
      {url || a?.image ? (
        <img
          src={url || a?.image}
          alt={url ? "Selected banner" : a?.label}
          className="w-full aspect-[12/5] object-cover rounded-lg"
        />
      ) : (
        <div className="aspect-[12/5] bg-slate-100 rounded-lg grid place-items-center">
          Empty
        </div>
      )}
      {url && <small className="text-amber-800">Preview · unsaved</small>}
      <input
        aria-label={"Image for slot " + slot}
        type="file"
        name="image"
        required={!a}
        accept="image/jpeg,image/png,image/webp"
        className="w-full text-xs"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.setCustomValidity(
            f && f.size > 5242880 ? "Choose an image up to 5 MB." : "",
          );
          e.target.reportValidity();
          select(f);
        }}
      />
    </>
  );
}
export default function Banners() {
  const [ads, set] = useState<Banner[]>([]),
    [busy, lock] = useState(true),
    [msg, say] = useState("");
  const [ready, setReady] = useState(false);
  async function load() {
    lock(true);
    try {
      set((await adminApi("sponsored/banners")).banners);
      setReady(true);
    } catch (e) {
      setReady(false);
      say(String(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(slot: number, f: FormData, remove = false) {
    if (!ready) {
      say("Reload banner slots before saving.");
      return;
    }
    let link = String(f.get("href") || "").trim();
    if (!remove && link && !link.startsWith("/")) {
      if (!link.includes(":")) link = "https://" + link;
      try {
        const u = new URL(link);
        if (
          u.protocol !== "https:" ||
          u.username ||
          u.password ||
          !u.hostname.includes(".")
        )
          throw Error();
        f.set("href", u.href);
      } catch {
        say("Enter a valid HTTPS website address.");
        return;
      }
    }
    if (remove && !confirm("Remove this banner?")) return;
    lock(true);
    say("Updating…");
    if (remove) f.set("action", "remove");
    try {
      await adminApi("sponsored/banners/" + slot, f);
      say("Banners updated");
      await load();
    } catch (e) {
      lock(false);
      say(String(e));
    }
  }
  return (
    <details className="rounded-xl bg-white p-4 border">
      <summary className="cursor-pointer font-bold">
        Home and Shop banners · {ads.length} / 6
      </summary>
      <p className="my-3 text-sm">
        Banners rotate in slot order. Use a 1200 × 500 JPG, PNG or WebP up to 5
        MB. Enter the advertiser’s website or leave the link blank.
      </p>
      <p role="status">{msg}</p>
      {!ready && !busy && (
        <button
          type="button"
          className={btn}
          onClick={() => {
            say("");
            void load();
          }}
        >
          Retry loading banners
        </button>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => {
          const slot = i + 1,
            a = ads.find((v) => v.slot === slot);
          return (
            <form
              className="grid gap-2 rounded-xl border p-3 min-w-0"
              key={slot + String(a?.image)}
              onSubmit={(e) => {
                e.preventDefault();
                void save(slot, new FormData(e.currentTarget));
              }}
            >
              <b>Slot {slot}</b>
              <FilePreview a={a} slot={slot} />
              <input
                name="label"
                placeholder="Describe this ad"
                maxLength={100}
                required
                defaultValue={a?.label}
                className={field}
              />
              <input
                name="href"
                aria-label="Advertiser website"
                placeholder="Website · https://example.com"
                maxLength={400}
                defaultValue={a?.href}
                className={field}
              />
              <div>
                <button disabled={busy || !ready} className={primary}>
                  Save
                </button>
                {a && (
                  <button
                    disabled={busy || !ready}
                    type="button"
                    className={btn}
                    onClick={() => save(slot, new FormData(), true)}
                  >
                    Remove
                  </button>
                )}
              </div>
            </form>
          );
        })}
      </div>
    </details>
  );
}
