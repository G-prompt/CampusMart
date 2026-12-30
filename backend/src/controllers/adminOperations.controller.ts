import {mode} from "../services/mode";
import type { Response } from "express";
import type { AuthenticatedAdminRequest } from "../middleware/adminAuth.middleware";
import { prisma } from "../lib/prisma";
import {
  OrderStatus, PaymentStatus, WalletEntryKind, WalletHoldStatus, Prisma,
  VerificationAppealStatus, MarketplaceCaseStatus, VendorAccessStatus,
} from "../generated/prisma/client";

const PAGE_SIZE = 20;
const orderStatuses = new Set<string>(Object.values(OrderStatus));
const paymentStatuses = new Set<string>(Object.values(PaymentStatus));
const entryKinds = new Set<string>([...Object.values(WalletEntryKind),"deposit","withdrawal_reserved","withdrawal_return"]);
const holdStatuses = new Set<string>(Object.values(WalletHoldStatus));

function queryString(raw: unknown, max = 100): string | null {
  if (raw === undefined || raw === "") return "";
  if (typeof raw !== "string" || raw.length > max) return null;
  return raw.trim();
}
function enumParam(raw: unknown, values: Set<string>): string | null {
  if (raw === undefined || raw === "") return "";
  return typeof raw === "string" && values.has(raw) ? raw : null;
}
function pageParam(raw: unknown): number | null {
  if (raw === undefined) return 1;
  if (typeof raw !== "string" || !/^[1-9]\d{0,3}$/.test(raw)) return null;
  return Number(raw);
}
function invalid(res: Response) {
  return res.status(400).json({ success: false, message: "Invalid reporting filters or page number." });
}
function failure(res: Response, error: unknown, area: string) {
  console.error(`Admin operations ${area} query failed`, error);
  return res.status(500).json({ success: false, message: "Unable to load Admin reporting data." });
}

