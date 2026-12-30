"use client";
import { useState, useEffect } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { adminApi, btn, field, primary } from "@/components/admin/controls";
type Staff = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  inviteExpiresAt: string | null;
  role: string;
  scoped: boolean;
  grants: string[];
};
const titles: Record<string, string> = {
  users: "Users",
  vendors: "Sellers",
  orders: "Orders & payment details",
  finance: "Financial records",
  "paystack-tests": "Wallets & reconciliation",
  operations: "Operations & notifications",
  sponsored: "Manage Sponsored",
  verification: "Review & decide verification",
  universities: "Universities · view",
  analytics: "Analytics",
  marketplace: "Marketplace · view",
  "seller-recognition": "Seller recognition · view",
  audit: "Audit records",
};
export default function Page() {
  const [data, set] = useState<{ admins: Staff[]; modules: string[] }>(),
    [current, edit] = useState<Staff>(),
    [busy, lock] = useState(false),
    [msg, say] = useState(""),
    [revision, reset] = useState(0);
  async function load() {
    try {
      set(await adminApi("staff"));
    } catch (e) {
      say(String(e));
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <AdminShell title="Admin access">
      <main className="max-w-6xl mx-auto p-5">
        <h1 className="text-2xl font-black">Admin access</h1>
        <p className="my-2 text-sm">
          Only super admins manage staff. Choose the sections each person can
          open.
        </p>
        <p role="status" className="mb-3 text-sm font-semibold text-amber-900">
          {msg}
        </p>
        {data && (
          <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
            <section className="rounded-xl bg-white border p-4">
              <button
                disabled={busy}
                className={btn}
                onClick={() => {
                  edit(undefined);
                  reset((v) => v + 1);
                  say("");
                }}
              >
                + Add admin
              </button>
              {data.admins.map((a) => (
                <button
                  key={a.id}
                  disabled={busy || a.role === "super_admin"}
                  className={
                    "block w-full text-left border-b p-3 rounded-lg break-all " +
                    (current?.id === a.id ? "bg-amber-50" : "")
                  }
                  onClick={() => {
                    edit(a);
                    say("");
                  }}
                >
                  <strong>{a.name}</strong>
                  <p className="text-xs">{a.email}</p>
                  <p className="text-xs text-slate-500">
                    {a.inviteExpiresAt
                      ? Date.parse(a.inviteExpiresAt) === 0
                        ? "Invite inactive"
                        : Date.parse(a.inviteExpiresAt) < Date.now()
                          ? "Invite expired"
                          : "Invitation pending"
                      : !a.active
                        ? "Disabled"
                        : a.scoped
                          ? a.grants.length + " sections"
                          : a.role.replace(/_/g, " ")}
                  </p>
                </button>
              ))}
            </section>
            <form
              key={current?.id || revision}
              className="bg-white border rounded-xl p-5 space-y-4 self-start"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                lock(true);
                say("");
                try {
                  await adminApi(
                    "staff",
                    JSON.stringify({
                      id: current?.id,
                      name: f.get("name"),
                      email: f.get("email"),
                      action: current?.inviteExpiresAt ? "resend" : undefined,
                      grants: f.getAll("grants"),
                      active: f.has("active"),
                    }),
                  );
                  edit(undefined);
                  reset((v) => v + 1);
                  say(
                    !current || current.inviteExpiresAt
                      ? "Invitation sent. The link expires in 24 hours."
                      : "Access saved.",
                  );
                  await load();
                } catch (e) {
                  say(String(e));
                  await load();
                } finally {
                  lock(false);
                }
              }}
            >
              <h2 className="font-bold">{current?.name || "New admin"}</h2>
              {!current ? (
                <div className="grid gap-2">
                  <input
                    name="name"
                    required
                    className={field}
                    placeholder="Full name"
                  />
                  <input
                    type="email"
                    name="email"
                    required
                    className={field}
                    placeholder="Work email"
                  />
                  <p className="text-sm text-slate-600">
                    We’ll email a one-time link to set their password. Access
                    starts after they accept. The link expires in 24 hours.
                  </p>
                </div>
              ) : (
                !current.scoped && (
                  <p className="text-sm bg-amber-50 p-2">
                    Saving replaces the existing role with only the permissions
                    selected below.
                  </p>
                )
              )}
              <fieldset className="grid gap-3 text-sm sm:grid-cols-2">
                <legend className="mb-3 font-bold">Permissions</legend>
                {data.modules.map((m) => (
                  <label key={m}>
                    <input
                      name="grants"
                      type="checkbox"
                      value={m}
                      defaultChecked={current?.grants.includes(m)}
                    />{" "}
                    {titles[m] || m}
                  </label>
                ))}
              </fieldset>
              {current && !current.inviteExpiresAt && (
                <label className="block text-sm border-t pt-3">
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={current?.active ?? true}
                  />{" "}
                  Active account
                </label>
              )}
              {current?.inviteExpiresAt && (
                <div className="text-sm">
                  <p>{current.email}</p>
                  <p>
                    Resending replaces the previous link and uses the
                    permissions selected above.
                  </p>
                  {Date.parse(current.inviteExpiresAt) > Date.now() && (
                    <button
                      disabled={busy}
                      type="button"
                      className={btn + " mt-2"}
                      onClick={async () => {
                        lock(true);
                        try {
                          await adminApi(
                            "staff",
                            JSON.stringify({
                              id: current.id,
                              action: "cancel",
                            }),
                          );
                          edit(undefined);
                          say("Invitation cancelled.");
                          await load();
                        } catch (e) {
                          say(String(e));
                        } finally {
                          lock(false);
                        }
                      }}
                    >
                      Cancel invitation
                    </button>
                  )}
                </div>
              )}
              <button disabled={busy} className={primary}>
                {busy
                  ? "Saving…"
                  : current?.inviteExpiresAt
                    ? "Resend invitation"
                    : current
                      ? "Save access"
                      : "Send invitation"}
              </button>
            </form>
          </div>
        )}
      </main>
    </AdminShell>
  );
}
