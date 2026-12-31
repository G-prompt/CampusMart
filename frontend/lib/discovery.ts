import type { Product } from "./products";
const api =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
  "/api/products/";
export function mix<T extends { vendorId?: string | null }>(list: T[]) {
  const left = list.slice(),
    out: T[] = [];
  while (left.length) {
    const row = out.slice(out.length - (out.length % 3));
    const last = out[out.length - 1]?.vendorId;
    let j = left.findIndex(
      (x) => x.vendorId !== last && !row.some((y) => x.vendorId === y.vendorId),
    );
    if (j < 0) j = left.findIndex((x) => x.vendorId !== last);
    out.push(left.splice(Math.max(0, j), 1)[0]);
  }
  return out;
}
export const guestKey = "cm-guest-interest";
export async function signal(
  kind: string,
  value?: number | string | number[] | boolean,
) {
  try {
    const token = localStorage.getItem("campusmart-token");
    if (!token) {
      if (kind === "clear") sessionStorage.removeItem(guestKey);
      if (kind === "settings") {
        sessionStorage.removeItem(guestKey);
        sessionStorage.setItem("cm-disable", String(!value));
      }
      const enabled = sessionStorage.getItem("cm-disable") !== "true";
      if (enabled && (kind === "search" || kind === "category"))
        sessionStorage.setItem(guestKey, String(value).slice(0, 80));
      return { enabled };
    }
    const response = await fetch(api + "activity", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind,
        ids:
          typeof value === "number"
            ? [value]
            : Array.isArray(value)
              ? value
              : undefined,
        term: typeof value === "string" ? value : undefined,
        enabled: typeof value === "boolean" ? value : undefined,
      }),
      keepalive: true,
    });
    if (response.ok) return (await response.json()) as { enabled: boolean };
  } catch {}
}
export async function catalogue(
  url: string,
  abort: AbortSignal,
  signed: boolean,
) {
  const token = signed ? localStorage.getItem("campusmart-token") : null;
  if (token) {
    const response = await fetch(
      url.replace("/api/products", "/api/products/feed"),
      {
        signal: abort,
        cache: "no-store",
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      },
    );
    if (response.ok) return response;
  }
  return fetch(url, { signal: abort, cache: "no-store" });
}
export function guestOrder<T extends Product>(rows: T[]) {
  const term =
    sessionStorage.getItem(guestKey)?.toLowerCase().replace(/s$/, "") || "";
  let id = sessionStorage.getItem("cm-visitor");
  if (!id) {
    id = String(Math.random());
    sessionStorage.setItem("cm-visitor", id);
  }
  const seed = id + Math.floor(Date.now() / 172800000);
  function score(p: T) {
    let h = 13;
    for (const c of seed + p.id) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
    return (
      Number(
        !!term && (p.title + " " + p.category).toLowerCase().includes(term),
      ) *
        2 +
      Math.abs(Math.sin(h * 1321))
    );
  }
  return mix(
    rows
      .map((p) => ({ p, s: score(p) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.p),
  );
}
export function observeCards(root: HTMLElement) {
  if (!("IntersectionObserver" in window)) return;
  const timers = new Map<Element, number>(),
    seen = new Set<number>();
  let batch: number[] = [],
    flush = 0;
  const send = () => {
    clearTimeout(flush);
    if (batch.length) void signal("seen", batch.splice(0));
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target;
        clearTimeout(timers.get(el));
        if (entry.intersectionRatio < 0.5) continue;
        timers.set(
          el,
          window.setTimeout(() => {
            const id = Number(el.getAttribute("data-cm-id"));
            if (!id || seen.has(id) || !el.isConnected || document.hidden)
              return;
            seen.add(id);
            batch.push(id);
            observer.unobserve(el);
            clearTimeout(flush);
            flush = window.setTimeout(send, 400);
          }, 900),
        );
      }
    },
    { threshold: [0.5], rootMargin: "-70px 0px -76px 0px" },
  );
  root.querySelectorAll("[data-cm-id]").forEach((el) => observer.observe(el));
  return () => {
    observer.disconnect();
    timers.forEach((t) => clearTimeout(t));
    send();
  };
}
