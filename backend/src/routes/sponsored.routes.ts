import { Router, type Response } from "express";
import { prisma as p } from "../lib/prisma";
import { productImageUpload } from "../middleware/upload.middleware";
import { uploadProductImage } from "../lib/cloudinary";
import {
  requireAdmin,
  requireAdminRole,
  type AuthenticatedAdminRequest,
} from "../middleware/adminAuth.middleware";
import { getSellerEligibilityMap } from "../services/sellerEligibility.service";
import {
  requireAuth,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware";
function advertiser(link: string) {
  if (!/^https:\/\//i.test(link) || /[\s\\]/.test(link)) return false;
  try {
    const u = new URL(link);
    return !!u.hostname.includes(".") && !u.username && !u.password;
  } catch {
    return false;
  }
}
export const ads = Router(),
  publicAds = Router();
const select = {
  userId: true,
  businessName: true,
  shopLogo: true,
  adImage: true,
  promotedAt: true,
  user: {
    select: {
      campus: true,
      universityId: true,
      products: { where: { isArchived: false }, select: { id: true }, take: 1 },
    },
  },
} as const;
async function shops(q: string, admin: boolean) {
  const rows = await p.vendorProfile.findMany({
    where: q
      ? {
          businessName: { contains: q, mode: "insensitive" },
          accessStatus: "active",
        }
      : { promotedAt: { not: null } },
    select,
    orderBy: [
      { promotedAt: { sort: "desc", nulls: "last" } },
      { businessName: "asc" },
    ],
    take: q ? 40 : 100,
  });
  const eligible = await getSellerEligibilityMap(rows.map((r) => r.userId));
  return rows
    .map(({ user, ...r }) => ({
      ...r,
      campus: user.campus,
      eligible:
        !!user.products.length && eligible.get(r.userId)?.canSell === true,
    }))
    .filter((r) => admin || r.eligible)
    .map((r) => (admin ? r : { ...r, shopLogo: r.shopLogo || r.adImage }));
}
publicAds.get("/", async (_, res) =>
  res.json({ success: true, shops: await shops("", false) }),
);
async function upload(f: Express.Multer.File | undefined) {
  const b = f?.buffer;
  if (
    !b ||
    !(
      (b[0] === 255 && b[1] === 216) ||
      b.subarray(0, 4).toString("hex") === "89504e47" ||
      b.subarray(8, 12).toString() === "WEBP"
    )
  )
    throw Error();
  return (await uploadProductImage(b)).url;
}
publicAds.get("/logo", requireAuth, async (req: AuthenticatedRequest, res) =>
  res.json({
    success: true,
    shop: await p.vendorProfile.findUnique({
      where: { userId: req.user!.id },
      select: { shopLogo: true },
    }),
  }),
);
publicAds.post(
  "/logo",
  requireAuth,
  productImageUpload.single("image"),
  async (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    if (!(await p.vendorProfile.findUnique({ where: { userId } })))
      return res.sendStatus(403);
    try {
      const shopLogo = await upload(req.file);
      await p.vendorProfile.update({ where: { userId }, data: { shopLogo } });
      return res.json({ success: true, shopLogo });
    } catch {
      return res
        .status(400)
        .json({ message: "Choose a JPG, PNG or WebP under 5 MB." });
    }
  },
);
ads.use(requireAdmin, requireAdminRole("super_admin"));
publicAds.get("/banners", async (_, res) =>
  res.json({
    success: true,
    banners: await p.shopBanner.findMany({ orderBy: { slot: "asc" } }),
  }),
);
ads.get("/banners", async (_, res) =>
  res.json({
    success: true,
    banners: await p.shopBanner.findMany({ orderBy: { slot: "asc" } }),
  }),
);
ads.post(
  "/banners/:slot",
  (req, res, next) =>
    productImageUpload.single("image")(req, res, (e) => {
      if (e)
        res
          .status(400)
          .json({ message: "Use one JPG, PNG or WebP up to 5 MB." });
      else next();
    }),
  async (req: AuthenticatedAdminRequest, res) => {
    const slot = Number(req.params.slot),
      label = String(req.body?.label || "").trim(),
      href = String(req.body?.href || "").trim(),
      remove = req.body?.action === "remove";
    if (!Number.isInteger(slot) || slot < 1 || slot > 6)
      return res.sendStatus(400);
    if (
      !remove &&
      (!label ||
        label.length > 100 ||
        href.length > 400 ||
        (href &&
          !advertiser(href) &&
          !/^\/(seller\/[\w-]+|marketplace(?:\/products\/\d+)?(?:\?[^#\s\\]*)?)$/.test(
            href,
          )))
    )
      return res.status(400).json({
        message: "Add a description and a valid HTTPS website address.",
      });
    let storing = false;
    try {
      const existing = await p.shopBanner.findUnique({ where: { slot } });
      storing = true;
      const image =
        !remove && req.file ? await upload(req.file) : existing?.image;
      storing = false;
      if (!remove && !image)
        return res.status(400).json({ message: "Choose a banner image." });
      const data = { label, href, image: image || "" };
      await p.$transaction(async (tx) => {
        if (remove) await tx.shopBanner.deleteMany({ where: { slot } });
        else
          await tx.shopBanner.upsert({
            where: { slot },
            create: { slot, ...data },
            update: data,
          });
        await tx.adminAuditLog.create({
          data: {
            actorAdminId: req.admin!.id,
            action: remove ? "banner_remove" : "banner_save",
            targetType: "ShopBanner",
            targetId: String(slot),
          },
        });
      });
      return res.json({ success: true });
    } catch {
      return res
        .status(storing ? 422 : 500)
        .json({
          message: storing
            ? "Could not upload the image. Check the file and Cloudinary configuration."
            : "Could not save the placement. Check the banner migration and database permissions.",
        });
    }
  },
);
ads.get("/", async (req, res) =>
  res.json({
    success: true,
    shops: await shops(
      String(req.query.q || "")
        .trim()
        .slice(0, 100),
      true,
    ),
  }),
);
ads.post(
  "/:id",
  (req, res, next) =>
    productImageUpload.single("image")(req, res, (e) => {
      if (e)
        res
          .status(400)
          .json({ message: "Use one JPG, PNG or WebP up to 5 MB." });
      else next();
    }),
  async (req: AuthenticatedAdminRequest, res: Response) => {
    const userId = String(req.params.id),
      action = req.body?.action;
    const shop = await p.vendorProfile.findUnique({
      where: { userId },
      select,
    });
    if (!shop || !["promote", "remove"].includes(action))
      return res.sendStatus(400);
    const remove = action === "remove";
    if (
      !remove &&
      (!shop.user.products.length ||
        !(await getSellerEligibilityMap([userId])).get(userId)?.canSell)
    )
      return res.status(400).json({
        message: "Shop must have active listings and selling access.",
      });
    try {
      const image = !remove && req.file ? await upload(req.file) : shop.adImage;
      if (!remove && !image && !shop.shopLogo)
        return res
          .status(400)
          .json({ message: "Select an image for this shop." });
      await p.$transaction([
        p.vendorProfile.update({
          where: { userId },
          data: { adImage: image, promotedAt: remove ? null : new Date() },
        }),
        p.adminAuditLog.create({
          data: {
            actorAdminId: req.admin!.id,
            action: "sponsor_" + action,
            targetType: "VendorProfile",
            targetId: shop.userId,
          },
        }),
      ]);
      return res.json({ success: true });
    } catch {
      return res.status(400).json({
        message: "Cannot update the placement. Check image format and storage.",
      });
    }
  },
);
