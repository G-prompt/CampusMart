
"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN = "campusmart-admin-token";

type Directory = "users" | "vendors";

type Account = {
  id: string;
  name: string;
  email: string;
  role: "client" | "vendor";
  createdAt: string;
  studentVerificationStatus: string;
  accountFlaggedAt: string | null;
  accountSuspendedAt: string | null;
  university: {
    id: string;
    name: string;
    shortName: string;
  } | null;
  fallbackUniversityName: string | null;
  vendorProfile: {
    businessName: string;
    verified: boolean;
    accessStatus: string;
    vendorVerificationStatus: string;
  } | null;
  _count: {
    products: number;
    buyerOrders: number;
    vendorOrderItems: number;
  };
};

type DirectoryResponse = {
  success: boolean;
  message?: string;
  accounts: Account[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    pages: number;
  };
  overview: {
    totalAccounts: number;
    totalSellers: number;
    flaggedAccounts: number;
    suspendedAccounts: number;
    sellersPendingReview: number;
  };
};

const formatStatus = (value: string) =>
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, letter => letter.toUpperCase());

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const inputStyle =
  "min-h-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-600";

function AccountFlag({ account }: { account: Account }) {
  if (account.accountSuspendedAt)
    return (
      <span className="rounded-full bg-red-50 px-2 py-1 text-[11px] font-bold text-red-800">
        Suspended
      </span>
    );

  if (account.accountFlaggedAt)
    return (
      <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900">
        Flagged
      </span>
    );

  return (
    <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800">
      No account flags
    </span>
  );
}

