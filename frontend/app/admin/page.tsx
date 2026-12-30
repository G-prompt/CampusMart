"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell, {
  type AdminProfile,
  type pages,
} from "@/components/admin/AdminShell";
import type { Analytics } from "@/components/admin/AdminAnalytics";
import { tiles, type Summary } from "@/components/admin/summary";
import Icon from "@/components/admin/AdminIcon";

type EventRow = {
  id: string;
  action: string;
  createdAt: string;
  actor?: { name: string };
};
const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const pretty = (s: string) =>
  s
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const stamp = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
const number = (n: number) => n.toLocaleString("en-NG");
const actions: Record<string, string> = {
  accept_invite: "Accepted an invitation",
  invite_staff: "Invited a staff member",
  resend_invite: "Resent an invitation",
  cancel_invite: "Cancelled an invitation",
};

function usePanel<T>(path: string | null, version: number) {
  const key = path + "-" + version;
  const [state, set] = useState<{ key: string; data?: T; failed?: boolean }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    async function request() {
      try {
        const response = await fetch(api + "/api/admin/" + path, {
          signal: controller.signal,
          cache: "no-store",
          headers: {
            Authorization:
              "Bearer " + sessionStorage.getItem("campusmart-admin-token"),
          },
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!data.success) throw Error();
        if (!controller.signal.aborted) set({ key, data });
      } catch {
        if (!controller.signal.aborted) set({ key, failed: true });
      }
    }
    request();
    return () => controller.abort();
  }, [path, key]);
  const current = state?.key === key ? state : null;
  return {
    data: current?.data,
    message:
      !path || current?.data ? null : current?.failed ? (
        <p role="alert">Couldn’t load this section. Try Refresh.</p>
      ) : (
        <p role="status">Loading…</p>
      ),
  };
}

function Attention({
  data,
  can,
}: {
  data: Summary;
  can: (route: string) => boolean;
}) {
  const rows = tiles.filter((t) => {
    const route = t.route.split("?")[0].slice(7);
    return (
      can(route) &&
      (!data.grants || data.grants.includes(route)) &&
      Number.isFinite(data.metrics[t.key])
    );
  });
  const urgent = rows.filter(
    (t) =>
      !["orders", "paidOrders", "suspendedAccounts"].includes(t.key) &&
      data.metrics[t.key] > 0,
  );
  const row = (t: (typeof tiles)[number]) => (
    <Link key={t.key} className="cma-line" href={t.route}>
      <span>{t.label}</span>
      <b>{number(data.metrics[t.key])}</b>
      <Icon name="next" />
    </Link>
  );
  return (
    <>
      <div className="cma-alerts">
        {urgent.length ? (
          urgent.map(row)
        ) : (
          <p>
            {rows.length
              ? "No pending items in your visible queues."
              : "No queue counts available for this role."}
          </p>
        )}
      </div>
      {rows.length > 0 && (
        <details>
          <summary>All counts ({rows.length})</summary>
          {rows.map(row)}
        </details>
      )}
      <small>Updated {stamp(data.asOf)} WAT</small>
    </>
  );
}

function Activity({ data }: { data: Analytics }) {
  const { summary: s, daily } = data;
  const peak = Math.max(
    0,
    ...daily.flatMap((d) => [d.ordersPlaced, d.verifiedHandoffs]),
  );
  const max = Math.max(1, peak);
  const [index, select] = useState(Math.max(0, daily.length - 1));
  const d = daily[index];
  const day = (value: string) =>
    new Date(value.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <>
      <div className="cma-totals">
        {[
          ["New accounts", s.newAccounts],
          ["Orders", s.ordersPlaced],
          ["Handoffs", s.verifiedHandoffs],
        ].map(([label, n]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{number(Number(n))}</strong>
          </div>
        ))}
      </div>
      {d && (
        <>
          <div className="cma-key">
            <span>Orders</span>
            <span>Verified handoffs</span>
            <b>Peak {number(peak)}</b>
          </div>
          <div className="cma-plot" aria-hidden="true">
            {daily.map((r, i) => (
              <div
                key={r.date}
                data-current={i === index}
                onPointerEnter={() => select(i)}
                onClick={() => select(i)}
              >
                <i style={{ height: (r.ordersPlaced / max) * 100 + "%" }} />
                <i style={{ height: (r.verifiedHandoffs / max) * 100 + "%" }} />
              </div>
            ))}
          </div>
          <input
            className="cma-slider"
            aria-label="Inspect daily counts"
            type="range"
            min={0}
            max={daily.length - 1}
            value={index}
            onChange={(e) => select(Number(e.target.value))}
            aria-valuetext={
              day(d.date) +
              ", orders " +
              d.ordersPlaced +
              ", verified handoffs " +
              d.verifiedHandoffs
            }
          />
          <div className="cma-axis">
            <span>{day(daily[0].date)}</span>
            <span>{day(daily[daily.length - 1].date)}</span>
          </div>
          <output>
            {day(d.date)} UTC · Orders {number(d.ordersPlaced)} · Handoffs{" "}
            {number(d.verifiedHandoffs)}
          </output>
        </>
      )}
      <div className="cma-foot">
        <span>
          <strong>{number(s.activeListings)}</strong> active listings now
        </span>
        <Link href="/admin/analytics">Analytics</Link>
      </div>
    </>
  );
}

