import "dotenv/config";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { AdminRole, UserRole, VendorAccessStatus } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

const secret = process.env.ADMIN_JWT_SECRET;
if (!secret) throw new Error("ADMIN_JWT_SECRET is not configured.");

const tag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const ids: string[] = [];
const adminIds: string[] = [];
let passed = 0;
let failed = 0;

function check(condition: unknown, label: string) {
  if (condition) passed++; else failed++;
  console.log(`${condition ? "PASS" : "FAIL"} ${passed + failed}: ${label}`);
}

function token(id: string, role: AdminRole) {
  return jwt.sign({ adminId: id, role, tokenType: "admin" }, secret!, {
    algorithm: "HS256", issuer: "campusmart-admin", audience: "campusmart-admin", expiresIn: "10m",
  });
}

async function main() {
  const superAdmin = await prisma.admin.create({ data: {
    name: "Account Directory Test Admin", email: `account-super-${tag}@example.com`,
    passwordHash: "test-only", role: AdminRole.super_admin,
  } });
  adminIds.push(superAdmin.id);
  const reviewer = await prisma.admin.create({ data: {
    name: "Account Directory Test Reviewer", email: `account-reviewer-${tag}@example.com`,
    passwordHash: "test-only", role: AdminRole.verification_officer,
  } });
  adminIds.push(reviewer.id);

  const buyer = await prisma.user.create({ data: {
    name: `AdminDirectoryBuyer-${tag}`, email: `account-buyer-${tag}@example.com`,
    passwordHash: "test-only", role: UserRole.client, accountFlaggedAt: new Date(),
  } });
  ids.push(buyer.id);
  const seller = await prisma.user.create({ data: {
    name: `AdminDirectorySeller-${tag}`, email: `account-seller-${tag}@example.com`,
    passwordHash: "test-only", role: UserRole.vendor,
    vendorProfile: { create: {
      businessName: `DirectoryShop-${tag}`, businessDescription: "Admin testing shop",
      pickupLocation: "Test campus", accessStatus: VendorAccessStatus.pending_review,
    } },
  } });
  ids.push(seller.id);

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });

  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No server port.");
    const base = `http://127.0.0.1:${address.port}`;
    const adminToken = token(superAdmin.id, superAdmin.role);
    const reviewerToken = token(reviewer.id, reviewer.role);

    async function get(path: string, authorization?: string) {
      const response = await fetch(base + path, {
        headers: authorization ? { Authorization: `Bearer ${authorization}` } : {},
      });
      return { status: response.status, body: await response.json() as any };
    }

    const path = "/api/admin/accounts/users";
    check((await get(path)).status === 401, "Unauthenticated directory request is blocked");
    check((await get(path, reviewerToken)).status === 403, "Non-Super-Admin directory access is blocked");
    check((await get("/api/admin/accounts/vendors", reviewerToken)).status === 403, "Non-Super-Admin sellers access is blocked");
    check((await get(`${path}?page=-1`, adminToken)).status === 400, "Invalid pagination is rejected");
    check((await get(`${path}?verification=made_up`, adminToken)).status === 400, "Invalid verification status is rejected");
    check((await get(`${path}?access=active`, adminToken)).status === 400, "Incorrect directory filter is rejected");

    const buyerResult = await get(`${path}?search=AdminDirectoryBuyer-${tag}`, adminToken);
    check(buyerResult.status === 200 && buyerResult.body.success, "Super Admin can query account directory");
    check(buyerResult.body?.accounts?.length === 1 && buyerResult.body.accounts[0].id === buyer.id, "Buyer search returns correct account");
    check(buyerResult.body?.accounts?.[0]?.accountFlaggedAt, "Account flag is visible");
    check(buyerResult.body?.pagination?.pageSize === 20 && buyerResult.body?.pagination?.total === 1, "Directory uses bounded, real pagination");
    check(!/passwordHash|matricNumber|phone|wallet|secret|storageKey/.test(JSON.stringify(buyerResult.body)), "Private account fields are excluded");

    const sellerResult = await get(`/api/admin/accounts/vendors?search=DirectoryShop-${tag}&access=pending_review`, adminToken);
    check(sellerResult.status === 200 && sellerResult.body?.accounts?.length === 1 && sellerResult.body.accounts[0].id === seller.id, "Searches sellers by shop and access status");
    check(sellerResult.body.accounts[0]?.vendorProfile?.accessStatus === "pending_review", "Seller access status comes from database");
    check(sellerResult.body?.overview?.totalSellers >= 1 && sellerResult.body?.overview?.totalAccounts >= 2, "Overview counts are database-backed");

    const roleResult = await get(`${path}?search=AdminDirectorySeller-${tag}&role=client`, adminToken);
    check(roleResult.status === 200 && roleResult.body?.accounts?.length === 0, "Role filter excludes sellers from buyer view");

    console.log(`\nAdmin account directory tests: ${passed} passed / ${failed} failed`);
    if (failed) process.exitCode = 1;
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

main().catch(error => { console.error("Admin accounts test error:", error); process.exitCode = 1; })
  .finally(async () => {
    try {
      if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
      if (adminIds.length) await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
    } catch (error) {
      console.error("Test cleanup failed:", error);
      process.exitCode = 1;
    }
    await prisma.$disconnect();
  });
