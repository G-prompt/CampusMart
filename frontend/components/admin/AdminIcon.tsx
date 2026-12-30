const paths: Record<string, string> = {
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  users:
    "M15 21v-2a6 5 0 0 0-12 0v2M9 4a4 4 0 1 0 .01 0M16 5q6 3 0 6M18 15q4 1 3 6",
  vendors:
    "M3 10l2-6h14l2 6q-2 5-6 1-3 4-6 0-4 4-6-1M5 13v8h14v-8M10 21v-5h4v5",
  orders: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5",
  finance: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h5",
  "paystack-tests":
    "M20 8V6H5a2 2 0 0 1 0-4h11v4M3 4v14q0 2 2 2h15v-5M21 10h-6v5h6z",
  sponsored: "M3 9h5l12-5v15L8 14H3zM6 14l2 7h4l-2-6M8 9v5",
  staff: "M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6",
  operations: "M2 12h5l3-8 4 16 3-8h5",
  verification:
    "M2 5h20v14H2zM7 9a1.5 1.5 0 1 0 .1 0M5 16q2-4 5 0M14 10h5M14 14h4",
  universities: "M2 8l10-5 10 5H2zM5 11v7M12 11v7M19 11v7M2 21h20",
  "campus-rollout": "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  analytics: "M4 4v16h17M9 15v-4M14 15V5M19 15V8",
  marketplace: "M5 22V3q3-2 7 0t8 0v11q-4 2-8 0t-7 0",
  "seller-recognition": "M12 2a7 7 0 1 0 .01 0M7 14l-2 8 7-3 7 3-2-8",
  audit: "M3 10a9 9 0 1 1 1 7M3 5v5h5M12 7v6l3 2",
  refresh: "M21 10a9 9 0 1 0-1 7M21 4v6h-6",
  next: "M9 5l7 7-7 7",
  menu: "M3 6h18M3 12h18M3 18h18",
};
export default function AdminIcon({ name }: { name: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name] || paths.home} />
    </svg>
  );
}
