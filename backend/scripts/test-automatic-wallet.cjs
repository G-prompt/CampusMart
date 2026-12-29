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
const { prisma: p } = require("../dist/lib/prisma"),
  { getSessionVersion } = require("../dist/lib/sessionVersion"),
  { totalKobo } = require("../dist/services/sandboxMoney"),
  {
    paystackSandboxConfigured,
  } = require("../dist/integrations/paystackSandbox");
Object.assign(process.env, {
  CAMPUSMART_WALLET_MODE: "live",
  PAYSTACK_SECRET_KEY: "sk_live_" + secret(),
  PAYSTACK_SANDBOX_ENABLED: "false",
  PAYSTACK_TEST_TRANSFERS: "false",
  PAYSTACK_HOSTED_TEST: "false",
  CAMPUSMART_LIVE_FUNDING: "true",
  CAMPUSMART_LIVE_PAYOUTS: "true",
  CAMPUSMART_PAYOUT_FEE_NGN: "10",
});
const app = express(),
  request = fetch;
app.post(
  "/hook",
  express.raw({ type: "application/json" }),
  require("../dist/routes/liveMoney.routes").webhook,
);
app.use(express.json());
app.use("/api", require("../dist/routes/liveMoney.routes").default);
app.use("/wallet", require("../dist/routes/walletCheckout.routes").default);
app.use("/admin", require("../dist/routes/adminPaystack.routes").default);
const email = id + "@example.invalid",
  name = "Wallet Test " + id,
  account = "0000000000",
  bank = "001",
  pin = "613825",
  recipient_code = "RCP_test";
let count = 0,
  transferStatus = "success",
  paid = totalKobo(1000);
