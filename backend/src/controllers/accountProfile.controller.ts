import type { Response } from "express";

import { prisma } from "../lib/prisma";
import { normalizeSignupPhone } from "../lib/phone";

import type { AuthenticatedRequest } from "../middleware/auth.middleware";

import { getMe } from "./auth.controller";

/**
 * Update ordinary account details.
 *
 * University identity, student verification, account roles,
 * seller permissions and passwords cannot be modified here.
 */
export async function updateAccountProfile(
  req: AuthenticatedRequest,
  res: Response,
) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  try {
    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_PROFILE_DATA",
        message: "Invalid profile information.",
      });
    }

    const changes: {
      name?: string;
      phone?: string;
      avatarUrl?: string;
    } = {};

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      if (typeof body.name !== "string") {
        return res.status(400).json({
          success: false,
          code: "INVALID_NAME",
          message: "Enter a valid full name.",
        });
      }

      const name = body.name.trim();

      if (name.length < 2 || name.length > 120) {
        return res.status(400).json({
          success: false,
          code: "INVALID_NAME",
          message: "Your full name must contain between 2 and 120 characters.",
        });
      }

      changes.name = name;
    }

    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
      if (typeof body.phone !== "string") {
        return res.status(400).json({
          success: false,
          code: "INVALID_PHONE",
          message: "Enter a valid phone number.",
        });
      }

      const phone = normalizeSignupPhone(body.phone);

      if (!phone) {
        return res.status(400).json({
          success: false,
          code: "INVALID_PHONE",
          message:
            "Enter a valid Nigerian phone number using 10 digits after +234.",
        });
      }

      changes.phone = phone;
    }

    const id = req.user.id;
    const current = await prisma.user.findUnique({
      where: { id },
      include: { vendorProfile: true },
    });
    if (!current) return res.status(404).json({ message: "Account missing." });
    if (changes.name === current.name) delete changes.name;
    const shop: Record<string, string> = {};
    for (const [key, max] of [
      ["businessName", 100],
      ["businessDescription", 1000],
      ["pickupLocation", 120],
    ] as const) {
      if (!(key in body)) continue;
      const val = typeof body[key] === "string" ? body[key].trim() : "";
      if (val === current.vendorProfile?.[key]) continue;
      if (val.length < 2 || val.length > max)
        return res
          .status(400)
          .json({ message: "Check " + key + " (2–" + max + " characters)." });
      shop[key] = val;
    }
    if (req.file) {
      try {
        changes.avatarUrl = (
          await (
            await import("../lib/cloudinary")
          ).uploadProductImage(req.file.buffer)
        ).url;
      } catch {
        return res
          .status(422)
          .json({
            message:
              "Could not store your photo. Try a smaller JPG, PNG or WebP or contact support.",
          });
      }
    }
    const locked = new Error(
      "Verified details are locked. Contact support to correct them.",
    );
    try {
      await prisma.$transaction(async (tx) => {
        if (Object.keys(changes).length) {
          const changed = await tx.user.updateMany({
            where: {
              id,
              ...(changes.name
                ? { studentVerificationStatus: { not: "verified" as const } }
                : {}),
            },
            data: changes,
          });
          if (!changed.count) throw locked;
        }
        if (Object.keys(shop).length) {
          const changed = await tx.vendorProfile.updateMany({
            where: {
              userId: id,
              verified: false,
              vendorVerificationStatus: { not: "verified" },
            },
            data: shop,
          });
          if (!changed.count) throw locked;
        }
      });
    } catch (e) {
      if (e === locked)
        return res.status(403).json({ message: locked.message });
      throw e;
    }
    // Return the same authoritative account shape as
    // login and GET /api/auth/me.
    return await getMe(req, res);
  } catch (error) {
    console.error("Update account profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save your profile.",
    });
  }
}
