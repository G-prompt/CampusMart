const assert = require("node:assert/strict");
const { archiveCutoff, visibleToSeller, canRestore, purgeArchives } = require("../dist/services/listingRetention");
const now = Date.UTC(2026, 11, 31);
const deadline = new Date(Date.UTC(2026, 11, 1));
assert.deepEqual(archiveCutoff(now), deadline);
assert.deepEqual(canRestore(now), {
  isArchived: true, moderationHiddenAt: null,
  OR: [{ archivedAt: null }, { archivedAt: { gt: deadline } }]
});
assert.deepEqual(visibleToSeller(now).OR, [
  { isArchived:false }, { moderationHiddenAt:{ not:null } },
  { archivedAt:null }, { archivedAt:{gt:deadline} }
]);
const fake = { $executeRaw(parts, cutoff) {
  assert.deepEqual(cutoff,deadline);
  const sql = parts.join("?");
  for(const table of ["Conversation","OrderItem","ProductReview","MarketplaceCase"]) {
    assert.ok(sql.includes('NOT EXISTS (SELECT 1 FROM "' + table + '"'));
  }
  assert.ok(sql.includes('p."isArchived" AND p."moderationHiddenAt" IS NULL'));
  assert.ok(sql.includes('p."archivedAt" <= ?'));
  return 0;
}};
purgeArchives(fake,now).then(()=>console.log("Offline archive checks passed.")).catch(e=>{console.error(e);process.exitCode=1});
