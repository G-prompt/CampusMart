"use client";

import {WhatsAppChoice} from "./BetaAlerts";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { useAuth } from "./AuthContext";
import { toNigeriaE164 } from "@/lib/phone";
import Link from "next/link";

import VerificationAppealFlow, {
  type VerificationAppeal,
  type VerificationAppealStatus,
} from "./VerificationAppealFlow";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const PREFS_KEY = "campusmart-account-preferences";

type StudentVerificationStatus =
  "not_started" | "pending" | "verified" | "failed";

type VendorAccessStatus =
  "active" | "pending_review" | "restricted" | "suspended";

type VendorVerificationStatus =
  "not_started" | "pending" | "verified" | "rejected";

type BackendVendorProfile = {
  id: string;
  businessName: string;
  businessDescription: string;
  pickupLocation: string;
  verified: boolean;
  accessStatus: VendorAccessStatus;
  vendorVerificationStatus: VendorVerificationStatus;
  verificationSubmittedAt?: string | null;
  vendorVerifiedAt?: string | null;
};

type BackendUser = {
  id: string;
  name: string;
  email: string;
  role: "client" | "vendor";
  campus?: string | null;
  phone?: string | null;
  bio?: string | null;
  universityId?: string | null;

  university?: {
    id: string;
    name: string;
    shortName: string;
    state: string;
    city: string;
    studentVerificationEnabled: boolean;
    verificationMethod: "none" | "manual" | "database" | "api";
  } | null;

  matricNumber?: string | null;
  studentVerificationStatus?: StudentVerificationStatus;
  studentVerificationSource?: string | null;
  studentVerifiedAt?: string | null;

  fallbackUniversityName?: string | null;
  fallbackState?: string | null;
  fallbackCity?: string | null;

  vendorProfile?: BackendVendorProfile | null;
  createdAt?: string | null;
};

function nationalPhoneDigits(value: string): string {
  let digits = value.replace(/\D/g, "");

  if (digits.startsWith("234")) {
    digits = digits.slice(3);
  }

  digits = digits.replace(/^0+/, "");

  return digits.slice(0, 10);
}

function statusClass(
  status:
    | StudentVerificationStatus
    | VendorAccessStatus
    | VendorVerificationStatus
    | VerificationAppealStatus
    | null
    | undefined,
) {
  switch (status) {
    case "verified":
    case "active":
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";

    case "pending":
    case "pending_review":
    case "under_review":
      return "border-amber-200 bg-amber-50 text-amber-800";

    case "more_information_required":
      return "border-orange-200 bg-orange-50 text-orange-800";

    case "failed":
    case "rejected":
    case "restricted":
    case "suspended":
      return "border-red-200 bg-red-50 text-red-700";

    default:
      return "border-slate-200 bg-slate-100 text-slate-700";
  }
}

function statusLabel(
  status:
    | StudentVerificationStatus
    | VendorAccessStatus
    | VendorVerificationStatus
    | VerificationAppealStatus
    | null
    | undefined,
) {
  switch (status) {
    case "not_started":
      return "Not started";
    case "draft":
      return "Draft";
    case "pending":
      return "Pending";
    case "verified":
      return "Verified";
    case "failed":
      return "Failed";
    case "active":
      return "Active";
    case "pending_review":
      return "Pending review";
    case "restricted":
      return "Restricted";
    case "suspended":
      return "Suspended";
    case "under_review":
      return "Under review";
    case "more_information_required":
      return "More information required";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
    default:
      return "Not available";
  }
}

function appealReasonLabel(reason: VerificationAppeal["reason"]) {
  switch (reason) {
    case "record_not_found":
      return "Student record could not be found";
    case "university_system_unavailable":
      return "University verification system unavailable";
    case "recent_admission_or_transfer":
      return "Recent admission or transfer";
    case "integration_error":
      return "Verification system problem";
    case "university_not_supported":
      return "University is not currently supported";
    case "other":
      return "Other verification issue";
    default:
      return "Verification issue";
  }
}

