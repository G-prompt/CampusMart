// Only for a brand-new database. Never reset or edit historical migrations.
require("dotenv/config");
const fs = require("node:fs"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process"),
  { Client } = require("pg");
async function start() {
  if (!process.env.DIRECT_URL || !process.argv.includes("--empty-only"))
    throw Error(
      "Run from backend with --empty-only after checking DIRECT_URL.",
    );
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  await db.connect();
  try {
    const { rows } = await db.query(
      "SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') UNION ALL SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype='e' LIMIT 1",
    );
    if (rows.length)
      throw Error("Database has existing objects. No changes made.");
  } finally {
    await db.end();
  }
  const tmp = fs.mkdtempSync(path.resolve(".cm-migrations-"));
  try {
    fs.copyFileSync("prisma.config.ts", path.join(tmp, "prisma.config.ts"));
    fs.cpSync("prisma", path.join(tmp, "prisma"), {
      recursive: true,
      filter: (s) => path.basename(s) !== "20261017_marketplace_report_reasons",
    });
    const run = (...args) =>
      execFileSync(
        process.execPath,
        [
          path.resolve("node_modules/prisma/build/index.js"),
          "migrate",
          ...args,
        ],
        { stdio: "inherit" },
      );
    run("deploy", "--config", path.join(tmp, "prisma.config.ts"));
    run("deploy");
    run("status");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
start().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
