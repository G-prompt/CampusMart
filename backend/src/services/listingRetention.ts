import type { PrismaClient } from "../generated/prisma/client";
const retention = 30 * 24 * 60 * 60 * 1000;

export function archiveCutoff(now = Date.now()) {
  return new Date(now - retention);
}

// Enforce the deadline independently of server uptime or cleanup timing.
// Legacy rows with no archive date and moderation holds never auto-expire.
export function visibleToSeller(now = Date.now()) {
  return {
    OR: [
      { isArchived: false },
      { moderationHiddenAt: { not: null } },
      { archivedAt: null },
      { archivedAt: { gt: archiveCutoff(now) } },
    ],
  };
}

export function canRestore(now = Date.now()) {
  return {
    isArchived: true,
    moderationHiddenAt: null,
    OR: [{ archivedAt: null }, { archivedAt: { gt: archiveCutoff(now) } }],
  };
}

// Keep relational history intact, including reports which have no product FK.
// Select and lock in the same statement so an overlapping restore wins safely.
export async function purgeArchives(
  db: Pick<PrismaClient, "$executeRaw">,
  now = Date.now(),
) {
  const cutoff = archiveCutoff(now);
  return db.$executeRaw`
    DELETE FROM "Product" AS doomed
    USING (
      SELECT p.id FROM "Product" p
      WHERE p."isArchived" AND p."moderationHiddenAt" IS NULL
        AND p."archivedAt" <= ${cutoff}
        AND NOT EXISTS (SELECT 1 FROM "OrderItem" WHERE "productId" = p.id)
        AND NOT EXISTS (SELECT 1 FROM "Conversation" WHERE "productId" = p.id)
        AND NOT EXISTS (SELECT 1 FROM "ProductReview" WHERE "productId" = p.id)
        AND NOT EXISTS (SELECT 1 FROM "MarketplaceCase" WHERE "targetType" = 'product' AND "targetId" = p.id::text)
      ORDER BY p."archivedAt", p.id LIMIT 200 FOR UPDATE OF p SKIP LOCKED
    ) expired
    WHERE doomed.id = expired.id
  `;
}

export function startArchiveCleanup(db: PrismaClient) {
  let busy = false;
  async function sweep() {
    if (busy) return;
    busy = true;
    try {
      await purgeArchives(db);
    } catch (error) {
      console.error("Listing archive cleanup failed", error);
    } finally {
      busy = false;
    }
  }
  void sweep();
  setInterval(sweep, 3600000).unref();
}
