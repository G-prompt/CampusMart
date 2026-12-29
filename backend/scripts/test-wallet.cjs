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
  NODE_ENV: "production", CAMPUSMART_WALLET_MODE:"restricted", CAMPUSMART_TEST_USER_IDS:id,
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
const app = express(),
  request = fetch;
app.post(
  "/hook",
  express.raw({ type: "application/json" }),
  require("../dist/controllers/paystackWebhook.controller")
    .receivePaystackSandboxWebhook,
);
app.use(express.json());
app.use("/api", require("../dist/routes/paystackSandbox.routes").default);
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
      domain: "test",
      reference,
      currency: "NGN",
      amount: paid,
      customer: { email },
    };
  else if (path === "/bank/resolve")
    data = { account_number: account, account_name: name };
  else if (path === "/transferrecipient")
    data = {
      recipient_code,
      domain: "test",
      details: { account_number: account, bank_code: bank },
    };
  else if (path === "/transfer") {
    count++;
    data = { status: "pending" };
  } else if (path.startsWith("/transfer/verify/"))
    data = {
      domain: "test",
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
    const body = { event, data: { reference, domain: "test" } },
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
  const key = process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYSTACK_SECRET_KEY = "sk_live_fake";
  assert(!paystackSandboxConfigured());
  process.env.PAYSTACK_SECRET_KEY = key;
  assert.equal(totalKobo(1000), 101523);
  assert.equal(totalKobo(2500), 263960);
  assert.equal(
    (await api("/api/funding", { amountNaira: 1000, totalKobo: 100000 })).code,
    409,
  );
  const fund = () =>
    api("/api/funding", { amountNaira: 1000, totalKobo: 101523 });
  const f = await fund();
  assert.equal(f.code, 201, JSON.stringify(f));
  const ref = f.data.reference;
  assert.equal((await hook(ref, undefined, true)).code, 401);
  await Promise.all([hook(ref), api("/api/funding/" + ref + "/verify", {})]);
  assert.equal((await hook(ref)).code, 200);
  assert.equal(await balance(), 1000);
  assert.equal(
    await p.paystackWebhookEvent.count({ where: { reference: ref } }),
    1,
  );
  paid = 1;
  const mismatch = (await fund()).data.reference;
  await hook(mismatch);
  assert.equal(
    (
      await p.paystackSandboxIntent.findUnique({
        where: { reference: mismatch },
      })
    ).status,
    "review_required",
  );
  assert.equal(await balance(), 1000);
  console.log(
    "PASS hosted mode, live key rejection, quotes, tamper, replay, webhook/verify race, mismatch",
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
    reference: "cm-test-" + crypto.randomUUID(),
  };
  assert.equal((await api("/api/preview", payload)).data.name, name);
  assert.equal(
    (await api("/api/withdraw", { ...payload, pin: "000000" })).code,
    403,
  );
  const submit = (v) => api("/api/withdraw", v);
  const results = await Promise.all([
    submit(payload),
    submit({ ...payload, reference: "cm-test-" + crypto.randomUUID() }),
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
  assert.equal((await api("/admin/wallets?q=test")).code, 401);
  const inspect = () => api("/admin/wallets/" + id, undefined, token);
  assert.equal(
    (await api("/admin/wallets?q=" + ref, undefined, token)).data.items[0].id,
    id,
  );
  const d = await inspect();
  assert.equal(d.data.balance, 1000);
  assert.equal(d.data.payouts.length, 1);
  assert(!JSON.stringify(d).includes("pinHash"));
  assert.equal(
    await p.adminAuditLog.count({ where: { actorAdminId: admin.id } }),
    1,
  );
  await p.admin.update({
    where: { id: admin.id },
    data: { role: "customer_support" },
  });
  assert.equal((await inspect()).code, 403);
  console.log("PASS admin search, account history, audit and role checks");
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
