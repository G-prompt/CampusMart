export type Item = {
  id: number;
  vendorId: string;
  title: string;
  category: string;
  sellerUniversityId?: string | null;
  sellerCampus?: string | null;
};
export type Interest = { kind: string; term: string; age: number };
const weights: Record<string, number> = {
  search: 6,
  view: 2,
  category: 3,
  save: 5,
  cart: 6,
  enquiry: 7,
  buy: 4,
};
export function words(txt: string) {
  return [
    ...new Set(
      txt
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, " ")
        .split(/\s+/)
        .filter((x) => x.length > 1 && x.length <= 32 && !/^\d+$/.test(x))
        .map((x) => x.replace(/ies$/, "y").replace(/([^s])s$/, "$1")),
    ),
  ].slice(0, 10);
}
export function mix<T extends { vendorId?: string | null }>(items: T[]) {
  const pending = items.slice(),
    out: T[] = [];
  while (pending.length) {
    const taken = out
      .slice(out.length - (out.length % 3))
      .map((p) => p.vendorId);
    const last = out[out.length - 1]?.vendorId;
    let j = pending.findIndex(
      (p) => !taken.includes(p.vendorId) && last !== p.vendorId,
    );
    if (j < 0) j = pending.findIndex((p) => last !== p.vendorId);
    out.push(pending.splice(Math.max(j, 0), 1)[0]);
  }
  return out;
}
export function rotate<T extends Item>(
  items: T[],
  viewer: string,
  school: string,
  campus: string,
  history: Interest[],
  seen: Map<number, number>,
  now = Date.now(),
) {
  const epoch = Math.floor(now / 172800000);
  const terms = new Map<string, number>();
  for (const h of history)
    for (const word of words(h.term)) {
      terms.set(
        word,
        Math.min(
          24,
          (terms.get(word) || 0) + (weights[h.kind] || 0) * 2 ** (-h.age / 7),
        ),
      );
    }
  const ranked = items.map((p, i) => {
    let seed = 2166136261;
    for (const ch of viewer + "|" + epoch + "|" + p.id)
      seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    const rnd = (seed >>> 0) / 4294967296;
    const local = Number(
      school
        ? school === p.sellerUniversityId
        : !!campus && campus === p.sellerCampus,
    );
    const match = words(p.title + " " + p.category).reduce(
      (n, t) => n + (terms.get(t) || 0),
      0,
    );
    const exposure = seen.get(p.id) || 0;
    return { p, local, rnd, match, exposure, i };
  });
  // Eight interest slots, five local, three low exposure, two recent and two discovery.
  const slots = [0, 1, 2, 0, 3, 1, 0, 4, 0, 1, 2, 0, 1, 0, 3, 0, 2, 1, 4, 0];
  const queues = Array.from({ length: 5 }, (_, k) => {
    const score = (x: (typeof ranked)[number]) =>
      x.local * 2 +
      x.rnd +
      (1 / (1 + x.exposure)) * 0.45 +
      (k === 0
        ? Math.min(10, x.match)
        : k === 2
          ? 4 / (1 + x.exposure)
          : k === 3
            ? 5 / (1 + x.i / 5)
            : 0);
    return ranked
      .slice()
      .sort((a, b) => score(b) - score(a))
      .reverse();
  });
  const chosen = new Set<number>(),
    out: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const q = queues[slots[i % 20]];
    while (q.length && chosen.has(q[q.length - 1].p.id)) q.pop();
    const x = q.pop()!;
    chosen.add(x.p.id);
    out.push(x.p);
  }
  return mix(out);
}
