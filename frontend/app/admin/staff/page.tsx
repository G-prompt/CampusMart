"use client";
import { useState, useEffect } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { adminApi, btn, field, primary } from "@/components/admin/controls";
type Staff = {
  updatedAt?: string;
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
  marketplace: "Reports & Safety · view",
  "seller-recognition": "Seller recognition · view",
  audit: "Audit records",
};
export default function Page() {
  const [data, set] = useState<{ admins: Staff[]; modules: string[]; ownerId?:string|null;canManageRoles?:boolean }>(),
    [current, edit] = useState<Staff>(),
    [busy, lock] = useState(false),
    [msg, say] = useState(""),
    [revision, reset] = useState(0);
  const [removing, showRemoval] = useState(false);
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
          Invite staff with a work or marketplace email. Admin passwords are separate. Select an ordinary admin to manage or delete access.
        </p>
        <p role="status" className="mb-3 text-sm font-semibold text-amber-900">
          {msg}
        </p>
        {data && (
          <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
            <section className="rounded-xl bg-white border p-4">
              <button
                disabled={busy || removing}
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
                  disabled={busy || removing || a.id===data.ownerId || (a.role === "super_admin" && !data.canManageRoles)}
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
                    {a.id===data.ownerId?"Permanent owner · protected":a.inviteExpiresAt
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
            <div className="min-w-0 space-y-4">
              {data.canManageRoles && current?.active && !current.inviteExpiresAt && current.id!==data.ownerId && !removing && (
                <form key={"role-"+current.id} className="rounded-xl border border-amber-300 bg-white p-5 space-y-3"
                  onSubmit={async e=>{
                    e.preventDefault();
                    if(busy)return;
                    const fields=new FormData(e.currentTarget);
                    const grant=current.role!=="super_admin";
                    if(!window.confirm((grant?"Grant full Super Admin access to ":"Revoke Super Admin and disable the login for ")+current.email+"?"))return;
                    lock(true);
                    try{
                      await adminApi("staff/role",JSON.stringify({id:current.id,email:fields.get("confirmEmail"),reason:fields.get("reason"),updatedAt:current.updatedAt,confirm:grant?"PROMOTE":"REVOKE"}));
                      say("Role changed. The account must sign in again.");edit(undefined);reset(v=>v+1);
                    }catch(err){say(String(err))}finally{await load();lock(false)}
                  }}>
                  <h2 className="font-bold">Owner controls · {current.name}</h2>
                  <p className="text-sm break-all">{current.email}</p>
                  <p className="text-sm">{current.role==="super_admin"?"Revoking access disables this login and clears its permissions.":"Super Admins can manage all ordinary staff and access every section."}</p>
                  <input className={field+" w-full"} type="email" required name="confirmEmail" placeholder="Retype admin email"/>
                  <input className={field+" w-full"} required minLength={5} maxLength={500} name="reason" placeholder="Reason for audit history"/>
                  <button className={primary} disabled={busy}>{current.role==="super_admin"?"Revoke Super Admin":"Grant Super Admin"}</button>
                </form>
              )}

              <form
                hidden={removing || current?.role==="super_admin"}
                key={current?.id || revision}
                className="bg-white border rounded-xl p-5 space-y-4 self-start"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy || removing) return;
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
                      Saving replaces the existing role with only the
                      permissions selected below.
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
              {current && current.role !== "super_admin" && (
                <section
                  key={"remove-" + current.id}
                  className="rounded-xl border border-red-200 bg-white p-5 text-sm"
                >
                  <h2 className="font-bold text-red-900">
                    {current.inviteExpiresAt
                      ? "Delete invitation"
                      : "Delete admin"}
                  </h2>
                  <p className="mt-2 break-words">
                    <strong>{current.name}</strong> · {current.email}
                  </p>
                  <p className="my-3 text-slate-600">
                    {current.inviteExpiresAt
                      ? "This invalidates the invitation link and removes this entry."
                      : "This permanently removes the login and permissions. For a temporary pause, uncheck Active account and save access."}{" "}
                    Audit history stays intact. Returning staff need a new
                    invitation.
                  </p>
                  {!current.updatedAt ? (
                    <p>Restart the updated backend to enable removal.</p>
                  ) : !removing ? (
                    <button
                      type="button"
                      disabled={busy}
                      className={btn + " text-red-800"}
                      onClick={() => {
                        say("");
                        showRemoval(true);
                      }}
                    >
                      {current.inviteExpiresAt
                        ? "Delete invitation…"
                        : "Delete admin…"}
                    </button>
                  ) : (
                    <Removal
                      staff={current}
                      busy={busy}
                      cancel={() => showRemoval(false)}
                      submit={async (email, reason) => {
                        if (busy) return;
                        lock(true);
                        try {
                          await adminApi(
                            "staff/remove",
                            JSON.stringify({
                              id: current.id,
                              updatedAt: current.updatedAt,
                              email,
                              reason,
                              confirm: "REMOVE",
                            }),
                          );
                          set(
                            (old) =>
                              old && {
                                ...old,
                                admins: old.admins.filter(
                                  (a) => a.id !== current.id,
                                ),
                              },
                          );
                          edit(undefined);
                          showRemoval(false);
                          reset((v) => v + 1);
                          say(
                            current.name + " removed. Audit history retained.",
                          );
                        } finally {
                          lock(false);
                        }
                      }}
                    />
                  )}
                </section>
              )}
            </div>
          </div>
        )}
      </main>
    </AdminShell>
  );
}

function Removal({
  staff,
  busy,
  cancel,
  submit,
}: {
  staff: Staff;
  busy: boolean;
  cancel: () => void;
  submit: (email: string, reason: string) => Promise<void>;
}) {
  const [email, typeEmail] = useState(""),
    [reason, typeReason] = useState(""),
    [error, report] = useState("");
  const ready =
    email.trim().toLowerCase() === staff.email.toLowerCase() &&
    reason.trim().length >= 5;
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready || busy) return;
        report("");
        try {
          await submit(email, reason);
        } catch (err) {
          report(String(err));
        }
      }}
    >
      <label className="block">
        Type the email above to confirm
        <input
          autoFocus
          autoComplete="off"
          required
          disabled={busy}
          className={field + " mt-1 w-full"}
          value={email}
          onChange={(e) => typeEmail(e.target.value)}
        />
      </label>
      <label className="block">
        Reason for removal (at least 5 characters)
        <textarea
          required
          maxLength={500}
          disabled={busy}
          className={field + " mt-1 w-full"}
          value={reason}
          onChange={(e) => typeReason(e.target.value)}
        />
      </label>
      {error && (
        <p className="text-red-800" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={busy} onClick={cancel}>
          Go back
        </button>
        <button
          className="rounded-lg bg-red-800 px-4 py-2 font-bold text-white disabled:opacity-50"
          disabled={!ready || busy}
          type="submit"
        >
          {busy
            ? "Removing…"
            : staff.inviteExpiresAt
              ? "Delete invitation"
              : "Delete admin"}
        </button>
      </div>
    </form>
  );
}