export default function AdminAccountDirectory({
  directory,
}: {
  directory: Directory;
}) {
  const isVendor = directory === "vendors";
  const title = isVendor ? "Sellers" : "Users";

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [verification, setVerification] = useState("");
  const [access, setAccess] = useState("");
  const [account, setAccount] = useState("");
  const [page, setPage] = useState(1);

  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastInspectButtonRef = useRef<HTMLButtonElement | null>(null);

  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const inspectedAccount =
    data?.accounts.find(item => item.id === inspectedId) ?? null;

  // Open the account drawer without moving the main page.
  // Keep keyboard focus within the drawer while it is active.
  useEffect(() => {
    if (!inspectedAccount) return;

    const scrollRegion = document.getElementById("admin-page-scroll");
    const previousOverflow = scrollRegion?.style.overflow ?? "";

    if (scrollRegion) {
      scrollRegion.style.overflow = "hidden";
    }

    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setInspectedId(null);
      }

      if (event.key !== "Tab") return;

      const focusables = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[data-testid="admin-account-inspect-drawer"] [role="dialog"] button:not([disabled])'
        )
      );

      if (!focusables.length) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      if (scrollRegion) {
        scrollRegion.style.overflow = previousOverflow;
      }

      if (lastInspectButtonRef.current?.isConnected) {
        lastInspectButtonRef.current.focus();
      }
    };
  }, [inspectedAccount?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialAccount = params.get("account");
    const initialAccess = params.get("access");

    if (
      initialAccount &&
      ["normal", "flagged", "suspended"].includes(initialAccount)
    ) {
      setAccount(initialAccount);
    }

    if (
      initialAccess &&
      ["active", "pending_review", "restricted", "suspended"].includes(
        initialAccess
      )
    ) {
      setAccess(initialAccess);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setInspectedId(null);
      setError("");

      try {
        const params = new URLSearchParams({
          page: String(page),
        });

        if (search) params.set("search", search);
        if (role && !isVendor) params.set("role", role);
        if (verification) params.set("verification", verification);
        if (access && isVendor) params.set("access", access);
        if (account) params.set("account", account);

        const token = sessionStorage.getItem(TOKEN) || "";

        const response = await fetch(
          `${API}/api/admin/accounts/${directory}?${params}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const result: DirectoryResponse = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Could not load accounts.");
        }

        if (!controller.signal.aborted) {
          setData(result);
          setInspectedId(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load accounts."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [
    directory,
    page,
    search,
    role,
    verification,
    access,
    account,
    refresh,
    isVendor,
  ]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  }

  const overview = data?.overview;

  const stats = [
    { label: "All accounts", value: overview?.totalAccounts },
    { label: "Seller accounts", value: overview?.totalSellers },
    { label: "Pending seller review", value: overview?.sellersPendingReview },
    { label: "Flagged accounts", value: overview?.flaggedAccounts },
    { label: "Suspended accounts", value: overview?.suspendedAccounts },
  ];

  return (
    <AdminShell title={title}>
      <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
        <header>
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">
            Super Admin · Read-only
          </p>

          <h1 className="mt-1 text-xl font-black text-slate-950 sm:text-2xl">
            {isVendor ? "Seller directory" : "User directory"}
          </h1>

          <p className="mt-1 text-xs text-slate-600">
            Live account records. Search and review status without making
            account changes.
          </p>
        </header>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {stats.map(item => (
            <div
              key={item.label}
              className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <p className="text-[11px] text-slate-500">{item.label}</p>
              <p className="mt-1 text-xl font-black text-slate-950">
                {item.value === undefined
                  ? "—"
                  : item.value.toLocaleString()}
              </p>
            </div>
          ))}
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-slate-100 p-3 sm:p-4">
            <form
              onSubmit={submitSearch}
              className="flex flex-wrap gap-2"
            >
              <input
                aria-label="Search name, email or shop"
                value={searchDraft}
                maxLength={80}
                onChange={event => setSearchDraft(event.target.value)}
                placeholder="Search name, email or shop"
                className={`${inputStyle} min-w-48 flex-1`}
              />

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Search
              </button>

              <button
                type="button"
                onClick={() => setRefresh(value => value + 1)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold hover:bg-slate-50"
              >
                Refresh
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {!isVendor && (
                <select
                  aria-label="Role filter"
                  className={inputStyle}
                  value={role}
                  onChange={event => {
                    setRole(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All roles</option>
                  <option value="client">Buyers</option>
                  <option value="vendor">Sellers</option>
                </select>
              )}

              <select
                aria-label="Student verification filter"
                className={inputStyle}
                value={verification}
                onChange={event => {
                  setVerification(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All student verification</option>
                {(
                  ["not_started", "pending", "verified", "failed"] as const
                ).map(value => (
                  <option key={value} value={value}>
                    {formatStatus(value)}
                  </option>
                ))}
              </select>

              {isVendor && (
                <select
                  aria-label="Seller access filter"
                  className={inputStyle}
                  value={access}
                  onChange={event => {
                    setAccess(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All seller access</option>
                  {(
                    [
                      "active",
                      "pending_review",
                      "restricted",
                      "suspended",
                    ] as const
                  ).map(value => (
                    <option key={value} value={value}>
                      {formatStatus(value)}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Account status filter"
                className={inputStyle}
                value={account}
                onChange={event => {
                  setAccount(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All account statuses</option>
                <option value="normal">No flags</option>
                <option value="flagged">Flagged</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          {error && (
            <p role="alert" className="p-5 text-sm text-red-700">
              {error}
            </p>
          )}

          {loading && (
            <p role="status" className="p-6 text-sm text-slate-500">
              Loading records…
            </p>
          )}

          {!error && !loading && data && (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-[800px] w-full text-left text-xs">
                  <thead className="border-b bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Institution</th>
                      <th className="px-4 py-3">
                        {isVendor ? "Seller access" : "Account role"}
                      </th>
                      <th className="px-4 py-3">
                        Student verification
                      </th>
                      <th className="px-4 py-3">Account status</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {data.accounts.map(item => (
                      <tr key={item.id} className="align-top">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            {item.email}
                          </p>
                          {isVendor && (
                            <p className="mt-1 text-slate-500">
                              {item.vendorProfile?.businessName ||
                                "Shop profile incomplete"}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {item.university?.shortName ||
                            item.fallbackUniversityName ||
                            "Not provided"}
                        </td>

                        <td className="px-4 py-3 font-semibold text-slate-700">
                          {isVendor
                            ? formatStatus(
                                item.vendorProfile?.accessStatus ||
                                  "not_set_up"
                              )
                            : formatStatus(item.role)}
                        </td>

                        <td className="px-4 py-3 text-slate-700">
                          {formatStatus(item.studentVerificationStatus)}
                        </td>

                        <td className="px-4 py-3">
                          <AccountFlag account={item} />
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(item.createdAt)}
                        </td>

                        <td className="px-4 py-3">
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            onClick={event => {
                              lastInspectButtonRef.current =
                                event.currentTarget;
                              setInspectedId(item.id);
                            }}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.accounts.length === 0 && (
                <p className="p-7 text-center text-sm text-slate-500">
                  No accounts match these filters.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3 text-xs">
                <p className="text-slate-600">
                  {data.pagination.total.toLocaleString()} matching
                  records · Page {data.pagination.page} of{" "}
                  {Math.max(1, data.pagination.pages)}
                </p>

                <div className="flex gap-2">
                  <button
                    disabled={page <= 1 || loading}
                    onClick={() =>
                      setPage(value => Math.max(1, value - 1))
                    }
                    className="rounded-lg border px-3 py-2 font-bold disabled:opacity-40"
                  >
                    Previous
                  </button>

                  <button
                    disabled={
                      page >= data.pagination.pages || loading
                    }
                    onClick={() => setPage(value => value + 1)}
                    className="rounded-lg border px-3 py-2 font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {mounted &&
        inspectedAccount &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex justify-end"
            data-testid="admin-account-inspect-drawer"
          >
            <button
              type="button"
              aria-label="Close account details"
              tabIndex={-1}
              onClick={() => setInspectedId(null)}
              className="absolute inset-0 bg-slate-950/50"
            />

            <aside
              role="dialog"
              aria-modal="true"
              aria-labelledby="account-inspect-title"
              className="relative z-10 flex h-[100dvh] w-full max-w-xl flex-col overflow-hidden bg-[#f2f5f9] text-slate-900 shadow-2xl"
            >
              <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white p-5 sm:p-6">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-amber-700">
                    Account inspection · Read-only
                  </p>

                  <h2
                    id="account-inspect-title"
                    className="mt-2 break-words text-xl font-black text-slate-950"
                  >
                    {inspectedAccount.name}
                  </h2>

                  <p className="mt-1 break-all text-xs text-slate-600">
                    {inspectedAccount.email}
                  </p>
                </div>

                <button
                  ref={closeButtonRef}
                  type="button"
                  aria-label="Close account details"
                  onClick={() => setInspectedId(null)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-xl leading-none hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
                >
                  ×
                </button>
              </header>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-black">
                    Account information
                  </h3>

                  <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">Account ID</dt>
                      <dd className="mt-1 break-all font-semibold">
                        {inspectedAccount.id}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-slate-500">Joined</dt>
                      <dd className="mt-1 font-semibold">
                        {formatDate(inspectedAccount.createdAt)}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-slate-500">Role</dt>
                      <dd className="mt-1 font-semibold">
                        {formatStatus(inspectedAccount.role)}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-slate-500">Institution</dt>
                      <dd className="mt-1 font-semibold">
                        {inspectedAccount.university?.name ||
                          inspectedAccount.fallbackUniversityName ||
                          "Not provided"}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-black">
                    Verification &amp; account status
                  </h3>

                  <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">
                        Student verification
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {formatStatus(
                          inspectedAccount.studentVerificationStatus
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-slate-500">Account flags</dt>
                      <dd className="mt-2">
                        <AccountFlag account={inspectedAccount} />
                      </dd>
                    </div>
                  </dl>
                </section>

                {inspectedAccount.vendorProfile && (
                  <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h3 className="text-sm font-black">
                      Seller profile
                    </h3>

                    <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="text-slate-500">
                          Business name
                        </dt>
                        <dd className="mt-1 break-words font-semibold">
                          {inspectedAccount.vendorProfile.businessName ||
                            "Shop profile incomplete"}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-slate-500">
                          Seller access
                        </dt>
                        <dd className="mt-1 font-semibold">
                          {formatStatus(
                            inspectedAccount.vendorProfile.accessStatus
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-slate-500">
                          Seller verification
                        </dt>
                        <dd className="mt-1 font-semibold">
                          {formatStatus(
                            inspectedAccount.vendorProfile
                              .vendorVerificationStatus
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-slate-500">
                          Vendor profile verified
                        </dt>
                        <dd className="mt-1 font-semibold">
                          {inspectedAccount.vendorProfile.verified
                            ? "Yes"
                            : "No"}
                        </dd>
                      </div>
                    </dl>
                  </section>
                )}

                <Link href={`/admin/finance?search=${encodeURIComponent(inspectedAccount.id)}`}
                  onClick={() => setInspectedId(null)}
                  className="block rounded-lg border border-slate-200 bg-white p-4 text-sm font-bold text-slate-900 hover:border-amber-400">
                  View this account's financial records →
                  <span className="mt-1 block text-xs font-normal text-slate-500">Transaction explorer · Super Admin access</span>
                </Link>

                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="text-sm font-black">
                    Recorded activity
                  </h3>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      {
                        label: "Buyer orders",
                        value: inspectedAccount._count.buyerOrders,
                      },
                      {
                        label: "Seller order lines",
                        value: inspectedAccount._count.vendorOrderItems,
                      },
                      {
                        label: "All listings",
                        value: inspectedAccount._count.products,
                      },
                    ].map(metric => (
                      <div
                        key={metric.label}
                        className="rounded-lg bg-slate-50 p-3"
                      >
                        <p className="text-lg font-black text-slate-950">
                          {metric.value.toLocaleString()}
                        </p>
                        <p className="mt-1 text-[11px] leading-4 text-slate-500">
                          {metric.label}
                        </p>
                      </div>
                    ))}
                  </div>

                  <p className="mt-3 text-[11px] leading-5 text-slate-500">
                    Listings include archived records. Counts do not
                    represent completed transactions or settled funds.
                  </p>
                </section>
              </div>

              <footer className="shrink-0 border-t border-slate-200 bg-white px-5 py-4 text-right">
                <button
                  type="button"
                  onClick={() => setInspectedId(null)}
                  className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Close details
                </button>
              </footer>
            </aside>
          </div>,
          document.body
        )}
    </AdminShell>
  );
}