global.fetch = async (url, options) => {
  const path = new URL(url).pathname;
  const b = JSON.parse(options.body || "{}"),
    reference = path.split("/").pop();
  let data;
  if (path === "/transaction/initialize")
    data = {
      reference: b.reference,
      authorization_url: "https://checkout.paystack.com/test",
      access_code: "abcdefg12345",
    };
  else if (path.startsWith("/transaction/verify/"))
    data = {
      status: "success",
      domain: "live",
      reference,
      currency: "NGN",
      amount: paid,
      id: Math.floor(Math.random() * 1000000000),
      customer: { email },
    };
  else if (path === "/bank/resolve")
    data = { account_number: account, account_name: name };
  else if (path === "/transferrecipient")
    data = {
      recipient_code,
      domain: "live",
      details: { account_number: account, bank_code: bank },
    };
  else if (path === "/transfer") {
    count++;
    data = { status: "pending" };
  } else if (path.startsWith("/transfer/verify/"))
    data = {
      domain: "live",
      reference,
      currency: "NGN",
      amount: 90000,
      status: transferStatus,
      recipient: { recipient_code },
    };
  else throw Error(path);
  return Response.json({ status: true, data });
};
const server = app.listen(0, "127.0.0.1");
async function main() {
  const hash = await bcrypt.hash(id, 4);
  await p.user.create({ data: { id, email, name, passwordHash: hash } });
  const user = jwt.sign(
    {
      userId: id,
      sessionVersion: getSessionVersion(hash, process.env.JWT_SECRET),
    },
    process.env.JWT_SECRET,
  );
  const admin = await p.admin.create({
    data: { name, email, passwordHash: hash, role: "super_admin" },
  });
  const token = jwt.sign(
    { adminId: admin.id, tokenType: "admin" },
    process.env.ADMIN_JWT_SECRET,
    { issuer: "campusmart-admin", audience: "campusmart-admin" },
  );
  async function api(path, body, auth = user, h = {}) {
    const r = await request(
      "http://127.0.0.1:" + server.address().port + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + auth,
          ...h,
        },
        body: JSON.stringify(body),
      },
    );
    const raw = await r.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
    return { code: r.status, data };
  }
  function hook(reference, event = "charge.success", bad = false) {
    const body = { event, data: { reference, domain: "live" } },
      t = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac("sha512", process.env.PAYSTACK_WEBHOOK_SECRET)
      .update(t + "." + JSON.stringify(body))
      .digest("hex");
    return api("/hook", body, "", {
      "Paystack-Signature": "t=" + t + ",v1=whk_test:" + (bad ? "bad" : sig),
    });
  }
  const balance = async () => (await api("/api/activity")).data.balance;

  await require("../dist/services/mode").checkMode();
  assert.equal(
    (await api("/api/fund", { amount: 1000, confirmedKobo: 100000 })).code,
    409,
  );
  const start = () => api("/api/fund", { amount: 1000, confirmedKobo: 101523 });
  const { reference: ref } = (await start()).data;
  assert(ref);
  assert.equal((await hook(ref, undefined, true)).code, 401);
  assert.equal(await balance(), 0);
  await Promise.all([hook(ref), api("/api/verify", { reference: ref })]);
  await hook(ref);
  assert.equal(await balance(), 1000);
  assert.equal((await api("/wallet/summary")).data.availableBalance, 1000);
  const second = (await start()).data.reference;
  paid = 1;
  await hook(second);
  assert.equal(await balance(), 1000);
  console.log(
    "PASS automatic live credit with mocked Paystack, duplicate, invalid signature, tampered amount",
  );
  assert.equal(
    (
      await api("/wallet/security/pin", {
        currentPassword: id,
        pin,
        confirmPin: pin,
      })
    ).code,
    201,
  );
  const payload = {
    account,
    bank,
    amount: 900,
    pin,
    name,
    fee: 10,
    reference: "cm-out-" + crypto.randomUUID(),
  };
  assert.equal((await api("/api/preview", payload)).data.name, name);
  assert.equal(
    (await api("/api/withdraw", { ...payload, pin: "000000" })).code,
    403,
  );
  const submit = (v) => api("/api/withdraw", v);
  const results = await Promise.all([
    submit(payload),
    submit({ ...payload, reference: "cm-out-" + crypto.randomUUID() }),
  ]);
  assert.deepEqual(
    results.map((r) => r.code).sort(),
    [202, 409],
    JSON.stringify(results),
  );
  const transfer = results.find((r) => r.code === 202).data.reference;
  await submit({ ...payload, reference: transfer });
  assert.equal(count, 1);
  assert.equal(await balance(), 90);
  transferStatus = "reversed";
  assert.equal((await hook(transfer, "transfer.reversed")).code, 200);
  await hook(transfer, "transfer.reversed");
  assert.equal(await balance(), 1000);
  assert.equal(await p.walletEntry.count({ where: { userId: id } }), 0);
  console.log("PASS PIN, concurrent withdrawals, retry, reversal, isolation");

  const seller = crypto.randomUUID();
  await p.user.create({
    data: {
      id: seller,
      name: "Test seller",
      email: seller + "@example.invalid",
      passwordHash: hash,
      liveWallet: { create: {} },
    },
  });
  const funds = require("../dist/services/liveFunds");
  const snapshot = require("../dist/services/testOrders").snapshot;
  async function order() {
    return p.$transaction(async (tx) => {
      const row = await tx.order.create({
        data: {
          buyerId: id,
          subtotal: 500,
          total: 600,
          fee: 100,
          live: true,
          paymentStatus: "paid",
          checkoutKey: crypto.randomUUID(),
        },
      });
      await tx.liveWallet.update({
        where: { userId: id },
        data: { balance: { decrement: 600 } },
      });
      await tx.liveEntry.create({
        data: {
          userId: id,
          kind: "checkout_debit",
          reference: "checkout:" + row.id,
          amount: -600,
          orderId: row.id,
        },
      });
      await tx.liveHold.create({
        data: { orderId: row.id, vendorId: seller, amount: 500 },
      });
      return row.id;
    });
  }
  let orderId = await order();
  assert.equal((await snapshot(seller)).pendingSellerEarnings, 500);
  assert.equal((await snapshot(seller)).availableBalance, 0);
  await p.$transaction(async (tx) => {
    await funds.refundCancelledSeller(tx, orderId, id, seller);
    await funds.refundOrderFeeIfFullyCancelled(tx, orderId, id, 100, true);
  });
  assert.equal(await balance(), 1000);
  orderId = await order();
  for (let i = 0; i < 2; i++)
    await p.$transaction((tx) =>
      funds.settleVerifiedSeller(tx, orderId, seller),
    );
  assert.equal((await snapshot(seller)).availableBalance, 495);
  assert.equal((await snapshot(seller)).pendingSellerEarnings, 0);
  assert.equal(await balance(), 400);
  console.log(
    "PASS live ledger holds, full cancellation including fee, seller commission and replay",
  );
  process.env.CAMPUSMART_WALLET_MODE = "sandbox";
  process.env.CAMPUSMART_ISOLATED_TEST = "true";
  process.env.PAYSTACK_SECRET_KEY = "sk_test_" + secret();
  process.env.PAYSTACK_SANDBOX_ENABLED = "true";
  process.env.PAYSTACK_HOSTED_TEST = "true";
  assert(await require("../dist/services/testOrders").tester(id));
  assert(
    await require("../dist/services/testOrders").tester(crypto.randomUUID()),
  );
  await assert.rejects(require("../dist/services/mode").checkMode);
  assert.equal((await api("/wallet/summary")).data.availableBalance, 0);
  console.log(
    "PASS global tester selection, database mode conflict and live isolation",
  );
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    server.close();
    await p.$disconnect();
  });