function Home({
  admin,
  allowed,
}: {
  admin: AdminProfile;
  allowed: typeof pages;
}) {
  const [version, refresh] = useState(0);
  const [days, period] = useState(30);
  const can = (name: string) =>
    allowed.some((p) => p.href === "/admin/" + name);
  const ops = usePanel<Summary>(
    can("operations") ? "operations/summary" : null,
    version,
  );
  const chart = usePanel<Analytics>(
    can("analytics") ? "analytics?days=" + days : null,
    version,
  );
  const audit = usePanel<{ events: EventRow[] }>(
    can("audit") ? "audit?limit=5" : null,
    version,
  );
  const reviews = usePanel<{ appeals: unknown[] }>(
    can("verification") && !can("operations") ? "verification/appeals" : null,
    version,
  );
  const schools = usePanel<{ universities: { active: boolean }[] }>(
    can("universities") ? "universities" : null,
    version,
  );
  const links = allowed
    .filter((p) => p.href !== "/admin")
    .sort(
      (a, b) =>
        Number(
          !["orders", "verification", "marketplace", "vendors"].includes(
            a.href.slice(7),
          ),
        ) -
        Number(
          !["orders", "verification", "marketplace", "vendors"].includes(
            b.href.slice(7),
          ),
        ),
    )
    .slice(0, 4);
  const orders =
    can("orders") &&
    ops.data &&
    (!ops.data.grants || ops.data.grants.includes("orders"))
      ? ops.data.recentOrders
      : null;
  return (
    <main className="cma-home">
      <div className="cma-head">
        <h2>Welcome back, {admin.name.trim().split(/\s+/)[0]}</h2>
        <button onClick={() => refresh((v) => v + 1)}>
          <Icon name="refresh" />
          Refresh
        </button>
      </div>
      <div className="cma-columns">
        <div>
          {can("operations") && (
            <section>
              <div className="cma-top">
                <h3>
                  <Icon name="operations" />
                  Needs attention
                </h3>
                <Link href="/admin/operations">Operations</Link>
              </div>
              {ops.message}
              {ops.data && <Attention data={ops.data} can={can} />}
            </section>
          )}
          {can("analytics") && (
            <section>
              <div className="cma-top">
                <h3>Order activity</h3>
                <div className="cma-switch">
                  {[7, 30, 90].map((n) => (
                    <button
                      key={n}
                      aria-pressed={days === n}
                      onClick={() => period(n)}
                    >
                      {n}d
                    </button>
                  ))}
                </div>
              </div>
              {chart.message}
              {chart.data && <Activity key={days} data={chart.data} />}
            </section>
          )}
          <section>
            <h3>Quick access</h3>
            {reviews.message}
            {reviews.data && (
              <Link className="cma-line" href="/admin/verification">
                Student appeals <b>{reviews.data.appeals.length}</b>
                <Icon name="next" />
              </Link>
            )}
            {schools.message}
            {schools.data && (
              <Link className="cma-line" href="/admin/universities">
                Active universities{" "}
                <b>
                  {schools.data.universities.filter((u) => u.active).length} /{" "}
                  {schools.data.universities.length}
                </b>
                <Icon name="next" />
              </Link>
            )}
            <div className="cma-short">
              {links.map((p) => (
                <Link key={p.href} href={p.href}>
                  <Icon name={p.href.slice(7)} />
                  {p.label}
                </Link>
              ))}
            </div>
            {!links.length && (
              <p>
                No sections assigned. Contact your administrator for access.
              </p>
            )}
          </section>
        </div>
        <div>
          {orders && (
            <section>
              <div className="cma-top">
                <h3>Recent orders</h3>
                <Link href="/admin/orders">View all</Link>
              </div>
              {orders.map((o) => (
                <Link
                  className="cma-order"
                  key={o.id}
                  href={"/admin/orders?search=" + encodeURIComponent(o.id)}
                >
                  <strong>{o.buyer.name}</strong>
                  <b>₦{number(o.total)}</b>
                  <span>
                    {stamp(o.createdAt)} · {pretty(o.status)}
                  </span>
                  <em data-paid={o.paymentStatus.toLowerCase() === "paid"}>
                    {pretty(o.paymentStatus)}
                  </em>
                </Link>
              ))}
              {!orders.length && <p>No orders yet.</p>}
            </section>
          )}
          {can("audit") && (
            <section>
              <div className="cma-top">
                <h3>Staff activity</h3>
                <Link href="/admin/audit">View log</Link>
              </div>
              {audit.message}
              {audit.data?.events.map((e) => (
                <div className="cma-event" key={e.id}>
                  <i>{e.actor?.name?.charAt(0) || "S"}</i>
                  <div>
                    <strong>{actions[e.action] || pretty(e.action)}</strong>
                    <small>
                      {e.actor?.name || "System"} · {stamp(e.createdAt)}
                    </small>
                  </div>
                </div>
              ))}
              {audit.data && !audit.data.events.length && (
                <p>No activity yet.</p>
              )}
            </section>
          )}
        </div>
      </div>

    </main>
  );
}
export default function Dashboard() {
  return (
    <AdminShell title="Dashboard">
      {(admin, allowed) => (
        <Home key={admin.id} admin={admin} allowed={allowed} />
      )}
    </AdminShell>
  );
}