const orderListSelect = {
  id: true,sandbox:true, status: true, paymentStatus: true, subtotal: true, fee: true,
  total: true, createdAt: true, updatedAt: true,
  buyer: { select: { id: true, name: true } },
  items: {
    select: {
      id: true, vendorId: true, productTitle: true, quantity: true,
      lineTotal: true, status: true, selectedSize: true, selectedColor: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
  vendorFulfillments: {
    select: { vendorId: true, confirmedAt: true, deliveryDueAt: true,
      readyAt: true, verifiedAt: true },
  },
  live:true, liveHolds:{select:{vendorId:true,status:true,amount:true}},testHolds:{select:{vendorId:true,status:true,amount:true}},
  walletHolds: { select: { vendorId: true, status: true, amount: true } },
} satisfies Prisma.OrderSelect;

function orderQueues(now: Date) {
 const open = {status:{notIn:[OrderStatus.cancelled,OrderStatus.completed]}};
 const late = {verifiedAt:null,deliveryDueAt:{lt:now}};
 return {
   late,open,
   handoff:{...open,vendorFulfillments:{some:late}},
   confirmation:{...open,paymentStatus:PaymentStatus.paid,createdAt:{lt:new Date(now.getTime()-86400000)},items:{some:{status:OrderStatus.pending}}}
 };
}

/** GET /api/admin/operations/orders - bounded orders plus per-seller status. */
export async function listAdminOrders(req: AuthenticatedAdminRequest, res: Response) {
  const page = pageParam(req.query.page);
  const status = enumParam(req.query.status, orderStatuses);
  const payment = enumParam(req.query.payment, paymentStatuses);
  const search = queryString(req.query.search, 80);
  if (page === null || status === null || payment === null || search === null) return invalid(res);
  const queue=req.query.queue;
  if(queue!==undefined && queue!=="handoff" && queue!=="confirmation")return invalid(res);
  const queues=orderQueues(new Date());
  const where: Prisma.OrderWhereInput = {
    ...(queue ? {AND:[queues[queue]]}:{}),
    ...(status ? { status: status as OrderStatus } : {}),
    ...(payment ? { paymentStatus: payment as PaymentStatus } : {}),
    ...(search ? { OR: [
      { id: { equals: search } },
      { buyer: { is: { name: { contains: search, mode: "insensitive" } } } },
    ] } : {}),
  };
  try {
    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({ where, select: orderListSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    return res.json({ success: true, appliedQueue:queue||"all", orders:orders.map(o=>o.sandbox?{...o,walletHolds:o.testHolds}:o.live?{...o,walletHolds:o.liveHolds}:o),
      pagination: { page, pageSize: PAGE_SIZE, total, pages: Math.ceil(total / PAGE_SIZE) } });
  } catch (error) { return failure(res, error, "orders"); }
}

/** GET /api/admin/operations/orders/:orderId - explicitly excludes handoff codes and contact data. */
export async function getAdminOrder(req: AuthenticatedAdminRequest, res: Response) {
  const orderId = req.params.orderId;
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) return invalid(res);
  try {
    const [order, entries] = await Promise.all([
      prisma.order.findUnique({ where: { id: orderId }, select: orderListSelect }),
      prisma.walletEntry.findMany({ where: { orderId }, select: {
        id: true, userId: true, vendorId: true, kind: true, amount: true,
        reference: true, createdAt: true,
      }, orderBy: { createdAt: "desc" }, take: 100 }),
    ]);
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    const vendorIds = Array.from(new Set(order.items.map(item => item.vendorId)));
    const sellers = vendorIds.length ? await prisma.user.findMany({
      where: { id: { in: vendorIds } }, select: { id: true, name: true,
        vendorProfile: { select: { businessName: true } } },
    }) : [];
    if(order.live)return res.json({success:true,order:{...order,walletHolds:order.liveHolds},entries:await prisma.liveEntry.findMany({where:{orderId},take:100}),sellers});
    if(order.sandbox) return res.json({success:true,order:{...order,walletHolds:order.testHolds},entries:await prisma.testOrderEntry.findMany({where:{orderId},take:100}),sellers});
 return res.json({ success: true, order, entries, sellers });
  } catch (error) { return failure(res, error, "order detail"); }
}

/** An operational snapshot, not a bank balance or a revenue statement. */
export async function getOperationsSummary(_req: AuthenticatedAdminRequest, res: Response) {
  const now = new Date();
  const queues=orderQueues(now);
  try {
    // Small query waves avoid exhausting constrained Supabase/PostgreSQL pools.
    const [orders, pendingOrders, confirmedOrders] = await Promise.all([
      prisma.order.count(),
      prisma.order.count({ where: { status: OrderStatus.pending } }),
      prisma.order.count({ where: { status: OrderStatus.confirmed } }),
    ]);
    const [paidOrders, overdueHandoffs, awaitingConfirmation] = await Promise.all([
      prisma.order.count({ where: { paymentStatus: PaymentStatus.paid } }),
      prisma.orderVendorFulfillment.count({where:{...queues.late,order:queues.open}}),
      prisma.order.count({where:queues.confirmation}),
    ]);
    const [activeHolds, openCases, verificationQueue] = await Promise.all([
      mode()==="sandbox"?prisma.testOrderHold.count({where:{status:"held"}}):prisma.liveHold.count({ where: { status: WalletHoldStatus.held } }),
      prisma.marketplaceCase.count({ where: { status: { in: [MarketplaceCaseStatus.open, MarketplaceCaseStatus.investigating] } } }),
      prisma.verificationAppeal.count({ where: { status: { in: [VerificationAppealStatus.pending, VerificationAppealStatus.under_review] } } }),
    ]);
    const [flaggedAccounts, suspendedAccounts, pendingSellers] = await Promise.all([
      prisma.user.count({ where: { accountFlaggedAt: { not: null } } }),
      prisma.user.count({ where: { accountSuspendedAt: { not: null } } }),
      prisma.vendorProfile.count({ where: { accessStatus: VendorAccessStatus.pending_review } }),
    ]);
    const grants=_req.admin?.scoped?_req.admin.grants:null;
    const recentOrders = grants&&!grants.includes("orders")?[]:await prisma.order.findMany({
      take: 5, orderBy: { createdAt: "desc" }, select: {
        id: true, status: true, paymentStatus: true, total: true,
        createdAt: true, buyer: { select: { name: true } },
      },
    });
    return res.json({ success: true, asOf: now.toISOString(),
      metrics: { orders, pendingOrders, confirmedOrders, paidOrders,
        overdueSellerHandoffs: overdueHandoffs, ordersWithOverdueConfirmation: awaitingConfirmation,
        activeHolds, openCases, verificationQueue, flaggedAccounts,
        suspendedAccounts, pendingSellers }, recentOrders, grants,
      caveat: "Counts may include development/test records. Paid indicates an internal order status, not external payment-provider settlement. Overdue confirmations count orders, not sellers." });
  } catch (error) { return failure(res, error, "summary"); }
}

/** Aggregate integer NGN bookkeeping separately by entry kind and hold status. */
export async function getAdminFinanceSummary(_req: AuthenticatedAdminRequest, res: Response) {
  try {
    if(mode()==="sandbox"){
      const [kinds,holds,walletRecords,fees,funds,paid]=await prisma.$transaction([
        prisma.testOrderEntry.groupBy({by:["kind"],_count:{_all:true},_sum:{amount:true,fee:true}}),
        prisma.testOrderHold.groupBy({by:["status"],_count:{_all:true},_sum:{amount:true}}),
        prisma.user.count(),
        prisma.order.aggregate({where:{sandbox:true,testHolds:{some:{status:"settled"},none:{status:"held"}}},_sum:{fee:true}}),
        prisma.paystackSandboxIntent.aggregate({where:{status:"verified_paid"},_sum:{amountNaira:true}}),
        prisma.sandboxPayout.aggregate({where:{status:{in:["pending","review","success"]}},_sum:{amount:true,fee:true}})
      ],{isolationLevel:"RepeatableRead"})
      return res.json({success:true,environment:"sandbox",walletRecords,buyerFees:fees._sum.fee??0,commissions:kinds.find(k=>k.kind==="seller_settlement")?._sum.fee??0,
        recordedWalletBalanceTotal:(funds._sum.amountNaira||0)-(paid._sum.amount||0)-(paid._sum.fee||0)+kinds.reduce((s,r)=>s+(r._sum.amount||0),0),
        ledgerEntries:kinds.reduce((s,r)=>s+r._count._all,0),
        entryGroups:kinds.map(r=>({kind:r.kind,count:r._count._all,totalAmount:r._sum.amount||0})),
        holdGroups:holds.map(r=>({status:r.status,count:r._count._all,totalAmount:r._sum.amount||0})),
        caveat:"Sandbox · Test funds only. Balances include verified deposits and exclude reserved withdrawals. The ledger below lists order activity."})
    }
    const [kinds, holds, wallets, entriesCount, fees, settlements, reserved, openFees, negative] = await prisma.$transaction([
      prisma.liveEntry.groupBy({ by: ["kind"], _count: { _all: true }, _sum: { amount: true } }),
      prisma.liveHold.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true } }),
      prisma.liveWallet.aggregate({ _count: { _all: true }, _sum: { balance: true } }),
      prisma.liveEntry.count(),
      prisma.order.aggregate({where:{live:true,liveHolds:{some:{status:"settled"},none:{status:"held"}}},_sum:{fee:true}}),
      prisma.liveEntry.aggregate({where:{kind:"seller_settlement"},_sum:{amount:true},_count:{_all:true}}),
      prisma.moneyRequest.aggregate({where:{kind:"withdrawal",status:{notIn:["success","failed","reversed"]}},_sum:{amount:true,feeKobo:true}}),
      prisma.order.aggregate({where:{live:true,liveHolds:{some:{status:"held"}}},_sum:{fee:true}}),
      prisma.liveWallet.count({where:{balance:{lt:0}}})
    ],{isolationLevel:"RepeatableRead"});
    const settled=holds.find(h=>h.status==="settled");
    const commissions=(settled?._sum.amount??0)-(settlements._sum.amount??0);
    const checksPass=!negative && commissions>=0 && (settled?._count._all??0)===settlements._count._all;
    return res.json({ success: true,
      environment:mode()==="live"?"live":"restricted",checksPass,
      pendingWithdrawals:(reserved._sum.amount??0)+(reserved._sum.feeKobo??0)/100,
      openFees:openFees._sum.fee??0,
      buyerFees:fees._sum.fee??0,commissions,walletRecords: wallets._count._all,
      recordedWalletBalanceTotal: wallets._sum.balance ?? 0,
      ledgerEntries: entriesCount,
      entryGroups: kinds.map(row => ({ kind: row.kind, count: row._count._all, totalAmount: row._sum.amount ?? 0 })),
      holdGroups: holds.map(row => ({ status: row.status, count: row._count._all, totalAmount: row._sum.amount ?? 0 })),
      caveat: "Live wallet ledger only. Test activity is under Wallets & Paystack. These totals are not verified external cash, escrow protection, bank settlement, or recognized revenue." });
  } catch (error) { return failure(res, error, "finance summary"); }
}

