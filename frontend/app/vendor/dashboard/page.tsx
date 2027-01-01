"use client";
import AccountPanel from "@/components/common/AccountPanel";
import {useRef as useDialogRef} from "react";
import {Icon} from "@/components/common/ShopTools";

import Link from "next/link";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  createPortal,
} from "react-dom";

import PageShell from "@/components/common/PageShell";

import {
  useAuth,
} from "@/components/common/AuthContext";

import {
  formatNaira,
} from "@/lib/products";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

const REMINDER_MAX_PER_DAY =
  2;

const REMINDER_COOLDOWN_MS =
  4 * 60 * 60 * 1000;

type VendorStats = {
  listingCount: number;
  orderCount: number;
  pendingOrderCount: number;
  itemCount: number;
  revenue: number;
};

type SellerRequirementKey =
  | "vendor_account"
  | "university_details"
  | "matric_number"
  | "student_verification"
  | "seller_profile"
  | "seller_access";

type SellerRequirement = {
  key:
    SellerRequirementKey;

  label:
    string;

  complete:
    boolean;

  required:
    boolean;
};

type SellerNextAction =
  | "not_a_seller"
  | "complete_university_details"
  | "add_matric_number"
  | "verify_student_identity"
  | "complete_seller_profile"
  | "seller_access_pending"
  | "seller_access_restricted"
  | "seller_access_suspended"
  | "ready_to_sell";

type SellerEligibility = {
  userId:
    string;

  isVendor:
    boolean;

  canSell:
    boolean;

  nextRequiredAction:
    SellerNextAction;

  message:
    string;

  studentVerificationStatus:
    | "not_started"
    | "pending"
    | "verified"
    | "failed";

  studentVerified:
    boolean;

  university: {
    type:
      | "listed"
      | "other"
      | "missing";

    id:
      | string
      | null;

    name:
      | string
      | null;

    shortName:
      | string
      | null;

    matricNumber:
      | string
      | null;
  };

  sellerProfile: {
    exists:
      boolean;

    complete:
      boolean;

    businessName:
      | string
      | null;

    businessDescription:
      | string
      | null;

    pickupLocation:
      | string
      | null;

    accessStatus:
      | "active"
      | "pending_review"
      | "restricted"
      | "suspended"
      | null;

    vendorVerificationStatus:
      | string
      | null;
  };

  requirements:
    SellerRequirement[];
};

type ReminderState = {
  date:
    string;

  count:
    number;

  lastShownAt:
    number;
};

function getLocalDateKey() {
  const now =
    new Date();

  return [
    now.getFullYear(),

    String(
      now.getMonth() +
        1
    ).padStart(
      2,
      "0"
    ),

    String(
      now.getDate()
    ).padStart(
      2,
      "0"
    ),
  ].join(
    "-"
  );
}

function getReminderStorageKey(
  accountKey:
    string
) {
  return `campusmart-seller-setup-reminder:${accountKey}`;
}

function getSetupAction(
  action:
    SellerNextAction
) {
  switch (
    action
  ) {
    case "complete_university_details":
      return {
        title:
          "Add your university details",

        description:
          "CampusMart needs your university information before seller access can be completed.",

        buttonLabel:
          "Complete university details",

        href:
          "/profile",
      };

    case "add_matric_number":
      return {
        title:
          "Add your matric number",

        description:
          "Your student number is required before CampusMart can verify your university identity.",

        buttonLabel:
          "Add matric number",

        href:
          "/profile",
      };

    case "verify_student_identity":
      return {
        title:
          "Verify your student identity",

        description:
          "Complete student verification to unlock listing creation and seller tools.",

        buttonLabel:
          "Complete verification",

        href:
          "/vendor/dashboard#verify",
      };

    case "complete_seller_profile":
      return {
        title:
          "Complete your seller profile",

        description:
          "Add your shop details and pickup information before you start selling.",

        buttonLabel:
          "Complete seller profile",

        href:
          "/profile",
      };

    case "seller_access_pending":
      return {
        title:
          "Seller access is being finalised",

        description:
          "Your required details are present, but seller access is not active yet.",

        buttonLabel:
          "Review account",

        href:
          "/profile",
      };

    case "seller_access_restricted":
      return {
        title:
          "Seller access restricted",

        description:
          "Your seller access is currently restricted. You can continue using CampusMart as a buyer.",

        buttonLabel:
          "Review account",

        href:
          "/profile",
      };

    case "seller_access_suspended":
      return {
        title:
          "Seller access suspended",

        description:
          "Your seller account is currently suspended.",

        buttonLabel:
          "Review account",

        href:
          "/profile",
      };

    case "ready_to_sell":
      return {
        title:
          "Ready to sell",

        description:
          "Your seller account is ready.",

        buttonLabel:
          "Add a product",

        href:
          "/vendor/add-listing",
      };

    default:
      return {
        title:
          "Complete seller setup",

        description:
          "Finish setting up your seller account before listing products.",

        buttonLabel:
          "Complete setup",

        href:
          "/profile",
      };
  }
}

