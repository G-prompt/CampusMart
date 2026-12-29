import {live} from "../services/mode";
import {snapshot,tester} from "../services/testOrders";
import type { Response } from "express";
import { prisma } from "../lib/prisma";
import type { AuthenticatedRequest } from "../middleware/auth.middleware";
export async function checkoutWallet(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ success:false, message:"Authentication required." });
  try {
    const {availableBalance,sandbox}=await snapshot(req.user.id);
    return res.json({ success:true, balance:availableBalance,live:live(),sandbox,currency:"NGN", fee:100,topUpAvailable:sandbox});
  } catch (error) {
    console.error("Checkout wallet:", error);
    return res.status(500).json({ success:false, message:"Wallet balance unavailable." });
  }
}
