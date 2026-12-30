// Runs compiled handlers with mocked persistence and mail, never a real service.
const assert = require("node:assert/strict");
const express = require("express");
const bcrypt = require("bcryptjs");
const { randomUUID } = require("node:crypto");
Object.assign(process.env, {
  JWT_SECRET: randomUUID(),
  ADMIN_INVITE_ORIGIN: "https://example.test",
  PASSWORD_RESET_ORIGIN: "https://example.test",
  RESEND_API_KEY: "fake",
  PASSWORD_RESET_FROM: "from@example.test",
});
const path = require.resolve("../dist/lib/prisma");
let account, created, mail;
const prisma = {
  university: {
    findFirst: async ({ where }) => {
      assert(where.NOT);
      return { id: "rsu", shortName: "RSU", name: "Rivers State University" };
    },
  },
  user: {
    findUnique: async ({ where }) =>
      account && (where.id === account.id || where.email === account.email)
        ? { ...account }
        : null,
    create: async ({ data }) => (created = { ...data, id: "u1" }),
    updateMany: async ({ where, data }) => {
      if (where.passwordHash !== account.passwordHash) return { count: 0 };
      Object.assign(account, data);
      return { count: 1 };
    },
  },
};
require.cache[path] = { exports: { prisma }, loaded: true };
const http = global.fetch;
global.fetch = async (url, opts) => {
  assert.equal(url, "https://api.resend.com/emails");
  mail = JSON.parse(opts.body);
  return { ok: true };
};
const app = express();
app.use(express.json(), require("../dist/routes/auth.routes").default);
const server = app.listen(0, "127.0.0.1", async () => {
  const post = (route, body) =>
    http("http://127.0.0.1:" + server.address().port + "/" + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  try {
    const base = {
      name: "Tester",
      email: "tester@example.test",
      phone: "08012345678",
      password: randomUUID(),
      role: "client",
    };
    for (const universityId of ["rsu", "not_student", null]) {
      assert.equal(
        (
          await post("register", {
            ...base,
            universityId,
            matricNumber: "ignored",
          })
        ).status,
        201,
      );
      assert.equal(created.matricNumber, null);
      assert.equal(
        created.campus,
        universityId === "rsu" ? "Rivers State University" : null,
      );
    }
    for (const universityId of ["rsu", "not_student"]) {
      const result = await post("register", {
        ...base,
        role: "vendor",
        universityId,
      });
      assert.equal(result.status, 400);
      assert.match((await result.json()).message, /matric|university/i);
    }
    account = created;
    const unknown = await post("forgot-password", {
      email: "nobody@example.test",
    });
    assert(!mail);
    const known = await post("forgot-password", { email: account.email });
    assert.deepEqual(await known.json(), await unknown.json());
    const token = mail.text.match(
      /https:\/\/example.test\/auth\/reset-password#(\S+)/,
    )[1];
    const password = randomUUID();
    const reset = (t) => post("reset-password", { token: t, password });
    assert.equal((await reset(token + "x")).status, 400);
    const now = Date.now;
    Date.now = () => now() + 16 * 60000;
    assert.equal((await reset(token)).status, 400);
    Date.now = now;
    assert.deepEqual(
      (await Promise.all([reset(token), reset(token)]))
        .map((r) => r.status)
        .sort(),
      [200, 400],
    );
    assert(await bcrypt.compare(password, account.passwordHash));
    assert.equal((await reset(token)).status, 400);
    console.log(
      "PASS buyer signup, seller requirements, generic recovery, invalid/expired links, concurrent use and replay",
    );
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
