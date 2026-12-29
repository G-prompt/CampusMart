// Run after building the backend, only with a disposable local Postgres database.
const assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  jwt = require("jsonwebtoken"),
  bcrypt = require("bcryptjs"),
  express = require("express");
const u = new URL(process.env.DATABASE_URL);
assert(
  u.hostname === "127.0.0.1" &&
    u.port === "55438" &&
    process.env.CM_DISPOSABLE_DB === "yes",
  "Requires disposable local database on 55438",
);
const id = crypto.randomUUID(),
  secret = () => crypto.randomBytes(32).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "production",
  PAYSTACK_HOSTED_TEST: "true",
  PAYSTACK_SANDBOX_ENABLED: "true",
  PAYSTACK_SECRET_KEY: "sk_test_" + secret(),
  PAYSTACK_WEBHOOK_SECRET: "whsec_" + secret(),
  PAYSTACK_TEST_TRANSFERS: "true",
  WALLET_PIN_PEPPER: secret(),
  JWT_SECRET: secret(),
  ADMIN_JWT_SECRET: secret(),
  PAYSTACK_SANDBOX_CALLBACK_URL: "https://campus-mart.com.ng/wallet",
});
const { prisma: p } = require("../dist/lib/prisma");
const {
  snapshot,
  allowedCart,
  debitTest,
  finishTest,
} = require("../dist/services/testOrders");
const uuid = crypto.randomUUID;
const [b, s, t, r] = Array.from({ length: 4 }, () => uuid());
process.env.CAMPUSMART_TEST_USER_IDS = [b, s, t].join(",");
async function buy(parts) {
  return p.$transaction(async (tx) => {
    const subtotal = parts.reduce((a, v) => a + v.amount, 0),
      total = subtotal + 100;
    const order = await tx.order.create({
      data: {
        buyerId: b,
        subtotal,
        fee: 100,
        total,
        sandbox: true,
        paymentStatus: "paid",
        checkoutKey: uuid(),
      },
    });
    if (!(await debitTest(tx, order.id, b, total, 100, parts)))
      throw Error("insufficient");
    return order.id;
  });
}
const finish = (order, vendor, state) =>
  p.$transaction((tx) => finishTest(tx, order, vendor, state));
const balance = async (user) => (await snapshot(user)).availableBalance;
async function run() {
  await p.user.createMany({
    data: [b, s, t, r].map((id) => ({
      id,
      name: "Test",
      email: id + "@example.invalid",
      passwordHash: secret(),
    })),
  });
  await p.paystackSandboxIntent.create({
    data: {
      userId: b,
      reference: "CM-PST-SBX-" + uuid(),
      amountNaira: 22000,
      amountKobo: 2200000,
      status: "verified_paid",
    },
  });
  assert(
    !allowedCart(b, [s, r]) && !allowedCart(r, [s]) && !allowedCart(b, [b]),
  );
  assert.equal(await balance(b), 22000);
  const one = await buy([{ vendorId: s, amount: 5000 }]);
  assert.equal(await balance(b), 16900);
  assert.equal((await snapshot(s)).pendingSellerEarnings, 5000);
  await finish(one, s, "settled");
  await finish(one, s, "settled");
  assert.equal(await balance(s), 4950);
  assert.equal((await snapshot(s)).pendingSellerEarnings, 0);
  const two = await buy([
    { vendorId: s, amount: 500 },
    { vendorId: t, amount: 600 },
  ]);
  await finish(two, s, "refunded");
  assert.equal(await balance(b), 16200);
  await finish(two, t, "refunded");
  await finish(two, t, "refunded");
  assert.equal(await balance(b), 16900);
  const results = await Promise.allSettled(
    [1, 2].map(() => buy([{ vendorId: t, amount: 10000 }])),
  );
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    results.find((x) => x.status === "rejected").reason.message,
    "insufficient",
  );
  assert.equal(await balance(b), 6800);
  assert.equal(
    await p.walletEntry.count({ where: { userId: { in: [b, s, t] } } }),
    0,
  );
  process.env.CAMPUSMART_TEST_USER_IDS = "";
  assert.equal(await balance(b), 0);
  assert.equal(await balance(s), 0);
  console.log(
    "PASS test checkout, eligibility, holds, fees, replay, refunds, competing checkouts, isolation",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => p.$disconnect());
