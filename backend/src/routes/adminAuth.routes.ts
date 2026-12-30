import { acceptInvite } from "../services/adminInvites";
import { Router } from "express";

import {
  adminLogin,
  getCurrentAdmin,
} from "../controllers/adminAuth.controller";

import { requireAdmin } from "../middleware/adminAuth.middleware";

const router = Router();

router.post("/login", adminLogin);

router.get("/me", requireAdmin, getCurrentAdmin);

router.post("/accept-invite", acceptInvite);
export default router;
