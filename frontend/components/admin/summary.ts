export type Summary = {
  grants?: string[] | null;
  success: boolean;
  asOf: string;
  metrics: Record<string, number>;
  recentOrders: {
    id: string;
    status: string;
    paymentStatus: string;
    total: number;
    createdAt: string;
    buyer: { name: string };
  }[];
  caveat: string;
};
export const tiles: { key: string; label: string; route: string }[] = [
  { key: "orders", label: "All orders", route: "/admin/orders" },
  {
    key: "pendingOrders",
    label: "Pending orders",
    route: "/admin/orders?status=pending",
  },
  {
    key: "paidOrders",
    label: "Orders marked paid",
    route: "/admin/orders?payment=paid",
  },
  {
    key: "overdueSellerHandoffs",
    label: "Overdue seller handoffs",
    route: "/admin/orders?queue=handoff",
  },
  {
    key: "ordersWithOverdueConfirmation",
    label: "Orders with overdue confirmation",
    route: "/admin/orders?queue=confirmation",
  },
  {
    key: "activeHolds",
    label: "Currently held seller allocations",
    route: "/admin/finance?holds=held",
  },
  { key: "openCases", label: "Open safety cases", route: "/admin/marketplace" },
  {
    key: "verificationQueue",
    label: "Verification queue",
    route: "/admin/verification",
  },
  {
    key: "pendingSellers",
    label: "Sellers pending review",
    route: "/admin/vendors?access=pending_review",
  },
  {
    key: "flaggedAccounts",
    label: "Flagged accounts",
    route: "/admin/users?account=flagged",
  },
  {
    key: "suspendedAccounts",
    label: "Suspended accounts",
    route: "/admin/users?account=suspended",
  },
];
