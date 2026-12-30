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
  FULFILLMENT_CODE_SECRET: secret(),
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
Object.assign(process.env, {
  CAMPUSMART_WALLET_MODE: "sandbox",
  CLOUDINARY_API_SECRET: secret(),
  CLOUDINARY_API_KEY: secret(),
  CLOUDINARY_CLOUD_NAME: "local",
  RESEND_API_KEY: secret(),
  ORDER_MAIL_TEST_TO: "qa@example.invalid",
  ORDER_MAIL_FROM: "orders@example.invalid",
});
const { prisma: p } = require("../dist/lib/prisma"),
  { ads, publicAds } = require("../dist/routes/sponsored.routes");
const app = express();
app.use(express.json());
app.use("/api/admin/staff", require("../dist/routes/staff.routes").default);
app.use("/api/admin/auth", require("../dist/routes/adminAuth.routes").default);
app.use(
  "/api/admin/operations",
  require("../dist/routes/adminOperations.routes").default,
);
app.use("/api/admin/sponsored", ads);
app.use("/api/sponsored", publicAds);
app.get(
  "/api/products",
  require("../dist/controllers/product.controller").getProducts,
);
app.get(
  "/api/vendor/storefront/:vendorId",
  require("../dist/controllers/vendor.controller").getPublicVendorStorefront,
);
const server = app.listen(0, "127.0.0.1");
async function run() {
  const admin = await p.admin.create({
    data: {
      name: "Owner",
      email: id + "@example.invalid",
      role: "super_admin",
      passwordHash: secret(),
    },
  });
  const api = async (path, body, who = admin.id, status = 200) => {
    const token = jwt.sign(
      { adminId: who, tokenType: "admin" },
      process.env.ADMIN_JWT_SECRET,
      { issuer: "campusmart-admin", audience: "campusmart-admin" },
    );
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    const text = await r.text();
    assert.equal(r.status, status, path + " " + text.slice(0, 190));
    return status >= 400 ? text : JSON.parse(text);
  };
  const email = "staff" + id + "@example.invalid";
  process.env.ADMIN_INVITE_ORIGIN = "https://example.invalid";
  const network = global.fetch,
    inbox = [];
  global.fetch = async (url, opt) => {
    if (url !== "https://api.resend.com/emails") return network(url, opt);
    inbox.push(JSON.parse(opt.body));
    return Response.json({ id });
  };
  const invite = { name: "Staff", email, grants: ["finance"] };
  await api("admin/staff", { ...invite, password: secret() }, admin.id, 400);
  await api("admin/staff", invite);
  const staff = (await api("admin/staff")).admins.find(
    (a) => a.email === email,
  );
  assert(!staff.active && staff.inviteExpiresAt && !staff.inviteDigest);
  const read = () => inbox.at(-1).text.match(/accept#([a-f0-9]{64})/)[1];
  const first = read(),
    password = secret();
  const accept = (token, status) =>
    api("admin/auth/accept-invite", { token, password }, admin.id, status);
  await api("admin/staff", { id: staff.id, action: "cancel" });
  await accept(first, 400);
  const resend = () =>
    api("admin/staff", { id: staff.id, action: "resend", grants: ["finance"] });
  await resend();
  const second = read();
  await resend();
  await accept(second, 400);
  await p.admin.update({
    where: { id: staff.id },
    data: { inviteExpiresAt: new Date(1) },
  });
  await accept(read(), 400);
  await resend();
  const valid = read();
  await api(
    "admin/auth/accept-invite",
    { token: valid, password: "short" },
    admin.id,
    400,
  );
  await accept(valid, 200);
  await accept(valid, 400);
  await api(
    "admin/staff",
    { id: staff.id, action: "resend", grants: ["finance"] },
    admin.id,
    409,
  );
  const activated = await p.admin.findUnique({ where: { id: staff.id } });
  assert(
    activated.active &&
      !activated.inviteDigest &&
      (await bcrypt.compare(password, activated.passwordHash)),
  );
  global.fetch = network;
  console.log(
    "PASS invite delivery (mock), cancellation, resend, expiry, password setup and replay protection",
  );
  assert.equal((await api("admin/auth/me", null, staff.id)).admin.scoped, true);
  for (const path of ["staff", "operations/orders", "sponsored"])
    await api("admin/" + path, null, staff.id, 403);
  await api(
    "admin/staff",
    { id: admin.id, active: false, grants: [] },
    admin.id,
    409,
  );
  const s = crypto.randomUUID(),
    b = crypto.randomUUID();
  await p.user.create({
    data: {
      id: s,
      name: "Hanson " + id,
      role: "vendor",
      email: s + "@example.invalid",
      passwordHash: secret(),
      studentVerificationStatus: "verified",
      fallbackUniversityName: "Uniport",
      fallbackState: "Rivers",
      fallbackCity: "Port Harcourt",
      vendorProfile: {
        create: {
          businessName: "Bari Wears " + id,
          businessDescription: "Apparel",
          pickupLocation: "Campus",
          adImage: "https://example.invalid/old-photo",
        },
      },
    },
  });
  await p.user.create({
    data: {
      id: b,
      name: "Buyer",
      email: b + "@example.invalid",
      passwordHash: secret(),
    },
  });
  await p.product.create({
    data: {
      vendorId: s,
      title: "Bag",
      slug: id,
      price: 20000,
      category: "Fashion",
      description: "Bag",
      images: [],
    },
  });
  const shop = "admin/sponsored/" + s;
  assert(
    (await api("admin/sponsored?q=" + id)).shops.some((a) => a.userId === s),
  );
  await api(shop, { action: "promote" });
  assert.equal((await api("sponsored")).shops[0].userId, s);
  assert.equal(
    (await api("sponsored")).shops[0].shopLogo,
    "/campusmart-logo.webp",
  );
  await p.vendorProfile.update({
    where: { userId: s },
    data: { shopLogo: "https://example.invalid/logo" },
  });
  assert.equal(
    (await api("sponsored")).shops[0].shopLogo,
    "https://example.invalid/logo",
  );
  await api(shop, { action: "remove" });
  assert(!(await api("sponsored")).shops.some((a) => a.userId === s));
  console.log(
    "PASS staff isolation, protected owner, sponsor search, promote, public listing, removal",
  );
  const product = await p.product.findUnique({ where: { slug: id } });
  await p.productReview.create({
    data: { productId: product.id, buyerId: b, rating: 5, comment: "Lovely" },
  });
  const { storefront } = await api("vendor/storefront/" + s);
  assert.equal(storefront.reviewCount, 1);
  assert.equal(storefront.reviews[0].comment, "Lovely");
  await api("admin/sponsored/banners", null, staff.id, 403);
  await api("admin/sponsored/banners/7", { action: "remove" }, admin.id, 400);
  await p.shopBanner.upsert({
    where: { slot: 3 },
    create: {
      slot: 3,
      label: "Test",
      image: "https://example.invalid/a",
      href: "",
    },
    update: {},
  });
  await api(
    "admin/sponsored/banners/3",
    { label: "New", href: "javascript://example.invalid" },
    admin.id,
    400,
  );
  await api("admin/sponsored/banners/3", {
    label: "New",
    href: "https://example.org/ads",
  });
  assert(
    (await api("sponsored/banners")).banners.some(
      (r) => r.slot === 3 && r.label === "New",
    ),
  );
  await api("admin/sponsored/banners/3", { action: "remove" });
  assert(!(await api("sponsored/banners")).banners.some((r) => r.slot === 3));
  console.log(
    "PASS public shop reviews, banner permissions, bounds, link checks, edit and removal",
  );

  const order = await p.order.create({
    data: {
      buyerId: b,
      subtotal: 20000,
      total: 20100,
      fee: 100,
      paymentStatus: "paid",
      sandbox: true,
      checkoutKey: id,
      items: {
        create: {
          vendorId: s,
          productId: product.id,
          productTitle: "Bag",
          unitPrice: 20000,
          lineTotal: 20000,
          quantity: 1,
        },
      },
    },
  });
  const orderId = order.id;
  await p.paystackSandboxIntent.create({
    data: {
      userId: s,
      reference: "CM-PST-SBX-" + id,
      amountNaira: 25000,
      amountKobo: 2500000,
      status: "verified_paid",
    },
  });
  await p.testOrderEntry.create({
    data: {
      userId: s,
      orderId,
      amount: 19800,
      fee: 200,
      kind: "seller_settlement",
      reference: id,
    },
  });
  await p.testOrderHold.create({
    data: { orderId, vendorId: s, amount: 20000, status: "settled" },
  });
  const finance = (path) =>
    api("admin/operations/finance/" + path, null, staff.id);
  const account = (await finance("accounts?search=Hanson%20" + id)).accounts[0];
  assert.deepEqual(
    [account.earned, account.deposits, account.available, account.withdrawals],
    [19800, 25000, 44800, 0],
  );
  assert((await finance("summary")).commissions >= 200);
  assert.equal((await finance("ledger?search=" + s)).entries.length, 1);
  assert((await finance("holds")).holds.length);
  await api("admin/staff", {
    id: staff.id,
    active: true,
    grants: ["sponsored"],
  });
  await api("admin/operations/finance/summary", null, staff.id, 403);
  await api("admin/sponsored", null, staff.id);
  console.log(
    "PASS Hanson deposit, earnings, available balance, holds, commission, revoked access",
  );
  await p.sellerMail.create({ data: { orderId, sellerId: s, sandbox: true } });
  const { drainMail } = require("../dist/services/sellerMail");
  const sent = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opt) => {
    sent.push(JSON.parse(opt.body));
    return Response.json({ id });
  };
  await Promise.all([drainMail(), drainMail()]);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["qa@example.invalid"]);
  assert(sent[0].text.includes("Bag"));
  console.log(
    "PASS concurrent mail delivery claims, mock provider and sandbox recipient",
  );
  global.fetch = realFetch;
  const listing = async () =>
    (await api("products")).products.find((a) => a.id === product.id);
  assert.equal((await listing()).demandScore, 0);
  await p.orderItem.updateMany({
    where: { orderId },
    data: { status: "confirmed" },
  });
  assert.equal((await listing()).demandScore, 1);
  assert.equal((await listing()).shopName, "Bari Wears " + id);
  process.env.CAMPUSMART_WALLET_MODE = "live";
  assert.equal((await listing()).demandScore, 0);
  console.log(
    "PASS paid confirmed trending, shop names, live excludes test demand",
  );
  const sharp = require("sharp");
  const png = await sharp({
    create: { width: 2048, height: 100, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  let raw;
  require("cloudinary").v2.uploader.upload_stream = (opts, cb) => ({
    end(buffer) {
      raw = buffer;
      cb(null, {
        public_id: "img",
        secure_url: "https://example.invalid/test.webp",
      });
    },
  });
  const form = new FormData();
  form.append("image", new Blob([png], { type: "image/png" }), "banner.png");
  form.set("label", "Example");
  form.set("href", "https://example.org/");
  const token = jwt.sign(
    { adminId: admin.id, tokenType: "admin" },
    process.env.ADMIN_JWT_SECRET,
    { issuer: "campusmart-admin", audience: "campusmart-admin" },
  );
  const endpoint = "http://127.0.0.1:" + server.address().port;
  const uploaded = await fetch(endpoint + "/api/admin/sponsored/banners/1", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: form,
  });
  assert.equal(uploaded.status, 200, await uploaded.text());
  const info = await sharp(raw).metadata();
  assert.equal(info.format, "webp");
  assert.equal(info.width, 1800);
  await api("admin/sponsored/banners/1", { action: "remove" });
  const call = async (controller, userId, body, file) => {
    let code = 200,
      result;
    await controller(
      { user: { id: userId, name: "Test" }, body, file },
      {
        status(c) {
          code = c;
          return this;
        },
        json(d) {
          result = d;
          return this;
        },
      },
    );
    return { code, ...result };
  };
  const profile =
    require("../dist/controllers/accountProfile.controller").updateAccountProfile;
  assert.equal((await call(profile, s, { name: "Changed" })).code, 403);
  const photo = await call(profile, b, { name: "Updated" }, { buffer: png });
  assert.equal(photo.user.avatarUrl, "https://example.invalid/test.webp");
  assert.equal(
    (await call(profile, s, { businessDescription: "Fashion" })).code,
    200,
  );
  await p.vendorProfile.update({
    where: { userId: s },
    data: { verified: true },
  });
  assert.equal(
    (await call(profile, s, { businessDescription: "Different" })).code,
    403,
  );
  console.log(
    "PASS multipart banner, WebP conversion, profile photo, verification locks",
  );
  process.env.CAMPUSMART_WALLET_MODE = "restricted";
  process.env.CAMPUSMART_TEST_USER_IDS = [b, s].join(",");
  delete process.env.ORDER_MAIL_TEST_TO;
  await p.paystackSandboxIntent.create({
    data: {
      userId: b,
      reference: "CM-PST-SBX-" + crypto.randomUUID(),
      amountNaira: 22000,
      amountKobo: 2200000,
      status: "verified_paid",
    },
  });
  const create =
    require("../dist/controllers/orderCreation.controller").createOrder;
  const request = {
    checkoutKey: crypto.randomUUID(),
    expectedTotal: 20100,
    items: [{ productId: product.id, quantity: 1 }],
    sandbox: true,
    pickupMode: "waybill",
  };
  assert.equal((await call(create, b, request)).code, 400);
  const placed = await call(create, b, {
    ...request,
    waybillAcknowledged: true,
  });
  assert.equal(placed.code, 201, placed.message);
  assert.equal(placed.order.total, 20100);
  assert.match(placed.order.pickupLocation, /Waybill/);
  console.log(
    "PASS waybill confirmation, order snapshot and unchanged checkout total",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    server.close();
    await p.$disconnect();
  });
