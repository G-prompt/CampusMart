import { invitation } from "../services/adminInvites";
import { Router } from "express";

import { prisma } from "../lib/prisma";
import {
  requireAdmin,
  requireAdminRole,
  type AuthenticatedAdminRequest,
} from "../middleware/adminAuth.middleware";
import { modules } from "../services/adminGrants";
const router = Router();
// Irreversible login removal. Keep the actor id and name for existing audit references.
const removed = "!removed";
const retained = { passwordHash: { not: removed } };
const select = {
  updatedAt: true,
  inviteExpiresAt: true,
  id: true,
  name: true,
  email: true,
  active: true,
  grants: true,
  role: true,
  scoped: true,
};
router.use(requireAdmin, requireAdminRole("super_admin"));
async function ownerId(){
  // Ownership is provisioned out of band. Missing configuration grants nobody this ability.
  try {
    const [row]=await prisma.$queryRaw<{id:string}[]>`SELECT id FROM cm_control.owner WHERE singleton=true`;
    return row?.id || null;
  } catch {return null}
}
router.get("/", async (req:AuthenticatedAdminRequest,res)=>{
  const owner=await ownerId();
  return res.set("Cache-Control","no-store").json({
    success:true,modules,ownerId:owner,canManageRoles:!!owner&&req.admin?.id===owner,
    admins:await prisma.admin.findMany({where:retained,select,orderBy:{name:"asc"}})
  });
});
router.post("/role",async(req:AuthenticatedAdminRequest,res)=>{
  const actor=req.admin;
  if(!actor||actor.role!=="super_admin"||actor.id!==await ownerId())
    return res.status(403).json({message:"Only the permanent owner can change Super Admin access."});
  const {id,email,confirm,reason,updatedAt}=req.body||{};
  if(typeof id!=="string"||!id||actor.id===id||typeof email!=="string"||typeof updatedAt!=="string"||
    typeof reason!=="string"||reason.trim().length<5||reason.length>500||!["PROMOTE","REVOKE"].includes(confirm))
    return res.status(400).json({message:"Check the account, email and audit reason."});
  const grant=confirm==="PROMOTE";
  try{
    await prisma.$transaction(async tx=>{
      const [valid]=await tx.$queryRaw<{id:string}[]>`SELECT a.id FROM public."Admin" a JOIN cm_control.owner o ON o.id=a.id WHERE a.active AND a.role::text='super_admin' AND a.id=${actor.id} FOR UPDATE OF a`;
      if(!valid)throw Error();
      const before=await tx.admin.findUnique({where:{id,...retained},select});
      if(!before||before.role!==(grant?"technical_admin":"super_admin")||before.inviteExpiresAt||!before.active||
        before.updatedAt.toISOString()!==updatedAt||before.email.toLowerCase()!==email.trim().toLowerCase())throw Error();
      const changed=await tx.admin.updateMany({where:{id,...retained,active:true,role:before.role,updatedAt:before.updatedAt,inviteDigest:null,inviteExpiresAt:null},
        data:{role:grant?"super_admin":"technical_admin",active:grant,scoped:!grant,grants:[]}});
      if(changed.count!==1)throw Error();
      await tx.adminAuditLog.create({data:{actorAdminId:actor.id,targetType:"Admin",targetId:id,action:grant?"grant_super_admin":"revoke_super_admin",reason:reason.trim(),beforeState:JSON.stringify(before),afterState:JSON.stringify({role:grant?"super_admin":"technical_admin",active:grant})}});
    });
    return res.json({success:true});
  }catch{return res.status(409).json({message:"Role unchanged. Refresh and confirm the account is active and the email matches."})}
});
router.post("/remove", async (req: AuthenticatedAdminRequest, res) => {
  const actor = req.admin;
  if (!actor || actor.role !== "super_admin")
    return res.status(403).json({ message: "Super Admin required." });
  const { id, email, reason, updatedAt, confirm } = req.body || {};
  if (id === actor.id)
    return res.status(403).json({ message: "You cannot remove yourself." });
  if (
    typeof id !== "string" ||
    !id ||
    typeof email !== "string" ||
    typeof updatedAt !== "string" ||
    confirm !== "REMOVE" ||
    typeof reason !== "string" ||
    reason.trim().length < 5 ||
    reason.length > 500
  )
    return res
      .status(400)
      .json({
        message: "Confirm the email and give a reason of 5 to 500 characters.",
      });
  try {
    const done = await prisma.$transaction(async (tx) => {
      const before = await tx.admin.findUnique({
        where: { id, ...retained },
        select,
      });
      if (
        !before ||
        before.role === "super_admin" ||
        before.email.toLowerCase() !== email.trim().toLowerCase() ||
        before.updatedAt.toISOString() !== updatedAt
      )
        return false;
      const change = await tx.admin.updateMany({
        where: {
          id,
          ...retained,
          role: { not: "super_admin" },
          updatedAt: before.updatedAt,
          email: before.email,
          inviteExpiresAt: before.inviteExpiresAt,
          active: before.active,
        },
        data: {
          active: false,
          grants: [],
          scoped: true,
          role: "technical_admin",
          inviteDigest: null,
          inviteExpiresAt: null,
          passwordHash: removed,
          email: "removed-" + before.id + "@deleted.invalid",
        },
      });
      if (change.count !== 1) return false;
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: actor.id,
          targetType: "Admin",
          targetId: id,
          action: before.inviteExpiresAt
            ? "delete_staff_invitation"
            : "delete_staff",
          reason: reason.trim(),
          beforeState: JSON.stringify(before),
          afterState: JSON.stringify({
            removed: true,
            active: false,
            grants: [],
          }),
        },
      });
      return true;
    });
    if (!done)
      return res
        .status(409)
        .json({
          message:
            "Account changed or protected. Refresh and review your selection.",
        });
    return res.json({ success: true });
  } catch {
    return res
      .status(500)
      .json({
        message:
          "Could not complete removal. Refresh the staff list before retrying.",
      });
  }
});
router.post("/", async (req: AuthenticatedAdminRequest, res) => {
  const { id, active, grants, action } = req.body || {};
  const name = String(req.body?.name || "").trim(),
    email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
  if (id !== undefined && (typeof id !== "string" || !id))
    return res.status(400).json({ message: "Invalid account." });
  if (req.body?.password !== undefined)
    return res
      .status(400)
      .json({ message: "Refresh the page. Passwords are set by invitees." });
  const inviting = !id || action === "resend",
    cancel = action === "cancel";
  if (
    !id &&
    (action ||
      !name ||
      name.length > 100 ||
      email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
  )
    return res
      .status(400)
      .json({ message: "Enter a name and one valid work email." });
  if (
    !cancel &&
    (!Array.isArray(grants) ||
      !grants.every((g) => modules.includes(g)) ||
      ((inviting || active) && !grants.length) ||
      (!inviting && typeof active !== "boolean"))
  )
    return res.status(400).json({ message: "Select the allowed sections." });
  if(!id){
    const existing=await prisma.admin.findFirst({where:{email:{equals:email,mode:"insensitive"},...retained},select:{inviteExpiresAt:true}});
    if(existing)return res.status(409).json({message:existing.inviteExpiresAt?"This admin already has an invitation. Select the account to resend it.":"Admin login already exists. Select the account to manage its access."});
  }
  const mail = inviting ? invitation() : null;
  if (inviting && !mail)
    return res.status(503).json({
      message:
        "Configure ADMIN_INVITE_ORIGIN, RESEND_API_KEY and ADMIN_INVITE_FROM on the backend.",
    });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const before = id
        ? await tx.admin.findUnique({ where: { id, ...retained }, select })
        : null;
      if (
        id &&
        (!before ||
          before.role === "super_admin" ||
          id === req.admin!.id ||
          Boolean(before.inviteExpiresAt) !== (inviting || cancel))
      )
        throw Error();
      const permissions = cancel
        ? {}
        : { grants: [...new Set<string>(grants)] };
      const data = mail
        ? mail.data
        : cancel
          ? { active: false, inviteDigest: null, inviteExpiresAt: new Date(0) }
          : { active };
      const staff = before
        ? await tx.admin.update({
            where: {
              id: before.id,
              ...retained,
              role: { not: "super_admin" },
              inviteExpiresAt: before.inviteExpiresAt,
            },
            data: {
              ...permissions,
              ...data,
              scoped: true,
              role: "technical_admin",
            },
            select,
          })
        : await tx.admin.create({
            data: {
              name,
              email,
              ...permissions,
              ...mail!.data,
              scoped: true,
              passwordHash: "!pending",
              role: "technical_admin",
              createdByAdminId: req.admin!.id,
            },
            select,
          });
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: req.admin!.id,
          targetType: "Admin",
          targetId: staff.id,
          action: cancel
            ? "cancel_invite"
            : inviting
              ? id
                ? "resend_invite"
                : "invite_staff"
              : "edit_staff",
          beforeState: JSON.stringify(before),
          afterState: JSON.stringify(staff),
        },
      });
      return staff;
    });
    if (mail) {
      try {
        await mail.send(result.email);
      } catch {
        await prisma.admin.updateMany({
          where: { id: result.id, inviteDigest: mail.data.inviteDigest },
          data: { inviteDigest: null, inviteExpiresAt: new Date(0) },
        });
        return res.status(502).json({
          message:
            "Email delivery failed. The account is inactive. Check Resend and choose Resend invitation.",
        });
      }
    }
    return res.json({ success: true });
  } catch {
    return res.status(409).json({
      message:
        "Cannot update this account. Check for an existing email or refresh the staff list.",
    });
  }
});
export default router;