export default function Page() {
  const {
    user,
    openAuth,
  } =
    useAuth();

  const [
    mounted,
    setMounted,
  ] =
    useState(false);

  const [
    stats,
    setStats,
  ] =
    useState<VendorStats>({
      listingCount:
        0,

      orderCount:
        0,

      pendingOrderCount:
        0,

      itemCount:
        0,

      revenue:
        0,
    });

  const [
    eligibility,
    setEligibility,
  ] =
    useState<
      SellerEligibility | null
    >(null);

  const [
    loading,
    setLoading,
  ] =
    useState(true);

  const [
    error,
    setError,
  ] =
    useState("");

  const [checkVersion,setCheckVersion]=useState(0);
  const [
    showReminder,
    setShowReminder,
  ] =
    useState(false);

  useEffect(
    () => {
      setMounted(
        true
      );
    },
    []
  );

  useEffect(() => {
    if (
      user?.role !==
      "vendor"
    ) {
      setLoading(
        false
      );

      setEligibility(
        null
      );

      return;
    }

    const controller =
      new AbortController();

    const loadDashboard =
      async () => {
        try {
          setLoading(
            true
          );

          setError(
            ""
          );

          const token =
            localStorage.getItem(
              "campusmart-token"
            );

          if (!token) {
            throw new Error(
              "Your session is unavailable."
            );
          }

          const headers = {
            Authorization:
              `Bearer ${token}`,
          };

          const [
            eligibilityResponse,
            listingsResponse,
            ordersResponse,
          ] =
            await Promise.all([
              fetch(
                `${API_URL}/api/vendor/eligibility`,
                {
                  headers,
                  signal:
                    controller.signal,
                  cache:
                    "no-store",
                }
              ),

              fetch(
                `${API_URL}/api/products/mine`,
                {
                  headers,
                  signal:
                    controller.signal,
                  cache:
                    "no-store",
                }
              ),

              fetch(
                `${API_URL}/api/orders/vendor`,
                {
                  headers,
                  signal:
                    controller.signal,
                  cache:
                    "no-store",
                }
              ),
            ]);

          const [
            eligibilityData,
            listingsData,
            ordersData,
          ] =
            await Promise.all([
              eligibilityResponse.json(),
              listingsResponse.json(),
              ordersResponse.json(),
            ]);

          if (
            !eligibilityResponse.ok ||
            !eligibilityData.success
          ) {
            throw new Error(
              eligibilityData.message ||
                "Unable to check seller access."
            );
          }

          if (
            !listingsResponse.ok ||
            !listingsData.success
          ) {
            throw new Error(
              listingsData.message ||
                "Unable to load your listings."
            );
          }

          if (
            !ordersResponse.ok ||
            !ordersData.success
          ) {
            throw new Error(
              ordersData.message ||
                "Unable to load your orders."
            );
          }

          setEligibility(
            eligibilityData
              .eligibility
          );

          setStats({
            listingCount:
              Array.isArray(
                listingsData.products
              )
                ? listingsData
                    .products
                    .length
                : 0,

            orderCount:
              Number(
                ordersData.summary
                  ?.orderCount
              ) ||
              0,

            pendingOrderCount:
              Number(
                ordersData.summary
                  ?.pendingOrderCount
              ) ||
              0,

            itemCount:
              Number(
                ordersData.summary
                  ?.itemCount
              ) ||
              0,

            revenue:
              Number(
                ordersData.summary
                  ?.revenue
              ) ||
              0,
          });
        } catch (
          dashboardError
        ) {
          if (
            dashboardError instanceof
              DOMException &&
            dashboardError.name ===
              "AbortError"
          ) {
            return;
          }

          console.error(
            "Vendor dashboard error:",
            dashboardError
          );

          setError(
            dashboardError instanceof
              Error
              ? dashboardError.message
              : "Unable to refresh shop information."
          );
        } finally {
          if (
            !controller.signal
              .aborted
          ) {
            setLoading(
              false
            );
          }
        }
      };

    void loadDashboard();

    return () => {
      controller.abort();
    };
  }, [
    user,checkVersion,
  ]);

  useEffect(() => {
    if (
      !user ||
      user.role !==
        "vendor" ||
      !eligibility ||
      eligibility.canSell
    ) {
      setShowReminder(
        false
      );

      return;
    }

    if (
      eligibility.nextRequiredAction ===
        "seller_access_restricted" ||
      eligibility.nextRequiredAction ===
        "seller_access_suspended"
    ) {
      setShowReminder(
        false
      );

      return;
    }

    const accountKey =
      user.email ||
      eligibility.userId;

    const storageKey =
      getReminderStorageKey(
        accountKey
      );

    const today =
      getLocalDateKey();

    const now =
      Date.now();

    let reminderState:
      ReminderState = {
        date:
          today,

        count:
          0,

        lastShownAt:
          0,
      };

    try {
      const stored =
        localStorage.getItem(
          storageKey
        );

      if (stored) {
        const parsed =
          JSON.parse(
            stored
          ) as
            Partial<ReminderState>;

        if (
          parsed.date ===
          today
        ) {
          reminderState = {
            date:
              today,

            count:
              Number(
                parsed.count
              ) ||
              0,

            lastShownAt:
              Number(
                parsed.lastShownAt
              ) ||
              0,
          };
        }
      }
    } catch {
      // Ignore invalid reminder state.
    }

    if (
      reminderState.count >=
      REMINDER_MAX_PER_DAY
    ) {
      return;
    }

    if (
      reminderState.lastShownAt >
        0 &&
      now -
        reminderState.lastShownAt <
        REMINDER_COOLDOWN_MS
    ) {
      return;
    }

    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          date:
            today,

          count:
            reminderState.count +
            1,

          lastShownAt:
            now,
        })
      );
    } catch {
      // Reminder storage failure should not break dashboard.
    }

    setShowReminder(
      true
    );
  }, [
    eligibility,
    user,
  ]);

  useEffect(() => {
    if (
      !showReminder
    ) {
      return;
    }

    const previousOverflow =
      document.body.style
        .overflow;

    document.body.style.overflow =
      "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;
    };
  }, [
    showReminder,
  ]);

  const dialog=useDialogRef<HTMLDialogElement>(null);
  const [verifyOpen,setVerifyOpen]=useState(false);
  function openCheck(e:React.MouseEvent){
    if(eligibility?.nextRequiredAction!=="verify_student_identity")return;
    e.preventDefault();setShowReminder(false);setVerifyOpen(true);
  }
  useEffect(()=>{
    if(verifyOpen)dialog.current?.showModal();
  },[verifyOpen]);
  useEffect(()=>{
    if(!loading&&eligibility?.nextRequiredAction==="verify_student_identity"&&location.hash==="#verify"){
      history.replaceState(null,"",location.pathname+location.search);setShowReminder(false);setVerifyOpen(true);
    }
  },[loading,eligibility]);
  const setupAction =
    useMemo(
      () =>
        getSetupAction(
          eligibility
            ?.nextRequiredAction ??
            "not_a_seller"
        ),
      [
        eligibility,
      ]
    );

  const progress =
    useMemo(
      () => {
        if (
          !eligibility
        ) {
          return {
            complete:
              0,

            total:
              0,

            percentage:
              0,
          };
        }

        const required =
          eligibility.requirements.filter(
            (
              requirement
            ) =>
              requirement.required
          );

        const complete =
          required.filter(
            (
              requirement
            ) =>
              requirement.complete
          ).length;

        return {
          complete,

          total:
            required.length,

          percentage:
            required.length
              ? Math.round(
                  (
                    complete /
                    required.length
                  ) *
                    100
                )
              : 0,
        };
      },
      [
        eligibility,
      ]
    );

  if (
    user?.role !==
    "vendor"
  ) {
    return (
      <PageShell
        title="Vendor dashboard"
        description="Manage your campus shop, listings, and incoming orders."
      >
        <div className="site-card max-w-md p-8 text-center">
          <h2 className="text-2xl font-bold text-slate-950">
            Seller access required
          </h2>

          <p className="mt-2 text-sm leading-6 text-slate-600">
            Sign in with a seller
            account to manage your
            shop.
          </p>

          <button
            type="button"
            onClick={() =>
              openAuth(
                "login",
                "vendor"
              )
            }
            className="mt-6 rounded-[10px] bg-accent-400 px-5 py-3 text-sm font-bold text-black"
          >
            Sign in as seller
          </button>
        </div>
      </PageShell>
    );
  }

  const canSell =
    eligibility
      ?.canSell ??
    false;

  const isRestricted =
    eligibility
      ?.nextRequiredAction ===
      "seller_access_restricted";

  const isSuspended =
    eligibility
      ?.nextRequiredAction ===
      "seller_access_suspended";

  const reminderPortal =
    mounted &&
    showReminder &&
    eligibility
      ? createPortal(
          <div
            className="fixed inset-0 z-[9999] flex min-h-[100dvh] w-screen items-center justify-center bg-black/55 px-4 py-6 backdrop-blur-[3px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="seller-setup-reminder-title"
            onMouseDown={(
              event
            ) => {
              if (
                event.target ===
                event.currentTarget
              ) {
                setShowReminder(
                  false
                );
              }
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-white/70 bg-white/95 p-6 shadow-2xl backdrop-blur-xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                    Seller setup
                  </p>

                  <h2
                    id="seller-setup-reminder-title"
                    className="mt-2 text-2xl font-black text-slate-950"
                  >
                    {
                      setupAction.title
                    }
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={()=>setShowReminder(false)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-lg text-slate-500"
                  aria-label="Close seller setup reminder"
                >
                  ×
                </button>
              </div>

              <p className="mt-3 text-sm leading-6 text-slate-600">
                {
                  setupAction.description
                }
              </p>

              <div className="mt-5 rounded-xl bg-slate-50 p-4">
                <div className="flex justify-between gap-4 text-xs font-semibold text-slate-600">
                  <span>
                    Setup progress
                  </span>

                  <span>
                    {
                      progress.complete
                    }
                    /
                    {
                      progress.total
                    }
                  </span>
                </div>

                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-accent-400"
                    style={{
                      width:
                        `${progress.percentage}%`,
                    }}
                  />
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <Link
                  href={
                    setupAction.href
                  }
                  onClick={e=>{setShowReminder(false);openCheck(e)}}
                  className="rounded-[10px] bg-accent-400 px-4 py-3 text-center text-sm font-bold text-black"
                >
                  {
                    setupAction.buttonLabel
                  }
                </Link>

                <button
                  type="button"
                  onClick={()=>setShowReminder(false)}
                  className="rounded-[10px] border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700"
                >
                  Not now
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {
        reminderPortal
      }

      {verifyOpen&&<dialog ref={dialog} aria-labelledby="student-check-heading" className="m-auto w-[94vw] max-w-xl rounded-2xl border-0 bg-white p-0 text-stone-900 shadow-xl backdrop:bg-black/50" style={{maxHeight:"88dvh",overscrollBehavior:"contain"}} onClose={()=>{setVerifyOpen(false);setCheckVersion(v=>v+1)}}>
        <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4"><div><p className="text-xs font-bold uppercase tracking-wider text-[#7c3851]">Seller setup</p><h2 id="student-check-heading" className="text-lg font-extrabold">Verify your student identity</h2></div><button type="button" className="rounded-lg border px-3 py-2 text-sm font-bold" onClick={()=>dialog.current?.close()}>Close</button></header>
        <div className="p-4"><AccountPanel verificationOnly/></div></dialog>}
      <PageShell
        title={user.businessName || user.name}
        description="Seller dashboard"
        actions={<Link className="cm-settings" aria-label="Shop settings and logo" href="/vendor/settings"><Icon name="gear"/></Link>}
      >
        {error && <p role="alert" className="mb-3 text-sm font-bold text-red-600">{error}</p>}
        <section className="cm-sales">
          <div><span>Completed sales</span>{canSell&&!loading&&<small>Shop active</small>}</div>
          <strong>{loading||error?"—":formatNaira(stats.revenue)}</strong>
          <p>{loading||error?"Checking orders…":stats.orderCount+" orders · "+stats.itemCount+" items ordered"}</p>
        </section>
        <div className="cm-actions">
          <Link onClick={openCheck} href={canSell?"/vendor/add-listing":setupAction.href}><Icon name="plus"/>{canSell?"Add product":setupAction.buttonLabel}</Link>
          <Link href={"/seller/"+user.id}><Icon name="bag"/>View shop</Link><Link href="/community">Service bookings</Link>
        </div>
        {!loading &&
        eligibility &&
        !canSell ? (
          <section
            className={`mb-5 rounded-xl border p-4 sm:p-5 ${
              isRestricted ||
              isSuspended
                ? "border-red-200 bg-red-50"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p
                  className={`text-[10px] font-black uppercase tracking-[0.18em] ${
                    isRestricted ||
                    isSuspended
                      ? "text-red-700"
                      : "text-amber-700"
                  }`}
                >
                  Seller access
                </p>

                <h2
                  className={`mt-1.5 text-lg font-black ${
                    isRestricted ||
                    isSuspended
                      ? "text-red-950"
                      : "text-amber-950"
                  }`}
                >
                  {
                    setupAction.title
                  }
                </h2>

                <p
                  className={`mt-1 text-sm leading-6 ${
                    isRestricted ||
                    isSuspended
                      ? "text-red-800"
                      : "text-amber-800"
                  }`}
                >
                  {
                    eligibility.message
                  }
                </p>
              </div>

              <Link onClick={openCheck}
                href={
                  setupAction.href
                }
                className="shrink-0 rounded-[10px] bg-white px-4 py-2.5 text-center text-xs font-black text-slate-800 shadow-sm"
              >
                {
                  setupAction.buttonLabel
                }
              </Link>
            </div>

            {!isRestricted &&
            !isSuspended ? (
              <div className="mt-4">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                  <span>
                    Setup
                  </span>

                  <span>
                    {
                      progress.complete
                    }
                    /
                    {
                      progress.total
                    }
                  </span>
                </div>

                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-accent-400"
                    style={{
                      width:
                        `${progress.percentage}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="cm-tools">
          <Link href="/vendor/orders"><Icon name="box"/><span>Orders<small>{loading||error?"Review orders":stats.pendingOrderCount?stats.pendingOrderCount+" awaiting confirmation":"No orders awaiting confirmation"}</small></span><Icon name="next"/></Link>
          <Link href="/vendor/listings"><Icon name="bag"/><span>Listings<small>{loading||error?"Manage products":stats.listingCount+" total"}</small></span><Icon name="next"/></Link>
          <Link href="/vendor/pickup-points"><Icon name="pin"/><span>Pickup points<small>Manage where buyers meet you</small></span><Icon name="next"/></Link>
        </section>
      </PageShell>
    </>
  );
}