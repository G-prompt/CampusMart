import type { Product } from "@/lib/products";

/** First-party catalogue search. No access to third-party browsing or chat history. */
const synonyms: Record<string, string[]> = {
  shirt: ["tshirt", "t shirt", "tee", "top", "vest", "sweater", "blouse", "clothes", "clothing", "fashion"],
  tshirt: ["shirt", "tee", "top", "vest", "clothes"],
  clothes: ["fashion", "shirt", "vest", "sweater", "jeans", "trousers", "dress", "clothing"],
  clothing: ["clothes", "shirt", "vest", "sweater", "fashion"],
  cap: ["hat", "headwear", "fashion", "clothes"],
  sneaker: ["shoe", "shoes", "footwear", "trainers"],
  shoes: ["sneaker", "footwear", "trainers"],
  necklace: ["jewellery", "jewelry", "chain", "pendant", "accessories"],
  phone: ["mobile", "smartphone", "telephone", "technology"],
  charger: ["charging", "cable", "adapter", "powerbank", "power bank", "utilities"],
  utility: ["utilities", "essentials", "home", "hostel", "gadgets"],
  utilities: ["utility", "essentials", "home", "hostel", "gadgets"],
  book: ["textbook", "novel", "study", "academic", "books"],
  books: ["book", "textbook", "novel", "study"],
};

export const normaliseCatalogueText = (value: string) =>
  value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

const includesTerm = (text: string, term: string) =>
  text.includes(term) && term.length > 1;

export function scoreProductSearch(product: Product, query: string): number {
  const clean = normaliseCatalogueText(query);
  if (!clean) return 1;
  const title = normaliseCatalogueText(product.title || "");
  const category = normaliseCatalogueText(product.category || "");
  const description = normaliseCatalogueText(product.description || "");
  const seller = normaliseCatalogueText(product.seller || "");
  const tokens = clean.split(" ").filter(t => t.length > 1);
  let score = 0;
  if (includesTerm(title, clean)) score += 140;
  if (includesTerm(category, clean)) score += 70;
  if (includesTerm(description, clean)) score += 20;
  for (const token of tokens) {
    if (includesTerm(title, token)) score += 32;
    if (includesTerm(category, token)) score += 16;
    if (includesTerm(description, token)) score += 6;
    if (includesTerm(seller, token)) score += 3;
    for (const alternative of synonyms[token] || []) {
      const word = normaliseCatalogueText(alternative);
      if (includesTerm(title, word)) score += 13;
      if (includesTerm(category, word)) score += 9;
      if (includesTerm(description, word)) score += 2;
    }
  }
  return score;
}

export function rankCatalogue(products: Product[], query: string) {
  const ranked = products.map(product => ({product, score: scoreProductSearch(product, query)}));
  ranked.sort((a, b) => b.score - a.score || b.product.id - a.product.id);
  return {
    matches: ranked.filter(item => item.score > 0).map(item => item.product),
    more: ranked.filter(item => item.score === 0).map(item => item.product),
  };
}
