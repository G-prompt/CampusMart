import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";

import {
  getMe,
  login,
  register,
  updateStudentDetails,
} from "../controllers/auth.controller";

import {
  updateAccountProfile,
} from "../controllers/accountProfile.controller";

import {
  changeAccountPassword,
} from "../controllers/password.controller";

import {
  requireAuth,
} from "../middleware/auth.middleware";

const router = Router();
import recoveryRoutes from "./recovery.routes";
router.use(recoveryRoutes);

/*
 * =======================================================
 * REGISTRATION PHONE REQUIREMENT
 * =======================================================
 */

const requireRegistrationPhone = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const phone = req.body?.phone;

  if (
    typeof phone !== "string" ||
    phone.trim().length === 0
  ) {
    res.status(400).json({
      success: false,
      code: "PHONE_REQUIRED",
      message:
        "Phone number is required to create a CampusMart account.",
    });

    return;
  }

  next();
};

/*
 * PUBLIC AUTHENTICATION
 */

router.post(
  "/register",
  requireRegistrationPhone,
  register
);

router.post(
  "/login",
  login
);

/*
 * CURRENT USER
 */

router.get(
  "/me",
  requireAuth,
  getMe
);

/*
 * ACCOUNT PROFILE
 */

import { productImageUpload } from "../middleware/upload.middleware";
router.patch(
  "/profile",
  requireAuth,
  (req,res,next)=>productImageUpload.single("avatar")(req,res,e=>{if(e)res.status(400).json({message:"Use a photo up to 5 MB."});else next()}),
  updateAccountProfile
);

/*
 * CHANGE PASSWORD
 */

router.patch(
  "/change-password",
  requireAuth,
  changeAccountPassword
);

/*
 * STUDENT IDENTITY
 */

router.patch(
  "/student-details",
  requireAuth,
  updateStudentDetails
);

export default router;