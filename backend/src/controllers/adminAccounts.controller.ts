import type { Response } from "express";
import { Prisma, StudentVerificationStatus, UserRole, VendorAccessStatus } from "../generated/prisma/client";
import type { AuthenticatedAdminRequest } from "../middleware/adminAuth.middleware";
import { prisma } from "../lib/prisma";

const pageSize = 20;
const verificationStates = new Set<string>(Object.values(StudentVerificationStatus));
const vendorAccessStates = new Set<string>(Object.values(VendorAccessStatus));

function parsePage(raw: unknown): number | null {
  if (raw === undefined) return 1;
  if (typeof raw !== "string" || !/^[1-9]\d{0,4}$/.test(raw)) return null;
  return Number(raw);
}

function optionalParam(raw: unknown, allowed: Set<string>): string | null {
  if (raw === undefined || raw === "") return "";
  return typeof raw === "string" && allowed.has(raw) ? raw : null;
}

function searchParam(raw: unknown): string | null {
  if (raw === undefined) return "";
  if (typeof raw !== "string" || raw.length > 80) return null;
  return raw.trim();
}

const accountFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  studentVerificationStatus: true,
  accountFlaggedAt: true,
  accountSuspendedAt: true,
  university: { select: { id: true, shortName: true, name: true } },
  fallbackUniversityName: true,
  vendorProfile: {
    select: {
      businessName: true,
      verified: true,
      accessStatus: true,
      vendorVerificationStatus: true,
    },
  },
  _count: {
    select: {
      products: true,
      buyerOrders: true,
      vendorOrderItems: true,
    },
  },
} satisfies Prisma.UserSelect;

/**
 * Super Admin only. Read-only directory of customer and seller accounts.
 * This endpoint intentionally excludes phone, matric, financial balances,
 * password hashes, verification evidence, and other private documents.
 */
export async function listAdminAccounts(req: AuthenticatedAdminRequest, res: Response) {
  const directory = String(req.params.directory || "");
  if (directory !== "users" && directory !== "vendors") {
    return res.status(404).json({ success: false, message: "Unknown account directory." });
  }

  const page = parsePage(req.query.page);
  const search = searchParam(req.query.search);
  const verification = optionalParam(req.query.verification, verificationStates);
  const access = optionalParam(req.query.access, vendorAccessStates);
  const role = optionalParam(req.query.role, new Set([UserRole.client, UserRole.vendor]));
  const account = optionalParam(req.query.account, new Set(["flagged", "suspended", "normal"]));

  if (page === null || search === null || verification === null || access === null || role === null || account === null) {
    return res.status(400).json({ success: false, message: "Invalid account directory filters." });
  }
  if (directory === "users" && access) {
    return res.status(400).json({ success: false, message: "Seller access filter is not available here." });
  }
  if (directory === "vendors" && role) {
    return res.status(400).json({ success: false, message: "Role filter is not available here." });
  }

  const where: Prisma.UserWhereInput = {
    ...(directory === "vendors" ? { role: UserRole.vendor } : role ? { role: role as UserRole } : {}),
    ...(verification ? { studentVerificationStatus: verification as StudentVerificationStatus } : {}),
    ...(access ? { vendorProfile: { is: { accessStatus: access as VendorAccessStatus } } } : {}),
    ...(account === "flagged" ? { accountFlaggedAt: { not: null } } : {}),
    ...(account === "suspended" ? { accountSuspendedAt: { not: null } } : {}),
    ...(account === "normal" ? { accountSuspendedAt: null, accountFlaggedAt: null } : {}),
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { vendorProfile: { is: { businessName: { contains: search, mode: "insensitive" } } } },
      ],
    } : {}),
  };

  try {
    const [total, accounts, totalAccounts, totalSellers, flaggedAccounts, suspendedAccounts, sellersPendingReview] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: accountFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.user.count(),
      prisma.user.count({ where: { role: UserRole.vendor } }),
      prisma.user.count({ where: { accountFlaggedAt: { not: null } } }),
      prisma.user.count({ where: { accountSuspendedAt: { not: null } } }),
      prisma.vendorProfile.count({ where: { accessStatus: VendorAccessStatus.pending_review } }),
    ]);

    return res.json({
      success: true,
      directory,
      accounts,
      pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
      overview: { totalAccounts, totalSellers, flaggedAccounts, suspendedAccounts, sellersPendingReview },
    });
  } catch (error) {
    console.error("Admin account directory error:", error);
    return res.status(500).json({ success: false, message: "Unable to load account directory." });
  }
}