function formatDate(value: string | null | undefined) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function AccountPanel({
  verificationOnly = false,
  title = "Profile",
  description = "Manage your CampusMart account details and preferences.",
}: {
  verificationOnly?: boolean;
  title?: string;
  description?: string;
}) {
  const {
    user,
    updateProfile,
    refreshSession,
    changePassword,
    logout,
    openAuth,
  } = useAuth();

  const router = useRouter();

  const [backendUser, setBackendUser] = useState<BackendUser | null>(null);

  const [currentAppeal, setCurrentAppeal] = useState<VerificationAppeal | null>(
    null,
  );

  const [latestRejectedAppeal, setLatestRejectedAppeal] =
    useState<VerificationAppeal | null>(null);

  const [accountLoading, setAccountLoading] = useState(true);

  const [accountError, setAccountError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [name, setName] = useState(user?.name ?? "");

  const [phoneDigits, setPhoneDigits] = useState(
    nationalPhoneDigits(user?.phone ?? ""),
  );

  const [phoneError, setPhoneError] = useState("");

  const [emailUpdates, setEmailUpdates] = useState(true);
  const [orderAlerts, setOrderAlerts] = useState(true);

  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, showPhoto] = useState("");
  useEffect(() => {
    if (!photo) {
      showPhoto("");
      return;
    }
    const url = URL.createObjectURL(photo);
    showPhoto(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveWarning, setSaveWarning] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState(false);

  /*
   * =====================================================
   * LOAD ACCOUNT AND VERIFICATION
   * =====================================================
   */

  const userId = user?.id;

  useEffect(() => {
    if (!userId) {
      setBackendUser(null);
      setCurrentAppeal(null);
      setLatestRejectedAppeal(null);
      setAccountLoading(false);
      return;
    }

    let cancelled = false;

    const loadAccount = async () => {
      setAccountLoading(true);
      setAccountError("");

      const token = localStorage.getItem("campusmart-token");

      if (!token) {
        setAccountError("Please sign in again.");
        setAccountLoading(false);
        return;
      }

      try {
        const headers = {
          Authorization: `Bearer ${token}`,
        };

        const [accountResponse, appealResponse, historyResponse] =
          await Promise.all([
            fetch(`${API_URL}/api/auth/me`, {
              headers,
              cache: "no-store",
            }),
            fetch(`${API_URL}/api/verification/appeals/current`, {
              headers,
              cache: "no-store",
            }),
            fetch(`${API_URL}/api/verification/appeals`, {
              headers,
              cache: "no-store",
            }),
          ]);

        const [accountData, appealData, historyData] = await Promise.all([
          accountResponse.json(),
          appealResponse.json(),
          historyResponse.json(),
        ]);

        if (!accountResponse.ok || !accountData.success) {
          throw new Error(accountData.message || "Unable to load account.");
        }

        if (cancelled) return;

        setBackendUser(accountData.user);

        if (appealResponse.ok && appealData.success) {
          setCurrentAppeal(appealData.appeal ?? null);
        } else {
          setCurrentAppeal(null);
        }

        if (
          historyResponse.ok &&
          historyData.success &&
          Array.isArray(historyData.appeals)
        ) {
          const rejectedAppeal =
            (historyData.appeals as VerificationAppeal[]).find(
              (appeal) => appeal.status === "rejected",
            ) ?? null;

          setLatestRejectedAppeal(rejectedAppeal);
        } else {
          setLatestRejectedAppeal(null);
        }
      } catch (error) {
        console.error("Account load failed:", error);

        if (!cancelled) {
          setAccountError(
            error instanceof Error
              ? error.message
              : "Unable to load the latest account information.",
          );
        }
      } finally {
        if (!cancelled) {
          setAccountLoading(false);
        }
      }
    };

    void loadAccount();

    return () => {
      cancelled = true;
    };
  }, [userId, refreshVersion]);

  /*
   * =====================================================
   * POPULATE EDITABLE ACCOUNT FIELDS
   * =====================================================
   */

  useEffect(() => {
    if (!user) return;

    setName(backendUser?.name ?? user.name);

    setPhoneDigits(nationalPhoneDigits(backendUser?.phone ?? user.phone ?? ""));
  }, [
    user?.id,
    user?.name,
    user?.phone,
    backendUser?.id,
    backendUser?.name,
    backendUser?.phone,
  ]);

  /*
   * =====================================================
   * LOCAL PREFERENCES
   * =====================================================
   */

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as {
        emailUpdates?: boolean;
        orderAlerts?: boolean;
      };

      setEmailUpdates(stored.emailUpdates ?? true);
      setOrderAlerts(stored.orderAlerts ?? true);
    } catch {
      setEmailUpdates(true);
      setOrderAlerts(true);
    }
  }, []);

  /*
   * =====================================================
   * SAVE NAME AND PHONE
   * =====================================================
   */

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (saving) return;

    setSaved(false);
    setSaveError("");
    setSaveWarning("");
    setPhoneError("");

    const cleanName = name.trim();

    if (cleanName.length < 2 || cleanName.length > 120) {
      setSaveError("Your full name must contain between 2 and 120 characters.");
      return;
    }

    const normalizedPhone = toNigeriaE164(`+234${phoneDigits}`);

    if (phoneDigits && !normalizedPhone) {
      event.currentTarget.querySelector("details")?.setAttribute("open", "");
      setPhoneError(
        "Enter a valid Nigerian mobile number: 10 digits after +234.",
      );
      return;
    }

    const token = localStorage.getItem("campusmart-token");

    if (!token) {
      setSaveError("Your session has expired. Please sign in again.");
      return;
    }

    setSaving(true);

    try {
      const form = new FormData(event.currentTarget);
      if (!studentVerified) form.set("name", cleanName);
      if (normalizedPhone) form.set("phone", normalizedPhone);
      if (photo) form.set("avatar", photo);
      const response = await fetch(`${API_URL}/api/auth/profile`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success || !data?.user) {
        throw new Error(data?.message || "Unable to save profile.");
      }

      setBackendUser(data.user as BackendUser);
      setPhoto(null);

      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          emailUpdates,
          orderAlerts,
        }),
      );

      const sessionResult = await refreshSession();

      if (!sessionResult.success) {
        updateProfile({
          name: data.user.name,
          phone: data.user.phone || undefined,
        });

        setSaveWarning(
          "Name and phone were saved, but your session could not be refreshed. Reload the page to verify your latest account details.",
        );
      }

      setDirty(false);
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Unable to save account changes.",
      );
    } finally {
      setSaving(false);
    }
  };

  /*
   * =====================================================
   * CHANGE PASSWORD
   * =====================================================
   */

  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (passwordSaving) return;

    setPasswordMessage("");
    setPasswordError(false);

    if (!currentPassword) {
      setPasswordMessage("Enter your current password.");
      setPasswordError(true);
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordMessage(
        "Use between 8 and 128 characters for your new password.",
      );
      setPasswordError(true);
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMessage("New passwords do not match.");
      setPasswordError(true);
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordMessage("Choose a password different from your current one.");
      setPasswordError(true);
      return;
    }

    setPasswordSaving(true);

    try {
      const result = await changePassword(currentPassword, newPassword);

      if (!result.success) {
        setPasswordMessage(result.message || "Unable to change password.");
        setPasswordError(true);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      /*
       * AuthContext has signed out this browser and
       * opened the login modal after backend success.
       */
      setPasswordMessage("Password updated. Sign in with your new password.");
      setPasswordError(false);
    } catch {
      setPasswordMessage("Unable to change your password. Try again.");
      setPasswordError(true);
    } finally {
      setPasswordSaving(false);
    }
  };

  /*
   * =====================================================
   * SIGNED OUT
   * =====================================================
   */

  if (!user) {
    return (
      <div className="site-card mx-auto max-w-md p-8 text-center">
        <h2 className="text-2xl font-bold text-slate-950">
          Sign in to manage your account
        </h2>

        <p className="mt-3 text-sm leading-7 text-slate-600">
          Your profile, preferences, orders, and saved listings are available
          after you sign in.
        </p>

        <button
          type="button"
          onClick={() => openAuth("login")}
          className="mt-6 rounded-[10px] bg-accent-400 px-5 py-3 text-sm font-bold text-black"
        >
          Sign in
        </button>
      </div>
    );
  }

  /*
   * =====================================================
   * ACCOUNT DISPLAY DATA
   * =====================================================
   */

  const role = backendUser?.role ?? user.role;

  const universityName =
    backendUser?.university?.name ??
    backendUser?.fallbackUniversityName ??
    user.university?.name ??
    user.fallbackUniversityName ??
    user.campus ??
    "";

  const location = backendUser?.university
    ? `${backendUser.university.city}, ${backendUser.university.state}`
    : backendUser?.fallbackCity && backendUser?.fallbackState
      ? `${backendUser.fallbackCity}, ${backendUser.fallbackState}`
      : user.fallbackCity && user.fallbackState
        ? `${user.fallbackCity}, ${user.fallbackState}`
        : "";

  const matricNumber = backendUser?.matricNumber ?? user.matricNumber ?? "";

  const studentVerificationStatus =
    backendUser?.studentVerificationStatus ??
    user.studentVerificationStatus ??
    "not_started";

  const verificationDisplayStatus:
    StudentVerificationStatus | VerificationAppealStatus =
    studentVerificationStatus === "verified"
      ? "verified"
      : (currentAppeal?.status ?? studentVerificationStatus);

  const vendorAccessStatus =
    backendUser?.vendorProfile?.accessStatus ?? user.vendorAccessStatus ?? null;

  const vendorVerificationStatus =
    backendUser?.vendorProfile?.vendorVerificationStatus ??
    user.vendorVerificationStatus ??
    null;

  const accountStatus: VendorAccessStatus =
    role === "vendor" &&
    (vendorAccessStatus === "suspended" || vendorAccessStatus === "restricted")
      ? vendorAccessStatus
      : "active";

  const memberSince =
    formatDate(backendUser?.createdAt)?.split(" ").at(-1) ?? null;

  const appealDate = formatDate(currentAppeal?.submittedAt);

  const rejectionDate = formatDate(latestRejectedAppeal?.updatedAt);

  const studentDetailsMissing =
    !backendUser?.universityId &&
    !backendUser?.fallbackUniversityName &&
    !user.universityId &&
    !user.fallbackUniversityName;

  const studentVerified = studentVerificationStatus === "verified";

  const shopLocked =
    vendorVerificationStatus === "verified" ||
    Boolean(backendUser?.vendorProfile?.verified ?? user.vendorVerified);
  const universityListed = Boolean(
    backendUser?.universityId ?? user.universityId,
  );

  const appealBeingReviewed =
    currentAppeal !== null &&
    currentAppeal.status !== "draft" &&
    currentAppeal.status !== "more_information_required";

  const showRejectionFeedback =
    !accountLoading &&
    !currentAppeal &&
    studentVerificationStatus === "failed" &&
    latestRejectedAppeal !== null;

  const currentBusinessName =
    backendUser?.vendorProfile?.businessName ?? user.businessName ?? "";

  const currentBusinessDescription =
    backendUser?.vendorProfile?.businessDescription ??
    user.businessDescription ??
    "";

  const currentPickupLocation =
    backendUser?.vendorProfile?.pickupLocation ?? user.pickupLocation ?? "";

  /*
   * =====================================================
   * PAGE
   * =====================================================
   */

  const showStudent =
    role === "vendor" ||
    studentVerified ||
    !!currentAppeal ||
    studentVerificationStatus !== "not_started";
  if(verificationOnly) return <div className="cm-prefs">
    {accountLoading?<p role="status">Checking your account…</p>:accountError?<p role="alert">{accountError}</p>:studentVerified?<p className="rounded-xl bg-emerald-50 p-4 text-emerald-900">Student identity verified. Close to refresh your seller dashboard.</p>:<>
    <p className="mb-3 text-sm text-stone-600">{universityName} · {statusLabel(studentVerificationStatus)}</p>
                <VerificationAppealFlow
                  appeal={currentAppeal}
                  universityName={universityName}
                  universityListed={universityListed}
                  studentDetailsMissing={studentDetailsMissing}
                  studentVerified={studentVerified}
                  onAppealChanged={setCurrentAppeal}
                  onSubmitted={() => setRefreshVersion((value) => value + 1)}
                />
    </>}
  </div>;
  return (
    <div className="cm-prefs">
      <div className="cm-person">
        <div className="relative overflow-hidden">
          {user.avatarUrl ? (
            <Image
              src={user.avatarUrl}
              alt=""
              fill
              sizes="64px"
              className="object-cover"
              unoptimized
            />
          ) : (
            (backendUser?.name ?? user.name).slice(0, 1).toUpperCase()
          )}
        </div>
        <div>
          <strong>{backendUser?.name ?? user.name}</strong>
          <small>{backendUser?.email ?? user.email}</small>
          <small>
            {role === "vendor" ? "Seller" : "Buyer"} ·{" "}
            {statusLabel(accountStatus)}
            {memberSince && " · Since " + memberSince}
          </small>
        </div>
      </div>
      <Link href="/wallet" className="cm-wallet-link">
        Wallet &amp; transactions
      </Link>
      {accountLoading ? (
        <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          Loading your latest verification information...
        </div>
      ) : null}

      {accountError ? (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {accountError}
        </div>
      ) : null}

      <form
        onChange={() => {
          setDirty(true);
          setSaved(false);
        }}
        onSubmit={save}
        onInvalidCapture={(e) => {
          const d =
            e.target instanceof Element ? e.target.closest("details") : null;
          if (d) d.open = true;
        }}
      >
        <details>
          <summary>Personal details</summary>
          <div className="cm-pref-body">
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">
                Full name
                <input
                  value={name}
                  readOnly={studentVerified || accountLoading} disabled={studentVerified} title={studentVerified?"Verified student name · Contact support for corrections":undefined}
                  required
                  maxLength={120}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaved(false);
                    setSaveError("");
                    setSaveWarning("");
                  }}
                  className="cm20-editable mt-2 w-full rounded-[10px] border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-black focus:bg-white"
                />
              </label>
              <div className="text-sm font-semibold text-slate-700">
                <p>Profile photo</p>
                {(preview || user.avatarUrl) && (
                  <img
                    src={preview || user.avatarUrl}
                    className="my-2 h-20 w-20 rounded-full object-cover"
                    alt="Profile preview"
                  />
                )}
                <input
                  type="file"
                  aria-label="Choose profile photo"
                  accept="image/png,image/jpeg,image/webp"
                  className="block w-full my-2 text-xs"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setSaved(false);
                    setSaveError("");
                    if (f && f.size > 5242880) {
                      setPhoto(null);
                      e.target.value = "";
                      setSaveError("Choose a photo up to 5 MB.");
                      return;
                    }
                    setPhoto(f || null);
                  }}
                />
                <small>
                  JPG, PNG or WebP · 5 MB max. Save changes to update.
                </small>
              </div>
              <div>
                <label
                  htmlFor="profile-phone"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Phone number
                </label>

                <div
                  className={`cm20-profile-phone mt-2 flex min-h-12 overflow-hidden rounded-[10px] border bg-slate-50 focus-within:bg-white ${
                    phoneError
                      ? "border-red-400"
                      : "border-slate-200 focus-within:border-black"
                  }`}
                >
                  <span className="flex shrink-0 items-center border-r border-slate-200 bg-slate-100 px-3 text-sm font-bold text-slate-800">
                    +234
                  </span>

                  <input
                    id="profile-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phoneDigits}
                    onChange={(event) => {
                      setPhoneDigits(nationalPhoneDigits(event.target.value));

                      setPhoneError("");
                      setSaveError("");
                      setSaveWarning("");
                      setSaved(false);
                    }}
                    placeholder="8031234567"
                    maxLength={15}
                    aria-invalid={Boolean(phoneError)}
                    aria-describedby="profile-phone-help"
                    className="cm20-editable min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-slate-900 outline-none"
                  />
                </div>

                <p
                  id="profile-phone-help"
                  className={`mt-1.5 text-xs ${
                    phoneError ? "text-red-600" : "text-slate-500"
                  }`}
                >
                  {phoneError ||
                    "Enter 10 digits. A leading 0 is automatically removed."}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              {studentVerified
                ? "Your verified name is locked. You can still change your photo and phone."
                : "You can edit your name until student verification."}
            </p>
          </div>
        </details>
        {role === "vendor" && (
          <details>
            <summary>Shop details</summary>
            <div className="cm-pref-body">
              {shopLocked && (
                <p className="text-sm">
                  Your shop has a Verified seller badge. Contact support to
                  change these details.
                </p>
              )}
              <label className="block text-sm font-semibold text-slate-700">
                Shop or business name
                <input
                  key={currentBusinessName}
                  defaultValue={currentBusinessName}
                  name="businessName"
                  disabled={shopLocked||studentVerified} readOnly={shopLocked||studentVerified}
                  required
                  className="mt-2 w-full disabled:cursor-not-allowed rounded-[10px] border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-600"
                />
              </label>
{(shopLocked||studentVerified)&&<a className="block py-2 text-sm font-semibold underline" href="/support">Request a shop name change</a>}

              <label className="block text-sm font-semibold text-slate-700">
                What do you sell?
                <textarea
                  rows={3}
                  key={currentBusinessDescription}
                  defaultValue={currentBusinessDescription}
                  name="businessDescription"
                  disabled={shopLocked}
                  required
                  className="mt-2 w-full disabled:cursor-not-allowed resize-y rounded-[10px] border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-600"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Usual campus pickup point
                <input
                  key={currentPickupLocation}
                  defaultValue={currentPickupLocation}
                  name="pickupLocation"
                  disabled={shopLocked}
                  required
                  className="mt-2 w-full disabled:cursor-not-allowed rounded-[10px] border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-600"
                />
              </label>
            </div>
          </details>
        )}
        <details>
          <summary>Notifications</summary>
          <WhatsAppChoice/>
          <div className="cm-pref-body">
            <p className="mt-1 text-xs text-slate-500">
              These preferences are stored in this browser.
            </p>

            <div className="mt-4 space-y-3">
              <label className="flex items-center justify-between gap-4 py-2 text-sm">
                <span>
                  <span className="block font-bold text-slate-950">
                    Email updates
                  </span>

                  <span className="mt-1 block text-slate-500">
                    Product news and account updates
                  </span>
                </span>

                <input
                  type="checkbox"
                  checked={emailUpdates}
                  onChange={(event) => {
                    setEmailUpdates(event.target.checked);
                    setSaved(false);
                  }}
                  className="h-5 w-5 accent-black"
                />
              </label>

              <label className="flex items-center justify-between gap-4 py-2 text-sm">
                <span>
                  <span className="block font-bold text-slate-950">
                    Order alerts
                  </span>

                  <span className="mt-1 block text-slate-500">
                    Updates about purchases and fulfilment
                  </span>
                </span>

                <input
                  type="checkbox"
                  checked={orderAlerts}
                  onChange={(event) => {
                    setOrderAlerts(event.target.checked);
                    setSaved(false);
                  }}
                  className="h-5 w-5 accent-black"
                />
              </label>
            </div>
          </div>
        </details>
        {saveError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
          >
            {saveError}
          </div>
        ) : null}

        {saveWarning ? (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900"
          >
            {saveWarning}
          </div>
        ) : null}

        {dirty && (
          <div className="flex items-center gap-4">
            <button
              type="submit"
              disabled={saving || accountLoading}
              className="rounded-[10px] bg-accent-400 px-5 py-3 text-sm font-bold text-black disabled:disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving..." : saved ? "Saved" : "Save changes"}
            </button>
          </div>
        )}
        {saved ? (
          <span
            role="status"
            className="text-sm font-semibold text-emerald-700"
          >
            Profile saved.
          </span>
        ) : null}
      </form>

      <details>
        <summary>Change password</summary>
        <form onSubmit={savePassword} className="cm-pref-body">
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Changing your password signs out all existing CampusMart sessions.
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                setPasswordMessage("");
              }}
              disabled={passwordSaving}
              aria-label="Current password"
              className="rounded-[10px] border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-900"
              placeholder="Current password"
            />

            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setPasswordMessage("");
              }}
              disabled={passwordSaving}
              aria-label="New password"
              className="rounded-[10px] border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-900"
              placeholder="New password"
            />

            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setPasswordMessage("");
              }}
              disabled={passwordSaving}
              aria-label="Confirm new password"
              className="rounded-[10px] border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-900"
              placeholder="Confirm password"
            />
          </div>

          {passwordMessage ? (
            <p
              role={passwordError ? "alert" : "status"}
              className={`text-sm font-semibold ${
                passwordError ? "text-red-700" : "text-emerald-700"
              }`}
            >
              {passwordMessage}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={passwordSaving}
            className="w-fit rounded-[10px] border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-50 disabled:disabled:cursor-not-allowed disabled:opacity-50"
          >
            {passwordSaving ? "Updating password..." : "Update password"}
          </button>
        </form>
      </details>
      <h2>Campus &amp; account</h2>
      {universityName && (
        <div className="cm-uni">
          <strong>{universityName}</strong>
          {location && <small>{location}</small>}
        </div>
      )}
      {showStudent && (
        <>
          <div className="cm-state">
            Student identity{" "}
            <span className={statusClass(verificationDisplayStatus)}>
              {statusLabel(verificationDisplayStatus)}
            </span>
          </div>
          {matricNumber && (
            <div className="cm-state">
              Matric number{" "}
              <strong>
                {matricNumber.length > 4
                  ? "••••" + matricNumber.slice(-4)
                  : "On file"}
              </strong>
            </div>
          )}
          {studentVerified && backendUser?.studentVerifiedAt && (
            <small>Verified {formatDate(backendUser.studentVerifiedAt)}</small>
          )}
          {showRejectionFeedback && latestRejectedAppeal ? (
            <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-red-950">
                    Student verification was not approved
                  </p>

                  <p className="mt-1 text-sm leading-6 text-red-800">
                    CampusMart could not confirm your student identity from your
                    latest verification request.
                  </p>
                </div>

                <span className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-xs font-bold text-red-700">
                  Rejected
                </span>
              </div>

              {latestRejectedAppeal.decisionReason ? (
                <div className="mt-4 rounded-xl border border-red-200 bg-white p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-red-600">
                    Reviewer feedback
                  </p>

                  <p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-red-950">
                    {latestRejectedAppeal.decisionReason}
                  </p>
                </div>
              ) : null}

              {rejectionDate ? (
                <p className="mt-3 text-xs font-semibold text-red-700">
                  Decision updated {rejectionDate}
                </p>
              ) : null}

              <p className="mt-4 text-sm leading-6 text-red-800">
                You can submit a new verification request with updated or
                clearer evidence. Review the feedback above before trying again.
              </p>
            </div>
          ) : null}

          {appealBeingReviewed && currentAppeal ? (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-amber-950">
                    Verification appeal
                  </p>

                  <p className="mt-1 text-sm font-semibold text-amber-900">
                    {appealReasonLabel(currentAppeal.reason)}
                  </p>
                </div>

                <span
                  className={`rounded-full border px-2.5 py-1 text-xs font-bold ${statusClass(
                    currentAppeal.status,
                  )}`}
                >
                  {statusLabel(currentAppeal.status)}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-sm leading-6 text-amber-900">
                <p>
                  <span className="font-semibold">University:</span>{" "}
                  {currentAppeal.submittedUniversityName}
                </p>

                {currentAppeal.submittedMatricNumber ? (
                  <p>
                    <span className="font-semibold">Matric:</span>{" "}
                    {currentAppeal.submittedMatricNumber}
                  </p>
                ) : null}

                {appealDate ? (
                  <p>
                    <span className="font-semibold">Submitted:</span>{" "}
                    {appealDate}
                  </p>
                ) : null}

                <p>
                  <span className="font-semibold">Evidence:</span>{" "}
                  {currentAppeal.evidence.length}{" "}
                  {currentAppeal.evidence.length === 1 ? "file" : "files"}
                </p>
              </div>

              {currentAppeal.explanation ? (
                <p className="mt-4 rounded-lg bg-white/70 p-3 text-sm leading-6 text-amber-900">
                  {currentAppeal.explanation}
                </p>
              ) : null}

              <p className="mt-4 text-sm leading-6 text-amber-800">
                Reviews may take up to 5 working days. You do not need to submit
                another appeal while this one is open.
              </p>
            </div>
          ) : null}

          {!accountLoading && !studentVerified && (
            <details>
              <summary>Student verification</summary>
              <div className="cm-pref-body">
                <VerificationAppealFlow
                  appeal={currentAppeal}
                  universityName={universityName}
                  universityListed={universityListed}
                  studentDetailsMissing={studentDetailsMissing}
                  studentVerified={studentVerified}
                  onAppealChanged={setCurrentAppeal}
                  onSubmitted={() => setRefreshVersion((value) => value + 1)}
                />
              </div>
            </details>
          )}
        </>
      )}
      {role === "vendor" && (
        <>
          <div id="seller-access" className="cm-state scroll-mt-24">
            Seller access
            <span className={statusClass(vendorAccessStatus)}>
              {statusLabel(vendorAccessStatus)}
            </span>
          </div>
          {vendorAccessStatus === "active" && studentVerified && (
            <small>
              Your student identity is verified. No extra badge is required to
              list.
            </small>
          )}
          {(shopLocked ||
            vendorVerificationStatus === "pending" ||
            vendorVerificationStatus === "rejected") && (
            <div className="cm-state">
              Verified seller badge
              <span
                className={statusClass(
                  shopLocked ? "verified" : vendorVerificationStatus,
                )}
              >
                {statusLabel(
                  shopLocked ? "verified" : vendorVerificationStatus,
                )}
              </span>
            </div>
          )}
        </>
      )}
      <button
        type="button"
        className="cm-exit"
        onClick={() => {
          logout();
          router.push("/");
        }}
      >
        Sign out
      </button>
    </div>
  );
}

/* CampusMart 084 */
