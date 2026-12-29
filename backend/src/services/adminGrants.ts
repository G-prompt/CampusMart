import type { Request } from "express";
export const modules = [
  "users",
  "vendors",
  "orders",
  "finance",
  "paystack-tests",
  "operations",
  "sponsored",
  "verification",
  "universities",
  "analytics",
  "marketplace",
  "seller-recognition",
  "audit",
];
// Custom staff get only explicit modules. Keep account administration and sensitive overrides super-only.
export function moduleFor(req: Request) {
  const base = req.baseUrl.toLowerCase().replace(/\/$/, "").split("/").pop();
  const path = req.path.toLowerCase();
  if (base === "auth" && path === "/me") return "me";
  if (base === "accounts")
    return /^\/(users|vendors)\/?$/.test(path) ? path.split("/")[1] : null;
  if (base === "operations") {
    const part = path.split("/")[1];
    return ["orders", "finance"].includes(part)
      ? part
      : ["summary", "notifications"].includes(part)
        ? "operations"
        : null;
  }
  if (base === "seller-recognition" && req.method !== "GET") return null;
  if (base === "marketplace" && req.method !== "GET") return null;
  if (base === "universities" && req.method !== "GET") return null;
  return base && modules.includes(base) ? base : null;
}
