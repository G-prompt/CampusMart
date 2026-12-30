// Offline service tests. Replace the database module before loading the service.
const assert = require("node:assert/strict");
const db = require.resolve("../dist/lib/prisma");
let rows = [];
require.cache[db] = {
  loaded: true,
  exports: {
    prisma: {
      message: {
        async findMany({ where, take }) {
          assert.equal(where.conversationId, "thread");
          assert.equal(where.senderId, "seller");
          assert.equal(where.deletedAt, null);
          assert.ok(where.createdAt.gte instanceof Date);
          return rows
            .filter(
              (r) =>
                r.senderId === where.senderId &&
                r.conversationId === where.conversationId &&
                r.createdAt >= where.createdAt.gte,
            )
            .reverse()
            .slice(0, take);
        },
      },
    },
  },
};
const {
  prepareOutgoingMessageWithConversationContext: screen,
} = require("../dist/services/messaging.service");
let count = 0,
  failed = 0;
const row = (
  body,
  senderId = "seller",
  conversationId = "thread",
  createdAt = new Date(),
) => ({ body, senderId, conversationId, createdAt });
async function check(
  body,
  expected,
  history = [],
  recent = false,
  first = false,
) {
  rows = history.map((t) => (typeof t === "string" ? row(t) : t));
  const result = await screen(body, {
    userId: "seller",
    conversationId: first ? null : "thread",
    recentPhoneSharingAttempt: recent,
  });
  const m = result.moderation;
  count++;
  if (
    m.action !== expected ||
    (expected === "allow"
      ? result.body !== body
      : !m.shouldRecordModerationEvent)
  ) {
    console.error({
      body,
      expected,
      got: m.action,
      categories: m.categories,
      recent,
    });
    failed++;
  }
}
(async () => {
  const a = "I was thinking of getting #812blue for a friend";
  const b = "Then my brother requested #665yellow too";
  const c = "I need it in checkered color #0228brown";
  await check(a, "allow", [], false, true);
  await check(b, "allow", [a]);
  await check(c, "blocked", [a, b, row("oh, you still dey try", "buyer")]);
  await check(c, "allow", [a, row(b, "buyer")]);
  await check(c, "allow", [row(a, "seller", "other"), b]);
  await check(c, "allow", [row(a, "seller", "thread", new Date(0)), b]);
  await check("0228brown", "blocked", [
    "a".repeat(100) + " #812blue",
    "ok",
    "665yellow",
  ]);
  await check("zero two two eight", "blocked", [
    "eight one two",
    "six six five",
  ]);
  await check("8", "blocked", [..."812665022"]);
  await check("💼 #０２２８brown", "blocked", ["８１２red", "٦٦٥yellow"]);
  await check("7890", "blocked", ["OPay", "123", "456"]);
  await check("com/shop", "blocked", ["mystore."]);
  await check("bari_store", "blocked", ["ig"]);
  await check("#7890brown", "blocked", ["#123blue", "#456red"]);
  await check("15000", "allow", ["15000", "15000", "15000"]);
  for (const value of [
    "f b: myshop",
    "f a c e b o o k bari",
    "find me on x",
    "hello. com",
    "myshop . c o m",
    "https://example.com",
    "mysite.ng/shop",
    "example dot com",
    "www . site . online",
    "wa.me/abc",
    "bit[.]ly/xyz",
    "example.xyz",
    "https://localhost",
    "192.168.0.1",
    "x.com/bari",
    "foo。com.ng",
    "t . m e/me",
    "h t t p s : //foo",
    "@bari",
    "IG bari_store",
    "Facebook: bari",
    "my x is bari",
    "X: bari",
    "bari on twitter",
    "i g : bari",
    "＠myshop",
    "instagram @example",
    "Opay 1234567890",
    "bank 123 456 7890",
    "1234567890",
    "8126650228",
    "08012345678",
    "234 812 665 0228",
    "8​12665​0228",
    "#812blue #665yellow #0228brown",
  ])
    await check(value, "blocked", [], false, true);
  for (const value of [
    "1500",
    "15000",
    "15000 or 1500",
    "₦15,000",
    "₦1,500",
    "15,000",
    "Will you take 1500?",
    "1500 for 2",
    "2 for 15000",
    "Can you do 15000 or 1500?",
    "@ 1500",
    "1500 each",
    "80000 or 85000",
    "Order 391",
    "Room 204",
    "size X",
    "2 x 3",
    "4:30",
    "Does this phone support WhatsApp?",
    "The Instagram app keeps crashing on this tablet.",
    "This laptop has WhatsApp installed.",
    "I want the polka dot dress",
  ]) {
    await check(value, "allow");
    await check(value, "allow", [], true);
  }
  await check("85000", "allow", ["80000"]);
  await check("1500", "allow", ["15000", "1500", "15000"]);
  await check("5537", "blocked", [], true);
  console.log(count - failed + " of " + count + " chat tests passed");
  if (failed) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
