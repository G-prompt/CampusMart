/**
 * Run only against an explicitly selected, disposable DEVELOPMENT database.
 * Creates two short-lived admin identities; no wallet, order or user data is mutated.
 */
import "dotenv/config";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { AdminRole } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

const secret = process.env.ADMIN_JWT_SECRET;
if (!secret) throw new Error("ADMIN_JWT_SECRET is missing.");
if (process.env.NODE_ENV === "production" || process.env.ALLOW_CAMPUSMART_DB_TESTS !== "yes") {
  throw new Error("Refusing to run: set ALLOW_CAMPUSMART_DB_TESTS=yes only after verifying this is a development/test database.");
}
const idSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const admins: string[] = [];
let passed = 0;
let failed = 0;
function check(ok: unknown, label: string) {
  if (ok) passed++; else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${passed + failed}: ${label}`);
}
function token(adminId: string, role: AdminRole) {
  return jwt.sign({ adminId, role, tokenType: "admin" }, secret!, {
    algorithm: "HS256", issuer: "campusmart-admin", audience: "campusmart-admin", expiresIn: "10m",
  });
}
async function main() {
  const superAdmin = await prisma.admin.create({ data: {
    name: "Operations Test Super Admin", email: `ops-super-${idSuffix}@example.com`,
    passwordHash: "test-only", role: AdminRole.super_admin,
  } });
  admins.push(superAdmin.id);
  const reviewer = await prisma.admin.create({ data: {
    name: "Operations Test Reviewer", email: `ops-review-${idSuffix}@example.com`,
    passwordHash: "test-only", role: AdminRole.verification_officer,
  } });
  admins.push(reviewer.id);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No server port.");
    const url = `http://127.0.0.1:${address.port}`;
    const good = token(superAdmin.id, superAdmin.role);
    const forbidden = token(reviewer.id, reviewer.role);
    const get = async (path: string, access?: string) => {
      const response = await fetch(url + `/api/admin/operations${path}`, {
        headers: access ? { Authorization: `Bearer ${access}` } : {},
      });
      return { status: response.status, body: await response.json() as Record<string, any> };
    };
    for (const endpoint of ["/summary", "/orders", "/finance/summary", "/finance/ledger", "/finance/holds", "/notifications"]) {
      check((await get(endpoint)).status === 401, `${endpoint}: anonymous blocked`);
      check((await get(endpoint, forbidden)).status === 403, `${endpoint}: non-Super-Admin blocked`);
      const data = await get(endpoint, good);
      check(data.status === 200 && data.body.success, `${endpoint}: Super Admin read succeeds`);
    }
    for (const endpoint of [
      "/orders?page=0", "/orders?status=invalid", "/orders?payment=received",
      "/orders?search=" + "x".repeat(90),
      "/finance/ledger?page=-1", "/finance/ledger?kind=unknown",
      "/finance/holds?status=pending", "/orders/not-a-uuid",
    ]) {
      check((await get(endpoint, good)).status === 400, `${endpoint.slice(0, 58)}: invalid input rejected`);
    }
    const orders = await get("/orders", good);
    const entries = await get("/finance/ledger", good);
    const holds = await get("/finance/holds", good);
    check(orders.body.pagination?.pageSize === 20 && Array.isArray(orders.body.orders), "Orders use bounded pagination");
    check(entries.body.pagination?.pageSize === 20 && Array.isArray(entries.body.entries), "Ledger uses bounded pagination");
    check(holds.body.pagination?.pageSize === 20 && Array.isArray(holds.body.holds), "Holds use bounded pagination");
    check(!/passwordHash|codeHash|codeCiphertext|matricNumber|secondaryPhone|pickupLocation|credential/i.test(JSON.stringify(orders.body)), "Order reporting excludes confidential fields");
    check(!/passwordHash|codeHash|codeCiphertext|matricNumber|secondaryPhone|pickupLocation|credential/i.test(JSON.stringify(entries.body)), "Ledger reporting excludes confidential fields");
    if (orders.body.orders?.length) {
      const sample = await get(`/orders/${orders.body.orders[0].id}`, good);
      check(sample.status === 200 && sample.body.order?.id === orders.body.orders[0].id, "Order detail retrieves correct order");
      check(!/passwordHash|codeHash|codeCiphertext|matricNumber|secondaryPhone|pickupLocation|credential/i.test(JSON.stringify(sample.body)), "Order detail omits handoff codes and private contact data");
    } else {
      console.log("SKIP: No orders in development DB to test order detail retrieval.");
    }
    console.log(`\nAdmin operations tests: ${passed} passed / ${failed} failed`);
    if (failed) process.exitCode = 1;
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => {
    try {
      if (admins.length) await prisma.admin.deleteMany({ where: { id: { in: admins } } });
    } catch (error) { console.error("Test cleanup failed:", error); process.exitCode = 1; }
    await prisma.$disconnect();
  });
