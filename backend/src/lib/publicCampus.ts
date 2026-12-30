// Hide test fixtures from public selection only. Existing orders and admin records are preserved.
export const publicCampusFilter = {
  NOT: [
    { name: { contains: "test university", mode: "insensitive" as const } },
    { slug: { startsWith: "fulfillment-test-", mode: "insensitive" as const } },
    {
      name: {
        startsWith: "Fulfilment University",
        mode: "insensitive" as const,
      },
    },
    {
      name: {
        startsWith: "Fulfillment University",
        mode: "insensitive" as const,
      },
    },
  ],
};