export async function listAdminLedger(req: AuthenticatedAdminRequest, res: Response) {
  const page = pageParam(req.query.page);
  const kind = enumParam(req.query.kind, entryKinds);
  const orderId = queryString(req.query.orderId, 36);
  const search = queryString(req.query.search, 90);
  if (page === null || kind === null || orderId === null || search === null ||
    (orderId && !/^[0-9a-f-]{36}$/i.test(orderId))) return invalid(res);
  if(mode()==="sandbox"&&kind&&!Object.values(WalletEntryKind).includes(kind as WalletEntryKind))
    return res.json({success:true,entries:[],pagination:{page,pageSize:PAGE_SIZE,total:0,pages:0}})
  const exact=queryString(req.query.account,90);
  if(exact===null)return invalid(res);
  const where: Prisma.LiveEntryWhereInput = {
    ...(exact?{userId:exact}:{}),
    ...(kind ? { kind: kind as WalletEntryKind } : {}), ...(orderId ? { orderId } : {}),
    ...(search ? { OR: [
      { user:{is:{vendorProfile:{is:{businessName:{contains:search,mode:"insensitive"}}}}}},
      { reference: { contains: search, mode: "insensitive" } },
      { userId: { equals: search } },
      { user: { is: { name: { contains: search, mode: "insensitive" } } } },
      { user: { is: { email: { contains: search, mode: "insensitive" } } } },
    ] } : {}),
  };
  try {
    const ledger=mode()==="sandbox"?prisma.testOrderEntry as unknown as typeof prisma.liveEntry:prisma.liveEntry;
    const [total, entries] = await Promise.all([
      ledger.count({ where }),
      ledger.findMany({ where, select: {
        id: true, reference: true, kind: true, amount: true,
        orderId: true, vendorId: true, createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    return res.json({ success: true, entries,
      pagination: { page, pageSize: PAGE_SIZE, total, pages: Math.ceil(total / PAGE_SIZE) } });
  } catch (error) { return failure(res, error, "ledger"); }
}

export async function listAdminHolds(req: AuthenticatedAdminRequest, res: Response) {
  const page = pageParam(req.query.page);
  const status = enumParam(req.query.status, holdStatuses);
  if (page === null || status === null) return invalid(res);
  const where: Prisma.LiveHoldWhereInput = status ? { status: status as WalletHoldStatus } : {};
  try {
    const hold=mode()==="sandbox"?prisma.testOrderHold as unknown as typeof prisma.liveHold:prisma.liveHold;
    const [total, holds] = await Promise.all([
      hold.count({ where }),
      hold.findMany({ where, select: {
        id: true, orderId: true, vendorId: true, amount: true,
        status: true, createdAt: true, updatedAt: true,
        order: { select: { status: true, paymentStatus: true } },
      }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    const sellerIds = Array.from(new Set(holds.map(row => row.vendorId)));
    const sellers = sellerIds.length ? await prisma.user.findMany({
      where: { id: { in: sellerIds } }, select: { id: true, name: true },
    }) : [];
    return res.json({ success: true, holds, sellers,
      pagination: { page, pageSize: PAGE_SIZE, total, pages: Math.ceil(total / PAGE_SIZE) } });
  } catch (error) { return failure(res, error, "holds"); }
}

/** Operational notification delivery data; no ability to send bulk announcements. */
export async function getAdminNotifications(_req: AuthenticatedAdminRequest, res: Response) {
  try {
    const [total, unread, recent] = await Promise.all([
      prisma.notification.count(),
      prisma.notification.count({ where: { readAt: null } }),
      prisma.notification.findMany({ select: {
        id: true, type: true, title: true, createdAt: true, readAt: true,
      }, orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    return res.json({ success: true, total, unread, recent,
      caveat: "Notification rows do not prove push/email delivery. This page is monitoring only; no mass-sending capability is enabled." });
  } catch (error) { return failure(res, error, "notifications"); }
}
